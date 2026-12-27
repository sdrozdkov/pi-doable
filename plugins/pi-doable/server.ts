import { theme, designSource, designs, publishDesign } from './designs.ts'
import { sharedPreviews } from './shared.ts'
import type { Static } from '@earendil-works/pi-roam/v1'
import { adoptDesign, createSite, listSites } from './catalog.ts'
import {
  BACKGROUND_CONTEXT,
  callerKeyOf,
  defineFacet,
  forbidden,
  method,
  opt,
  str,
  invalid,
  obj,
  PersonId,
  PI_WORKSPACE,
  ThingId,
  WorkspaceId,
} from '@earendil-works/pi-roam/v1'
import { Things, thingServer } from '@earendil-works/pi-roam/v1/server'
import { Catalog, type Brief, messages, Preview, Ticket } from './contract.ts'
import { startPreview } from './gateway.ts'
import { sites } from './plugin.ts'

// Server-only singleton: the listener and its permission reader must outlive a page hold.
const Gateway = sites.local('gateway', {
  version: 1,
  params: {},
  members: {
    issue: method(
      obj({ person: PersonId, workspace: WorkspaceId, thing: ThingId, site: opt(str()) }),
      Ticket,
    ),
  },
})

function denied() {
  return forbidden('Preview unavailable', { message: messages.message('denied') })
}

export default defineFacet((host) => {
  host.serve(Gateway, (_, self) => {
    const things = self.get(Things, {})
    const listener = self.open(
      async () => {
        const {
          PI_DOABLE_ORIGIN: origin,
          PI_DOABLE_PI_ORIGIN: piOrigin,
          PI_DOABLE_PROJECT: project,
          PI_DOABLE_UPSTREAM: upstream,
          PI_DOABLE_RELAY_KEY: relayKey,
          PI_DOABLE_PORT,
        } = process.env
        const port = Number(PI_DOABLE_PORT)
        if (
          !origin ||
          !piOrigin ||
          !project ||
          project === PI_WORKSPACE ||
          !Number.isInteger(port) ||
          port < 1 ||
          port > 65535
        )
          return
        try {
          const config = { origin, piOrigin, upstream, port, relayKey }
          const service = startPreview(config)
          await service.ready
          return { service, project, origin, shared: sharedPreviews() }
        } catch {
          return
        }
      },
      async (runtime) => {
        runtime?.service.close()
        await runtime?.shared.close()
      },
    )
    return {
      issue: async ({ person, workspace, thing, site }) => {
        const runtime = listener.value
        if (!runtime) throw denied()
        const { project, origin, service } = runtime
        const callerKey = callerKeyOf({ kind: 'person', person })
        const tick = site === undefined ? 'preview' : 'launchSite'
        const canRead = async () => {
          const held = await things.answerOf({ workspace, thing, callerKey }, BACKGROUND_CONTEXT)
          if (
            !held?.ticks.includes(tick) ||
            held.kind !== (site === undefined ? Preview.name : Catalog.name)
          )
            return false
          // A grant on a child session or the thing alone isn't project membership.
          const place = await things.answerOf(
            { workspace, thing: workspace, callerKey },
            BACKGROUND_CONTEXT,
          )
          const projectWorkspace =
            workspace === project ? workspace : place?.above?.find((id) => id === project)
          if (!projectWorkspace) return false
          const member = await things.answerOf(
            { workspace: projectWorkspace, thing: projectWorkspace, callerKey },
            BACKGROUND_CONTEXT,
          )
          const local = await things.answerOf(
            { workspace: projectWorkspace, thing, callerKey },
            BACKGROUND_CONTEXT,
          )
          return (
            member?.ticks.includes('present') === true &&
            local?.depth === 0 &&
            local.ticks.includes(tick)
          )
        }
        if (!(await canRead())) throw denied()
        try {
          const route =
            site === undefined
              ? undefined
              : await runtime.shared.resolve(process.env.PI_DOABLE_REPO!, site)
          return { origin, code: service.issue(canRead, route) }
        } catch {
          throw denied()
        }
      },
    }
  })
  // Ephemeral selection only. Never a grant, a route or a source of discovery.
  const focus = new Map<string, string>()
  const proposals = new Map<string, Static<typeof Brief>>()
  thingServer(host, Catalog, {
    implement: ({ self, caller, workspace, thing }) => {
      const things = self.get(Things, {})
      const gateway = self.get(Gateway, {})
      async function access(tick: string) {
        const callerKey = callerKeyOf(caller)
        const local = await things.answerOf({ workspace, thing, callerKey }, BACKGROUND_CONTEXT)
        const project = process.env.PI_DOABLE_PROJECT
        // Agents have a native session role, not necessarily a project role.
        // Use the owner only to locate the inherited thing, never to supply
        // authorization. The worker can propose, not create or launch.
        if (
          caller.kind === 'agent' &&
          caller.session === workspace &&
          local?.depth === 1 &&
          local.ticks.includes(tick) &&
          project &&
          process.env.PI_DOABLE_REPO
        ) {
          const person = await things.owner({}, BACKGROUND_CONTEXT)
          const placement = await things.answerOf(
            {
              workspace: project as WorkspaceId,
              thing,
              callerKey: callerKeyOf({ kind: 'person', person }),
            },
            BACKGROUND_CONTEXT,
          )
          if (placement?.depth === 0 && placement.kind === Catalog.name)
            return process.env.PI_DOABLE_REPO
          throw denied()
        }
        const place = await things.answerOf(
          { workspace, thing: workspace, callerKey },
          BACKGROUND_CONTEXT,
        )
        const root = workspace === project ? workspace : place?.above?.find((id) => id === project)
        if (
          !root ||
          root === PI_WORKSPACE ||
          !process.env.PI_DOABLE_REPO ||
          !local?.ticks.includes(tick)
        )
          throw denied()
        const placed = await things.answerOf(
          { workspace: root, thing, callerKey },
          BACKGROUND_CONTEXT,
        )
        const member = await things.answerOf(
          { workspace: root, thing: root, callerKey },
          BACKGROUND_CONTEXT,
        )
        if (
          placed?.depth !== 0 ||
          !placed.ticks.includes(tick) ||
          !member?.ticks.includes('present')
        )
          throw denied()
        return process.env.PI_DOABLE_REPO
      }
      async function designAction<T>(tick: string, run: (repo: string) => Promise<T>) {
        if (caller.kind !== 'person') throw denied()
        const repo = await access(tick)
        try {
          return await run(repo)
        } catch {
          throw invalid('args', 'Design unavailable', { message: messages.message('designError') })
        }
      }
      const key = workspace + ':' + thing
      function choose(id: string) {
        if (focus.size >= 256) focus.delete(focus.keys().next().value!)
        focus.set(key, id)
      }
      return {
        suggest: async (brief) => {
          await access('propose')
          if (proposals.size >= 128) proposals.delete(proposals.keys().next().value!)
          proposals.set(key, brief)
          focus.delete(key)
          return {}
        },
        pending: async () => {
          await access('createSite')
          const brief = proposals.get(key)
          return brief ? [brief] : []
        },
        select: async ({ name }) => {
          const cards = await listSites(await access('propose'))
          const matches = cards.filter(
            (s) => s.id === name || s.name.toLowerCase() === name.trim().toLowerCase(),
          )
          const selected =
            matches.find((s) => s.id === name) ?? (matches.length === 1 ? matches[0] : undefined)
          if (!selected) throw denied()
          proposals.delete(key)
          choose(selected.id)
          return selected
        },
        focus: async () => {
          await access('browse')
          return focus.get(key) ?? ''
        },
        prepare: async ({ id }, ctx) => {
          if (caller.kind !== 'person') throw denied()
          return gateway.issue({ person: caller.person, workspace, thing, site: id }, ctx)
        },
        find: async ({ query }) =>
          (await listSites(await access('browse'))).filter((s) =>
            [s.name, s.id].some((v) => v.toLowerCase().includes(query.toLowerCase())),
          ),
        create: async (brief) => {
          const repo = await access('createSite')
          try {
            const site = await createSite(repo, brief)
            proposals.delete(key)
            return site
          } catch {
            throw invalid('args', 'Cannot create site', { message: messages.message('failed') })
          }
        },
        publishDesign: async ({ source }) =>
          designAction('manageDesigns', (repo) => publishDesign(repo, source)),
        designSource: async ({ pin }) =>
          designAction('manageDesigns', (repo) => designSource(repo, pin)),
        designs: async () => designs(await access('browse')),
        adoptDesign: async (request) =>
          designAction('createSite', (repo) => adoptDesign(repo, request)),
        guidance: async () => {
          const repo = await access('propose')
          const selected = (await listSites(repo)).find((site) => site.id === focus.get(key))
          if (!selected) throw denied()
          const pin = selected.designSystem
          if (pin === 'starter@1.0.0') return { pin, untrustedGuidance: '' }
          const design = await theme(repo, pin)
          if (design.brand !== selected.brand) throw denied()
          return { pin, untrustedGuidance: design.guidance }
        },
      }
    },
  })
  thingServer(host, Preview, {
    implement: ({ self, caller, workspace, thing }) => {
      const gateway = self.get(Gateway, {})
      return {
        launch: async (ctx) => {
          if (caller.kind !== 'person') throw denied()
          return gateway.issue({ person: caller.person, workspace, thing }, ctx)
        },
      }
    },
  })
})
