import { redeploy } from './rollback.ts'
import { current, stagingHost, healthy } from './staging.ts'
import { ReleaseLog, history } from './releases.ts'
import { release } from './publish.ts'
import { randomBytes } from 'node:crypto'
import { FeedbackLog, reviewRevision, reviewFailed, sharedHistory } from './reviews.ts'
import { eventName } from './hook-event.ts'
import { connections, configureHook, previewIntegrations } from './integrations.ts'
import { draftLocation, editDraft, withDraftLock } from './drafts.ts'
import { draftPreviews, sharedPreviews } from './shared.ts'
import { theme, designSource, designs, publishDesign } from './designs.ts'
import type { Context, Static } from '@earendil-works/pi-roam/v1'
import { adoptDesign, createWebsite, listWebsites } from './catalog.ts'
import {
  BACKGROUND_CONTEXT,
  bool,
  uuidv7,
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
import { People, Things, thingServer } from '@earendil-works/pi-roam/v1/server'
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
import { websites } from './plugin.ts'
import { projectRole } from './project-role.ts'

// Server-only singleton: the listener and its permission reader must outlive a page hold.
const Gateway = websites.local('gateway', {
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
        target: opt(str()),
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
          const config = {
            sharedHosts: !!process.env.PI_DOABLE_REPO,
            draftOrigin,
            origin,
            piOrigin,
            upstream,
            port,
            relayKey,
          }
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
      issue: async ({ person, workspace, thing, site, draft, target }) => {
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
            projectRole(member, draft ? 'participant' : 'viewer') &&
            local?.depth === 0 &&
            local.ticks.includes(tick)
          )
        }
        if (!(await canRead())) throw denied()
        try {
          if (target) {
            if (
              target !== 'staging' &&
              !(target === 'production' && process.env.PI_DOABLE_PRODUCTION === 'local')
            )
              throw denied()
            if (!site || !runtime.draftOrigin) throw denied()
            const repo = process.env.PI_DOABLE_REPO!
            const live = await current(repo, site, target)
            if (!live || !(await healthy(repo, live))) throw denied()
            const host = stagingHost(runtime.draftOrigin, site, target)
            if (host.hostname === new URL(origin).hostname) throw denied()
            const active = async () =>
              (await canRead()) && (await current(repo, site, target))?.project === live.project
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
            const scope = draftLocation(repo, workspace, person, site)
            const { key, src } = scope
            const host = new URL(runtime.draftOrigin)
            host.hostname = 'd-' + key.slice(0, 40) + '.' + host.hostname
            if (host.hostname === new URL(origin).hostname) throw denied()
            await editDraft(repo, workspace, person, site)
            const { route, touch, alive, linkWindowMs } = await runtime.drafts.resolve(key, src)
            const integration = previewIntegrations(scope)
            return {
              origin: host.origin,
              linkWindowMs,
              code: service.issue(
                () => alive() && canRead(),
                { ...route, touch, integration },
                host.origin,
              ),
            }
          }
          if (site === undefined) return { origin, code: service.issue(canRead) }
          // Root-relative links, assets and HMR must all retain this launch's cookie.
          const host = new URL(origin)
          const parent = host.hostname
          host.hostname = `s-${randomBytes(16).toString('hex')}.${parent}`
          if (host.hostname === parent) throw denied()
          const route = await runtime.shared.resolve(process.env.PI_DOABLE_REPO!, site)
          return {
            origin: host.origin,
            code: service.issue(canRead, route, host.origin),
            revision: route.revision,
          }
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
  const hookProposals = new Map<string, { person: PersonId; expires: number; event?: string }>()
  thingServer(host, Catalog, {
    values: [FeedbackLog, ReleaseLog],
    implement: ({ self, caller, workspace, thing }) => {
      const things = self.get(Things, {})
      const gateway = self.get(Gateway, {})
      const people = self.get(People, {})
      const log = FeedbackLog.at(self, thing)
      const receipts = ReleaseLog.at(self, thing)
      async function access(tick: string, principal = caller) {
        const callerKey = callerKeyOf(principal)
        const local = await things.answerOf({ workspace, thing, callerKey }, BACKGROUND_CONTEXT)
        const project = process.env.PI_DOABLE_PROJECT
        // Agents have a native session role, not necessarily a project role.
        // Use the owner only to locate the inherited thing, never to supply
        // authorization. The worker can propose, not create or launch.
        if (
          principal.kind === 'agent' &&
          principal.session === workspace &&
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
        const minimum =
          principal.kind !== 'person' ||
          tick === 'browse' ||
          tick === 'reviewSite' ||
          tick === 'launchSite'
            ? 'viewer'
            : tick === 'manageDesigns' || tick === 'publishProduction'
              ? 'editor'
              : tick === 'manageHooks'
                ? 'admin'
                : 'participant'
        if (placed?.depth !== 0 || !placed.ticks.includes(tick) || !projectRole(member, minimum))
          throw denied()
        return process.env.PI_DOABLE_REPO
      }
      async function designAction<T>(
        tick: string,
        run: (repo: string, person: PersonId) => Promise<T>,
      ) {
        if (caller.kind !== 'person') throw denied()
        const repo = await access(tick)
        try {
          return await run(repo, caller.person)
        } catch {
          throw invalid('args', 'Design unavailable', { message: messages.message('designError') })
        }
      }
      const key = workspace + ':' + thing
      function choose(id: string) {
        if (focus.size >= 256) focus.delete(focus.keys().next().value!)
        focus.set(key, id)
      }
      async function draft(id: string, ctx: Context, change?: Static<typeof DraftChange>) {
        const repo = await access('editDraft')
        if (caller.kind !== 'person' || workspace === process.env.PI_DOABLE_PROJECT) throw denied()
        try {
          const save = change && {
            change,
            authorize: async () => {
              const current = await access('editDraft')
              ctx.abortSignal?.throwIfAborted()
              return current
            },
          }
          return await editDraft(repo, workspace, caller.person, id, save)
        } catch {
          throw invalid('args', 'Draft unavailable', { message: messages.message('draftFailed') })
        }
      }
      async function publisher(
        id: string,
        target: string,
        ctx: Parameters<typeof receipts.update>[1],
      ) {
        if (
          caller.kind !== 'person' ||
          workspace === process.env.PI_DOABLE_PROJECT ||
          (target !== 'staging' && target !== 'production')
        )
          throw denied()
        const authorize = async () => {
          if (target === 'production') {
            if (process.env.PI_DOABLE_PRODUCTION !== 'local') throw denied()
            await access('publishProduction')
          }
          return access('publishStage')
        }
        return {
          repo: await authorize(),
          workspace,
          person: caller.person,
          id,
          target: target as 'production' | 'staging',
          authorize,
          journal: { log: receipts, ctx },
        }
      }
      async function publish(
        {
          id,
          target,
          candidate,
          request,
        }: {
          id: string
          target: string
          candidate?: string
          request?: string
        },
        ctx: Parameters<typeof receipts.update>[1],
      ) {
        return release(await publisher(id, target, ctx), candidate, request)
      }
      async function bindings(
        id: string,
        ctx: Context,
        change?: { connection: string; enabled: boolean },
      ) {
        const repo = await access('editDraft')
        if (caller.kind !== 'person' || workspace === process.env.PI_DOABLE_PROJECT) throw denied()
        try {
          await editDraft(repo, workspace, caller.person, id)
          const scope = draftLocation(repo, workspace, caller.person, id)
          return await withDraftLock(scope.dir, async () => {
            if (change) {
              if ((await access('editDraft')) !== repo) throw denied()
              ctx.abortSignal?.throwIfAborted()
            }
            return connections(scope, change)
          })
        } catch {
          throw invalid('args', 'Connection unavailable', {
            message: messages.message('integrationError'),
          })
        }
      }
      return {
        releases: async ({ id, target }, ctx) => {
          if (caller.kind !== 'person' || (target !== 'production' && target !== 'staging'))
            throw denied()
          const repo = await access('launchSite')
          return history({ log: receipts, ctx }, { repo, id, target })
        },
        productionEnabled: async () => {
          if (caller.kind !== 'person') throw denied()
          await access('launchSite')
          return process.env.PI_DOABLE_PRODUCTION === 'local'
        },
        openProduction: async ({ id }, ctx) => {
          if (caller.kind !== 'person') throw denied()
          return gateway.issue(
            { person: caller.person, workspace, thing, site: id, target: 'production' },
            ctx,
          )
        },
        openStaging: async ({ id }, ctx) => {
          if (caller.kind !== 'person') throw denied()
          return gateway.issue(
            { person: caller.person, workspace, thing, site: id, target: 'staging' },
            ctx,
          )
        },
        checkRelease: ({ id, target }, ctx) => publish({ id, target }, ctx),
        publish,
        redeploy: async ({ id, target, source, request }, ctx) =>
          redeploy(await publisher(id, target, ctx), source, request),
        resolveComment: async ({ id, revision, key }, ctx) => {
          if (caller.kind !== 'person') throw denied()
          await reviewRevision(await access('resolveFeedback'), id)
          const resolved = { by: caller.person, at: new Date().toISOString() }
          await log.update((notes) => {
            const target = notes.find(
              (n) => n.id === id && n.revision === revision && n.key === key,
            )
            if (!target) throw reviewFailed()
            target.resolved ??= resolved
            return notes
          }, ctx)
          return {}
        },
        review: async ({ id }) => {
          if (caller.kind !== 'person') throw denied()
          const repo = await access('reviewSite')
          const revision = await reviewRevision(repo, id)
          const history = await sharedHistory(repo, revision, id)
          return { revision, history, comments: log.value.value.filter((note) => note.id === id) }
        },
        comment: async ({ id, revision, text }, ctx) => {
          if (caller.kind !== 'person') throw denied()
          if (revision !== (await reviewRevision(await access('reviewSite'), id)) || !text.trim())
            throw reviewFailed()
          const person = await people.named({ person: caller.person }, ctx)
          if (!person) throw denied()
          const note = {
            id,
            revision,
            key: uuidv7(),
            author: caller.person,
            name: person.name,
            at: new Date().toISOString(),
            text: text.trim(),
          }
          await log.update((notes) => [note, ...notes], ctx)
          return {}
        },
        allowHookProposal: async ({ id }) => {
          if (
            caller.kind !== 'person' ||
            workspace === process.env.PI_DOABLE_PROJECT ||
            !(await listWebsites(await access('manageHooks'))).some((website) => website.id === id)
          )
            throw denied()
          if (hookProposals.size >= 128) hookProposals.delete(hookProposals.keys().next().value!)
          hookProposals.set(key + ':' + id, { person: caller.person, expires: Date.now() + 600000 })
          return {}
        },
        suggestHook: async ({ id, event }) => {
          if (caller.kind !== 'agent' || caller.session !== workspace || !eventName.test(event))
            throw denied()
          await access('propose')
          const slot = key + ':' + id
          const grant = hookProposals.get(slot)
          if (!grant) throw denied()
          await access('manageHooks', { kind: 'person', person: grant.person })
          if (grant !== hookProposals.get(slot) || grant.event || grant.expires <= Date.now())
            throw denied()
          grant.event = event
          return {}
        },
        hookProposal: async ({ id }) => {
          if (caller.kind !== 'person') throw denied()
          await access('manageHooks')
          const grant = hookProposals.get(key + ':' + id)
          return grant?.person === caller.person && grant.expires > Date.now()
            ? (grant.event ?? '')
            : ''
        },
        configureHook: async (request) => {
          if (caller.kind !== 'person') throw denied()
          const repo = await access('manageHooks')
          try {
            await configureHook(repo, caller.person, request)
            return {}
          } catch {
            throw invalid('args', 'Connection unavailable', {
              message: messages.message('integrationError'),
            })
          }
        },
        connections: ({ id }, ctx) => bindings(id, ctx),
        bindPreview: (change, ctx) => bindings(change.id, ctx, change),
        suggestEdit: async ({ id, copy }) => {
          if (
            workspace === process.env.PI_DOABLE_PROJECT ||
            !(await listWebsites(await access('propose'))).some((website) => website.id === id)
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
        draft: ({ id }, ctx) => draft(id, ctx),
        saveDraft: (change, ctx) => draft(change.id, ctx, change),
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
          const cards = await listWebsites(await access('propose'))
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
          (await listWebsites(await access('browse'))).filter((s) =>
            [s.name, s.id].some((v) => v.toLowerCase().includes(query.toLowerCase())),
          ),
        create: async (brief) => {
          if (caller.kind !== 'person') throw denied()
          const repo = await access('createSite')
          try {
            const website = await createWebsite(repo, brief, caller.person)
            proposals.delete(key)
            return website
          } catch {
            throw invalid('args', 'Cannot create website', { message: messages.message('failed') })
          }
        },
        publishDesign: async ({ source }) =>
          designAction('manageDesigns', (repo) => publishDesign(repo, source)),
        designSource: async ({ pin }) =>
          designAction('manageDesigns', (repo) => designSource(repo, pin)),
        designs: async () => designs(await access('browse')),
        adoptDesign: async (request) =>
          designAction('createSite', (repo, person) => adoptDesign(repo, request, person)),
        guidance: async () => {
          const repo = await access('propose')
          const selected = (await listWebsites(repo)).find((website) => website.id === focus.get(key))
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
