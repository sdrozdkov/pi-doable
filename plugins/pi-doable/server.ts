import { projectRole } from './project-role.ts'
import { current } from './staging.ts'
import { release } from './publish.ts'
import { draftLocation, editDraft } from './drafts.ts'
import { draftPreviews, sharedPreviews } from './shared.ts'
import { theme, designSource, designs, publishDesign } from './designs.ts'
import type { Static } from '@earendil-works/pi-roam/v1'
import { adoptDesign, createSite, listSites } from './catalog.ts'
import {
  BACKGROUND_CONTEXT,
  bool,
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
import {
  Catalog,
  type CopyPatch,
  type DraftChange,
  type Brief,
  messages,
  Preview,
  Ticket,
} from './contract.ts'
import { startPreview } from './gateway.ts'
import { sites } from './plugin.ts'

// Server-only singleton: the listener and its permission reader must outlive a page hold.
const Gateway = sites.local('gateway', {
  version: 1,
  params: {},
  members: {
    issue: method(
      obj({
        person: PersonId,
        workspace: WorkspaceId,
        thing: ThingId,
        site: opt(str()),
        draft: opt(bool()),
        staging: opt(bool()),
      }),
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
          PI_DOABLE_DRAFT_ORIGIN: draftOrigin,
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
          const drafts =
            draftOrigin && process.env.PI_DOABLE_REPO
              ? await draftPreviews(process.env.PI_DOABLE_REPO)
              : undefined
          const config = { draftOrigin, origin, piOrigin, upstream, port, relayKey }
          const service = startPreview(config)
          await service.ready
          return { drafts, draftOrigin, service, project, origin, shared: sharedPreviews() }
        } catch {
          return
        }
      },
      async (runtime) => {
        runtime?.service.close()
        await Promise.all([runtime?.shared.close(), runtime?.drafts?.close()])
      },
    )
    return {
      issue: async ({ person, workspace, thing, site, draft, staging }) => {
        const runtime = listener.value
        if (!runtime) throw denied()
        const { project, origin, service } = runtime
        const callerKey = callerKeyOf({ kind: 'person', person })
        const tick = draft ? 'editDraft' : site === undefined ? 'preview' : 'launchSite'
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
          if (staging) {
            if (!site || !runtime.draftOrigin) throw denied()
            const repo = process.env.PI_DOABLE_REPO!
            const live = await current(repo, site)
            if (!live) throw denied()
            const host = new URL(runtime.draftOrigin)
            host.hostname = 's-' + site + '.' + host.hostname
            if (host.hostname === new URL(origin).hostname) throw denied()
            const active = async () =>
              (await canRead()) && (await current(repo, site))?.project === live.project
            const route = {
              target: new URL('http://' + live.address),
              authorization: `Bearer ${live.key}`,
            }
            return { origin: host.origin, code: service.issue(active, route, host.origin) }
          }
          if (draft) {
            if (!site || workspace === project || !runtime.draftOrigin || !runtime.drafts)
              throw denied()
            const repo = process.env.PI_DOABLE_REPO!
            const { key, src } = draftLocation(repo, workspace, person, site)
            const host = new URL(runtime.draftOrigin)
            host.hostname = 'd-' + key.slice(0, 40) + '.' + host.hostname
            if (host.hostname === new URL(origin).hostname) throw denied()
            await editDraft(repo, workspace, person, site)
            const { route, touch, alive } = await runtime.drafts.resolve(key, src)
            return {
              origin: host.origin,
              code: service.issue(() => alive() && canRead(), { ...route, touch }, host.origin),
            }
          }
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
  const edits = new Map<string, Static<typeof CopyPatch>>()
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
          (tick === 'publishStage' && !projectRole(member, 'participant')) ||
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
      async function draft(id: string, change?: Static<typeof DraftChange>) {
        const repo = await access('editDraft')
        if (caller.kind !== 'person' || workspace === process.env.PI_DOABLE_PROJECT) throw denied()
        try {
          return await editDraft(repo, workspace, caller.person, id, change)
        } catch {
          throw invalid('args', 'Draft unavailable', { message: messages.message('draftFailed') })
        }
      }
      async function staging({
        id,
        target,
        candidate,
      }: {
        id: string
        target: string
        candidate?: string
      }) {
        if (
          caller.kind !== 'person' ||
          workspace === process.env.PI_DOABLE_PROJECT ||
          target !== 'staging'
        )
          throw denied()
        const authorize = () => access('publishStage')
        const repo = await authorize()
        return release({ repo, workspace, person: caller.person, id, target, authorize }, candidate)
      }
      return {
        openStaging: async ({ id }, ctx) => {
          if (caller.kind !== 'person') throw denied()
          return gateway.issue(
            { person: caller.person, workspace, thing, site: id, staging: true },
            ctx,
          )
        },
        checkRelease: ({ id, target }) => staging({ id, target }),
        publish: staging,
        suggestEdit: async ({ id, copy }) => {
          if (
            workspace === process.env.PI_DOABLE_PROJECT ||
            !(await listSites(await access('propose'))).some((site) => site.id === id)
          )
            throw denied()
          if (edits.size >= 256) edits.delete(edits.keys().next().value!)
          edits.set(key + ':' + id, copy)
          choose(id)
          proposals.delete(key)
          return {}
        },
        suggestions: async ({ id }) => {
          await access('editDraft')
          const copy = edits.get(key + ':' + id)
          return copy ? [copy] : []
        },
        previewDraft: async ({ id }, ctx) => {
          if (caller.kind !== 'person') throw denied()
          return gateway.issue(
            { person: caller.person, workspace, thing, site: id, draft: true },
            ctx,
          )
        },
        draft: ({ id }) => draft(id),
        saveDraft: (change) => draft(change.id, change),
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
