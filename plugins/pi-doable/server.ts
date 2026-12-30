import { blockedCheck, checkedReport, checkModels } from './visual-check.ts'
import { localProvider } from './staging.ts'
import { discoveryRoute, enabled, identity, type Resolve } from './deployment.ts'
import { applyChanges, heroAt, withHero } from './apply.ts'
import { lstat } from 'node:fs/promises'
import { isDeepStrictEqual } from 'node:util'
import { matchesWebsite } from './search.ts'
import { git, commitTree } from './git.ts'
import { revisionTransitions } from './session-draft.ts'
import { SourceFailure, routePaths } from './website-source.ts'
import { restoreSite, stageRevision, generate, shareFirst } from './generation.ts'
import { redeploy } from './rollback.ts'
import { ReleaseLog, history, legacyRows } from './releases.ts'
import { release, secret } from './publish.ts'
import { randomBytes } from 'node:crypto'
import { FeedbackLog, reviewRevision, reviewFailed, sharedHistory } from './reviews.ts'
import { eventName } from './hook-event.ts'
import { connections, configureHook, previewIntegrations } from './integrations.ts'
import { draftLocation, editDraft, firstRequest, withDraftLock } from './drafts.ts'
import { thumbnails, draftPreviews, previewLinkMs, sharedPreviews, PreviewCapacity, PageFailure } from './shared.ts'
import { theme, designSource, designs, publishDesign } from './designs.ts'
import type { Context, ParamsOf, Static } from '@earendil-works/pi-roam/v1'
import { DesignFailure, adoptDesign, independentDesign, label, listWebsites, sharedCardRevision } from './catalog.ts'
import {
  BACKGROUND_CONTEXT,
  bool,
  num,
  arr,
  uuidv7,
  sessionOf,
  checkValue,
  callerKeyOf,
  defineFacet, contribute,
  json,
  forbidden,
  method,
  opt,
  str,
  invalid,
  obj,
  PersonId,
  PluginError,
  PI_WORKSPACE,
  ThingId,
  WorkspaceId,
  Workspace,
} from '@earendil-works/pi-roam/v1'
import { AgentConversation, AgentKind, SessionWorkspace, type AgentThingId } from '@earendil-works/pi-roam/v1/sessions'
import { Confirmations } from './confirmations.ts'
import { resolveBlock, resolveField, restoredDisplay } from './selection.ts'
import { snapshot, EditFailure } from './edit.ts'
import { WidgetKind, type WidgetId } from '@earendil-works/pi-roam/v1/html-widgets'
import { Http, People, SessionAccess, Things, thingServer } from '@earendil-works/pi-roam/v1/server'
import {
  Catalog, VisualReport, EditPane, EditIdentity, EditScene, EDIT_SCENE_READ_RETRY,
  Generation,
  RevisionInput,
  Checkpoint,
  FailedEdit,
  type EditTarget,
  type Revision,
  type Restoration,
  type CopyPatch,
  type DraftChange,
  messages,
  Preview,
  Ticket,
} from './contract.ts'
import { startPreview } from './gateway.ts'
import { websites } from './plugin.ts'
import { projectRole } from './project-role.ts'

// Presentation only. Discovery still requires a valid shared manifest.
const Identities = websites.thingValue(Catalog, 'identities', {
  version: 1,
  schema: arr(obj({ id: str(), name: str(), version: str(), archived: bool() })),
  empty: [],
})

// Indexed by exact Git site tree. A prepared record cannot authorize a
// composition until its tree is actually present at the Shared revision.
const AppliedModels = websites.thingValue(Catalog, 'applied-models', {
  version: 1, schema: arr(obj({ id: str(), tree: str(), input: RevisionInput })), empty: [],
})

// At most one safe recovery status per Session draft. No SSR output, source
// text, or protected diagnostics; an older binding cannot inherit advice.
const RenderProblem = obj({
  checkpoint: str(), pane: opt(ThingId), widget: opt(ThingId), version: opt(num()),
  problem: str({ max: 320 }), retryEdit: bool(), stamp: str(),
})
const DOM_RENDER_VERSION = 2
const Sessions = websites.thingValue(Catalog, 'sessions', {
  version: 1,
  schema: arr(obj({
    pane: opt(ThingId), widget: opt(ThingId), editWrites: opt(num()), editVersion: opt(num()), rendered: opt(str()),
    domRenderVersion: opt(num()), scenePending: opt(bool()), renderProblem: opt(RenderProblem),
    session: WorkspaceId, project: opt(WorkspaceId), id: opt(str()), creating: opt(bool()),
    // A checkpoint belongs to the session OR a person, never both.
    sharedModel: opt(obj({ tree: str(), input: RevisionInput })), sharedBase: opt(str()),
    failed: opt(FailedEdit), failedBase: opt(str()),
    budgets: opt(arr(obj({ request: str(), attempts: num(), remaining: num() }))),
    revisions: opt(arr(obj({ record: Checkpoint, input: RevisionInput, restore: opt(str()) }))),
    owner: opt(PersonId), sessionDraft: opt(bool()),
    checkpoint: opt(str()), assumptions: opt(str()),
  })),
  empty: [],
})

// After initial sharing, a chat checkpoint still belongs to a shared Website.
function hasSharedWebsite(row?: { id?: string; checkpoint?: string; sharedBase?: string }) {
  return !!row?.id && (!row.checkpoint || !!row.sharedBase)
}

// Older creation rows used an owner marker instead of `creating`.
function eligibleForGeneration(row: { id?: string; creating?: boolean; owner?: PersonId } | undefined) {
  return !!row && !row.id && !!(row.creating || row.owner)
}

// Ownership only: capabilities and native worker scope are checked separately.
function draftBelongsToSessionOrPerson(row: { sessionDraft?: boolean; owner?: PersonId }, person: PersonId) {
  return row.sessionDraft || row.owner === person
}

// Only the current scene for a native Edit pane, never another version history.
const SceneBinding = obj({
  identity: EditIdentity, project: WorkspaceId, session: WorkspaceId, catalog: ThingId, site: str(),
})
const sceneProblem = 'The Edit snapshot was saved, but its contextual controls are unavailable. Retry Edit or open Preview session draft.'
const oversizeAdvice = {
  problem: 'This draft is too large for contextual Edit. Its current snapshot is read-only. Use Preview to test the draft.',
  retryEdit: false,
}
function oversizeStatus({ checkpoint, pane, widget, version }: Static<typeof EditIdentity>) {
  return { checkpoint, pane, widget, version, ...oversizeAdvice, stamp: uuidv7() }
}
const replacedEdit = (preview: string) => ({ retryEdit: false, problem: `Edit was replaced independently. Refresh stopped. Open ${preview}.` })
const EditScenes = websites.table('edit-scenes', {
  version: 1,
  columns: { pane: ThingId, binding: json(SceneBinding, { version: 1 }), scene: json(EditScene, { version: 1 }) },
  key: ['pane'],
})

// Server-only singleton: the listener and its permission reader must outlive a page hold.
const Gateway = websites.local('gateway', {
  version: 1,
  params: {},
  members: {
    verify: method(obj({ tree: str(), paths: arr(str()) }), VisualReport),
    validate: method(
      obj({ tree: str(), paths: arr(str()), edit: opt(obj({ input: RevisionInput, checkpoint: str(), design: str(), shared: bool() })) }),
      obj({ html: opt(str()), scene: opt(EditScene), sceneTooLarge: opt(bool()), failure: opt(str()), pageFailed: opt(bool()) }),
    ),
    readScene: method(SceneBinding, obj({ scene: opt(EditScene) })),
    writeScene: method(obj({ binding: SceneBinding, scene: EditScene })),
    clearScene: method(obj({ pane: ThingId })),
    issue: method(
      obj({
        person: PersonId,
        workspace: WorkspaceId,
        thing: ThingId,
        site: opt(str()),
        draft: opt(bool()),
        sessionDraft: opt(bool()),
        checkpoint: opt(str()),
        target: opt(str()),
      }),
      Ticket,
    ),
  },
})

class GenerationFailure extends Error {}
class AccessLost extends Error {}

function denied() {
  return forbidden('Preview unavailable', { message: messages.message('denied') })
}

type RenderedEdit = ReturnType<typeof snapshot>
type EditIO = {
  verify?: (tree: string, paths: string[]) => Promise<Static<typeof VisualReport>>
  validate?: (tree: string, paths: string[], render?: (pages: string[], css: string) => RenderedEdit) => Promise<RenderedEdit | undefined>
  persist?: (write: () => Promise<null>) => Promise<null>
  read?: (read: () => Promise<{ scene?: Static<typeof EditScene> }>) => Promise<{ scene?: Static<typeof EditScene> }>
}

export const serverWith = (resolve: Resolve = localProvider, editIO: EditIO = {}) => defineFacet((host) => {
  // Only the owner-configured draft namespace, never arbitrary site URLs.
  const drafts = process.env.PI_DOABLE_DRAFT_ORIGIN
  if (drafts && /^https:\/\/[a-z0-9.-]+(?::[0-9]+)?$/.test(drafts) && new URL(drafts).origin === drafts) {
    contribute(host, websites.id('live-edit'), self => {
      self.contribute(Http, { csp: { 'frame-src': [`https://*.${new URL(drafts).host}`] } })
    })
  }
  type Target = Static<typeof EditTarget>
  type Destination = { agentThing: AgentThingId; conversation: ParamsOf<typeof AgentConversation>['conversation'] }
  type EditAction = {
    catalog: ThingId; person: PersonId; session: WorkspaceId; project: WorkspaceId; id: string;
    target: Target; label: string; original?: string; limit?: number; destination?: Destination;
  }
  const editActions = new Confirmations<EditAction>()
  host.serve(Gateway, (_, self) => {
    const things = self.get(Things, {})
    const scenes = self.table(EditScenes)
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
      verify: async ({ tree, paths }, ctx) => {
        try {
          if (editIO.verify) return checkedReport(paths, await editIO.verify(tree, paths))
          const drafts = listener.value?.drafts
          if (drafts) return await drafts.verify(tree, paths, ctx.abortSignal)
        } catch (error) {
          if (error instanceof PreviewCapacity) return blockedCheck('Preview is at capacity. Retry verification later.')
        }
        return blockedCheck('Visual verification unavailable. Ask the host administrator to check Preview and sandboxed Chromium.')
      },
      validate: async ({ tree, paths, edit }) => {
        const validate = editIO.validate ?? listener.value?.drafts?.validate
        const unavailable = 'Preview is unavailable. Ask the host administrator to check the runtime.'
        if (!validate) return { failure: unavailable }
        try {
          return await validate(tree, paths, edit && ((pages, css) =>
            snapshot(edit.input, edit.checkpoint, pages, css, edit.design, edit.shared))) ?? {}
        } catch (error) {
          if (error instanceof PreviewCapacity) return { failure: 'Preview is at capacity. Try again later without changing the website.' }
          if (error instanceof EditFailure) return { failure: error.message }
          if (error instanceof PageFailure) return { pageFailed: true, failure: 'A page failed to render. Review the page data before retrying.' }
          return { failure: unavailable }
        }
      },
      readScene: (binding, ctx) => {
        const read = () => self.tx(async tx => {
          const row = await tx.get(scenes, { pane: binding.identity.pane })
          return row && isDeepStrictEqual(row.binding, binding) ? { scene: row.scene } : {}
        }, ctx)
        return editIO.read ? editIO.read(read) : read()
      },
      writeScene: ({ binding, scene }, ctx) => {
        const write = () => self.tx(tx => {
          tx.put(scenes, { pane: binding.identity.pane, binding, scene })
          return null
        }, ctx)
        return editIO.persist ? editIO.persist(write) : write()
      },
      clearScene: ({ pane }, ctx) => self.tx(tx => { tx.delete(scenes, { pane }); return null }, ctx),
      issue: async ({ person, workspace, thing, site, draft, sessionDraft, checkpoint, target }) => {
        const runtime = listener.value
        if (!runtime) throw denied()
        const { project, origin, service } = runtime
        const callerKey = callerKeyOf({ kind: 'person', person })
        const can = async (tick: 'editDraft' | 'preview' | 'launchSite') => {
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
            projectRole(member, tick === 'editDraft' ? 'participant' : 'viewer') &&
            local?.depth === 0 &&
            local.ticks.includes(tick)
          )
        }
        const canRead = () => can(draft ? 'editDraft' : site === undefined ? 'preview' : 'launchSite')
        if (!(await canRead())) throw denied()
        try {
          if (target) {
            if (
              (target !== 'staging' && target !== 'production') || !enabled(target)
            )
              throw denied()
            if (!site || !runtime.draftOrigin) throw denied()
            const repo = process.env.PI_DOABLE_REPO!
            const provider = resolve({ repo, id: site, target })
            const live = await provider.observe()
            if (!live || !provider.ingress || !(await provider.healthy(live))) throw denied()
            const { host, address, key } = await provider.ingress(live, runtime.draftOrigin)
            if (host.hostname === new URL(origin).hostname) throw denied()
            const active = async () =>
              (await canRead()) && enabled(target) && identity(await provider.observe()) === identity(live)
            const route = {
              source: 'release' as const,
              target: new URL('http://' + address),
              authorization: `Bearer ${key}`,
            }
            return { origin: host.origin, code: service.issue(active, route, host.origin) }
          }
          if (draft) {
            if (!site || workspace === project || !runtime.draftOrigin || !runtime.drafts)
              throw denied()
            const repo = process.env.PI_DOABLE_REPO!
            const owner = sessionDraft ? null : person
            const scope = draftLocation(repo, workspace, owner, site)
            const { key, src } = scope
            const host = new URL(runtime.draftOrigin)
            host.hostname = 'd-' + key.slice(0, 40) + '.' + host.hostname
            if (host.hostname === new URL(origin).hostname) throw denied()
            await editDraft(repo, workspace, owner, site, undefined, checkpoint)
            const { route, touch, alive, linkWindowMs } = await runtime.drafts.resolve(key, src, sessionDraft)
            const integration = previewIntegrations(scope)
            return {
              origin: host.origin,
              linkWindowMs,
              code: service.issue(
                () => alive() && canRead(),
                { ...route, source: sessionDraft ? 'session' : 'personal', touch, integration },
                host.origin,
              ),
            }
          }
          if (site === undefined) return { origin, code: service.issue(canRead), linkWindowMs: previewLinkMs }
          // Root-relative links, assets and HMR must all retain this launch's cookie.
          const host = new URL(origin)
          const parent = host.hostname
          host.hostname = `s-${randomBytes(16).toString('hex')}.${parent}`
          if (host.hostname === parent) throw denied()
          const { route, revision, linkWindowMs } = await runtime.shared.resolve(process.env.PI_DOABLE_REPO!, site)
          return {
            origin: host.origin,
            code: service.issue(canRead, {
              ...route,
              shared: { site, revision, canRepair: () => can('editDraft') },
            }, host.origin),
            revision,
            linkWindowMs,
          }
        } catch {
          throw denied()
        }
      },
    }
  })
  // Ephemeral selection only. Never a grant, a route or a source of discovery.
  const edits = new Map<string, Static<typeof CopyPatch>>()
  // Cache only shared source data. Recheck access and overlay identity on every read.
  async function bySharedChange(repo: string, head: string) {
    const rows = []
    for (const site of await listWebsites(repo, head)) {
      const at = (await sharedHistory(repo, head, site.id).catch(() => []))[0]?.at
      const time = Date.parse(at ?? '')
      rows.push({ site, time: Number.isFinite(time) ? time : -Infinity })
    }
    return rows.sort((a,b) => b.time - a.time || (a.site.id < b.site.id ? -1 : 1)).map(row => row.site)
  }
  let recent: { repo: string; head: string; cards: Awaited<ReturnType<typeof listWebsites>> } | undefined
  const images = thumbnails()
  const focus = new Map<string, string>()
  const hookProposals = new Map<string, { person: PersonId; expires: number; event?: string }>()
  thingServer(host, EditPane, {
    implement: () => ({}),
    deleted: async (pane, ctx) => {
      await (await ctx.get(Gateway, {})).clearScene({ pane }, ctx)
    },
  })
  thingServer(host, Catalog, {
    values: [FeedbackLog, ReleaseLog, Sessions, Identities, AppliedModels],
    implement: ({ self, caller, workspace, thing }) => {
      const things = self.get(Things, {})
      const gateway = self.get(Gateway, {})
      const people = self.get(People, {})
      const log = FeedbackLog.at(self, thing)
      const applied = AppliedModels.at(self, thing)
      const sessions = Sessions.at(self, thing)
      const identities = Identities.at(self, thing)
      async function catalogCards(repo: string) {
        return withIdentities(await listWebsites(repo))
      }
      function withIdentities(cards: Awaited<ReturnType<typeof listWebsites>>) {
        const overrides = new Map(identities.value.value.map(row => [row.id, row]))
        return cards.map(card => ({ ...card, ...overrides.get(card.id) }))
      }
      async function updateIdentity(
        request: { id: string; version: string } & ({ name: string } | { action: 'confirmArchive' | 'restore' }),
        ctx: Parameters<typeof identities.update>[1],
      ) {
        if (caller.kind !== 'person') throw denied()
        const { id, version } = request
        const repo = await access('createSite')
        const card = (await catalogCards(repo)).find(site => site.id === id)
        if (!card) throw denied()
        const name = 'name' in request ? request.name.trim() : card.name
        if (!label(name)) throw invalid('args', 'Enter a single-line website name.')
        const archived = 'action' in request ? request.action === 'confirmArchive' : !!card.archived
        const next = { id, name, archived, version: uuidv7() }
        await access('createSite')
        await identities.update(rows => {
          const current = rows.find(row => row.id === id)
          if ((current?.version ?? '') !== version || (card.version ?? '') !== version ||
              ('action' in request && archived === !!current?.archived))
            throw invalid('args', 'Website changed. Refresh and retry.')
          return [...rows.filter(row => row.id !== id), next]
        }, ctx)
        return { ...card, ...next }
      }
      const association = () => sessions.value.value.find((row) => row.session === workspace)
      // Existing general sessions keep their pre-redesign draft access.
      function requireDraftSite(id: string) {
        const row = association()
        if (row && row.id !== id) throw denied()
      }
      const receipts = ReleaseLog.at(self, thing)
      async function access(tick: string, principal = caller) {
        const callerKey = callerKeyOf(principal)
        const local = await things.answerOf({ workspace, thing, callerKey }, BACKGROUND_CONTEXT)
        const project = process.env.PI_DOABLE_PROJECT
        // Agents have a native session role, not necessarily a project role.
        // Check native ancestry without a person lookup. The worker may generate in its own session,
        // never as a person or with launch or sharing rights.
        if (
          principal.kind === 'agent' &&
          principal.session === workspace &&
          local?.depth === 1 &&
          local.ticks.includes(tick) &&
          project &&
          process.env.PI_DOABLE_REPO
        ) {
          // Workers cannot enumerate ancestors. Use the server only for
          // placement, never as a substitute for the worker's own ticks.
          const placement = await things.answerOf({
            workspace: project as WorkspaceId, thing, callerKey: callerKeyOf({ kind: 'server' }),
          }, BACKGROUND_CONTEXT)
          const boundProject = association()?.project
          if (placement?.depth === 0 && placement.kind === Catalog.name && (!boundProject || boundProject === project))
            return process.env.PI_DOABLE_REPO
          throw denied()
        }
        // A bound worker must never fall through into person authorization.
        if (principal.kind === 'agent' && association()) throw denied()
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
      function selectedWebsiteId() {
        const id = focus.get(key)
        if (!id) return ''
        // Archive hides temporary selections, not the shared website this session belongs to.
        const row = association()
        if (row?.id === id && hasSharedWebsite(row)) return id
        return identities.value.value.some(site => site.id === id && site.archived) ? '' : id
      }
      function choose(id: string) {
        if (focus.size >= 256) focus.delete(focus.keys().next().value!)
        focus.set(key, id)
      }
      async function draft(id: string, ctx: Context, change?: Static<typeof DraftChange>, sessionDraft?: boolean) {
        requireDraftSite(id)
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
          const row = draftTarget(sessionDraft)
          if (row?.checkpoint && (!draftBelongsToSessionOrPerson(row, caller.person) || save)) throw denied()
          const sessionBindings = hasSharedWebsite(association()) && await hasSessionBindings(repo, id)
          const result = await editDraft(repo, workspace, row?.sessionDraft ? null : caller.person, id, save, row?.checkpoint)
          return sessionBindings ? { ...result, sessionBindings: true } : result
        } catch {
          throw invalid('args', 'Draft unavailable', { message: messages.message('draftFailed') })
        }
      }
      // When chat starts from shared source, the existing personal RPCs must
      // keep addressing the person's worktree, even in this very session.
      function draftTarget(sessionDraft?: boolean) {
        const row = association()
        if (sessionDraft && !row?.sessionDraft) throw denied()
        return hasSharedWebsite(row) && !sessionDraft ? undefined : row
      }
      async function apply({ id, sessionDraft, candidate }: { id: string; sessionDraft: boolean; candidate?: string }, ctx: Parameters<typeof sessions.update>[1]) {
        if (caller.kind !== 'person' || workspace === process.env.PI_DOABLE_PROJECT) throw denied()
        const authorize = async () => {
          requireDraftSite(id)
          const row = association()
          if (row && (!hasSharedWebsite(row) || (row.project && row.project !== process.env.PI_DOABLE_PROJECT))) throw denied()
          await access('createSite')
          ctx.abortSignal?.throwIfAborted()
          return access('editDraft')
        }
        const repo = await authorize()
        try {
          return await withDraftLock(repo, () => applyChanges({
            repo, thing, workspace, person: caller.person, id, sessionDraft, candidate, authorize,
            session: association(), model: rev => modelAt(repo, id, rev),
            remember: async (rev, input) => {
              const tree = await git(repo, ['rev-parse', `${rev}:sites/${id}`])
              await applied.update(rows => [...rows.filter(row => row.id !== id || row.tree !== tree), { id, tree, input }], ctx)
            },
          }))
        } catch {
          throw invalid('args', 'Draft or shared version changed or unavailable. Review changes again.')
        }
      }
      async function modelAt(repo: string, id: string, rev: string) {
        const site = `sites/${id}`, hero = `${site}/src/hero.en.json`
        const known = async (revision: string) => {
          const tree = await git(repo, ['rev-parse', `${revision}:${site}`])
          return applied.value.value.find(r => r.id === id && r.tree === tree)?.input ??
            sessions.value.value.find(r => r.id === id && r.sharedModel?.tree === tree)?.sharedModel?.input
        }
        const exact = await known(rev)
        if (exact) return exact
        // Direct Publish doesn't register a model. Only reuse a verified tree
        // from the shared lineage when nothing except hero copy has changed.
        const structural = await git(repo, ['log', '--first-parent', '-1', '--format=%H', rev,
          '--', site, `:(exclude)${hero}`])
        if (!structural || structural === rev) return
        const model = await known(structural)
        if (!model || !(await git(repo, ['ls-tree', rev, hero])).startsWith('100644 blob ')) return
        const copy = await heroAt(repo, id, rev).catch(() => undefined)
        if (copy) return withHero(model, copy)
      }
      async function sharedComposition(repo: string, id: string) {
        const base = await sharedCardRevision(repo, id)
        const input = await modelAt(repo, id, base)
        if (input) return { base, input }
      }
      function matchingEditRow(row: ReturnType<typeof association>, identity: Static<typeof EditIdentity>, configuredProject: string | undefined) {
        const revision = row?.revisions?.at(-1)
        const { pane, widget, checkpoint, version } = identity
        if (!row?.sessionDraft || !row.id || !row.project || row.project !== configuredProject ||
            row.checkpoint !== checkpoint || row.rendered !== checkpoint || revision?.record.checkpoint !== checkpoint ||
            row.pane !== pane || row.widget !== widget || row.editVersion !== version) return
        return { row, revision, id: row.id, project: row.project }
      }
      function renderAdvice(row: ReturnType<typeof association>) {
        const failure = row?.renderProblem
        if (!row?.sessionDraft || !failure || row.checkpoint !== failure.checkpoint ||
            row.pane !== failure.pane || row.widget !== failure.widget || row.editVersion !== failure.version) return
        return { problem: failure.problem, retryEdit: failure.retryEdit }
      }
      // This is also the server-local authority check for contextual actions.
      // Identity from the browser is only a condition, not proof of visibility or intent.
      async function readEditScene(identity: Static<typeof EditIdentity>, ctx: Parameters<typeof sessions.update>[1]): Promise<Static<typeof EditScene>> {
        if (caller.kind !== 'person' || ctx.principal?.kind !== 'person' || ctx.principal.person !== caller.person) throw denied()
        const { pane, widget, version } = identity
        const callerKey = callerKeyOf(caller)
        function bound() {
          const current = matchingEditRow(association(), identity, process.env.PI_DOABLE_PROJECT)
          if (!current || current.row.scenePending || renderAdvice(current.row)) throw denied()
          return { identity, project: current.project, session: workspace, catalog: thing, site: current.id }
        }
        const binding = bound()
        const checkAccess = async () => {
          await access('editDraft')
          const [member, surface, view] = await Promise.all([
            things.answerOf({ workspace, thing: workspace, callerKey }, ctx),
            things.answerOf({ workspace, thing: widget, callerKey }, ctx),
            things.answerOf({ workspace, thing: pane, callerKey }, ctx),
          ])
          if (!projectRole(member, 'participant') || surface?.depth !== 0 || surface.kind !== WidgetKind.name ||
              !surface.ticks.includes('read') || view?.depth !== 0 || view.kind !== EditPane.name ||
              !view.ticks.includes('read')) throw denied()
        }
        await checkAccess()
        const ref = await ctx.get(WidgetKind.contract, { workspace, thing: widget as WidgetId })
        if (ref.newest?.value.version !== version) throw denied()
        const checkStillCurrent = async () => {
          await checkAccess()
          if (ref.newest?.value.version !== version || !isDeepStrictEqual(bound(), binding)) throw denied()
          ctx.abortSignal?.throwIfAborted()
        }
        const { scene } = await gateway.readScene(binding, ctx).catch(async () => {
          // Unlike a missing/legacy scene, an I/O failure on the still-verified
          // identity can be retried by reading again, without rendering or writing.
          await checkStillCurrent()
          throw new PluginError(EDIT_SCENE_READ_RETRY, 'Could not read the current Edit scene. Try reading it again.')
        })
        if (!scene) throw denied()
        await checkStillCurrent()
        return scene
      }
      // Route names and source come only from this authorized session's
      // exact saved revision. Never disclose a superseded capture on return.
      async function verifySession(checkpoint: string, ctx: Context, inline = false) {
        const tick = inline ? 'editDraft' : 'propose'
        if (inline ? caller.kind !== 'person' : caller.kind !== 'agent' || caller.session !== workspace) throw denied()
        const repo = await access(tick)
        function current() {
          const row = association()
          const revision = row?.revisions?.at(-1)
          if (!row?.sessionDraft || !row.project || !row.id || !checkpoint || row.checkpoint !== checkpoint ||
              revision?.record.checkpoint !== checkpoint) throw denied()
          return { id: row.id, project: row.project, input: revision.input }
        }
        const { id, project, input } = current()
        const tree = await git(repo, ['rev-parse', `${checkpoint}:sites/${id}`])
        const report = await gateway.verify({ tree, paths: routePaths(input) }, ctx)
        if (await access(tick) !== repo) throw denied()
        const now = current()
        if (now.id !== id || now.project !== project) throw denied()
        return { checkpoint, ...checkModels(input.source?.app ?? '', report) }
      }
      async function render(requested: string | undefined, ctx: Parameters<typeof sessions.update>[1], correction = false) {
        const tick = correction ? 'editDraft' : 'propose'
        if (correction) {
          if (caller.kind !== 'person' || !association()?.widget) throw denied()
        } else if (caller.kind !== 'agent' || caller.session !== workspace) throw denied()
        const repo = await access(tick)
        // Serialize per surface; don't hold the repository during SSR.
        // Duplicate completions reuse the saved version, superseded ones
        // fail the requested/commit checks. Never take these locks in reverse.
        return withDraftLock(`edit:${workspace}`, async () => {
          const row = association()
          if (!row?.project || !row.id || (row.checkpoint && !row.sessionDraft)) throw denied()
          const { id, widget, project } = row
          // Only an explicit worker open can start from recognized shared source.
          // A completion must never fall through to shared after its draft changed.
          if (requested !== undefined && requested !== row.checkpoint) throw denied()
          const shared = !row.checkpoint && !correction ? await sharedComposition(repo, id) : undefined
          const checkpoint = row.checkpoint ?? shared?.base
          const input = row.sessionDraft ? row.revisions?.at(-1)?.input : shared?.input
          if (!checkpoint || !input) throw denied()
          const current = async () => {
            const now = association()
            if (now?.id !== id || now.project !== project || now.checkpoint !== row.checkpoint || await access(tick) !== repo ||
                (shared && await sharedCardRevision(repo, id) !== shared.base)) throw denied()
          }
          const preview = shared ? 'shared Preview' : 'Preview session draft'
          const replaced = replacedEdit(preview)
          const surface = async () => {
            if (!widget) return
            const answer = await things.answerOf({ workspace, thing: widget, callerKey: callerKeyOf(caller) }, ctx)
            if (answer?.depth !== 0 || !answer.ticks.includes('write')) throw denied()
            const ref = await ctx.get(WidgetKind.contract, { workspace, thing: widget as WidgetId })
            if (!ref.writeVersion || !ref.newest) throw denied()
            if (ref.newest.value.version !== row.editVersion) return null
            return ref
          }
          // Repack old DOM projections on the next authorized Edit render,
          // never on a read. Backfilling a different renderer's pending scene
          // would pair it with a Widget that contains different markup.
          const dynamic = !!input.source && !input.pages.some(page => page.sections.length)
          const compatible = !dynamic || row.domRenderVersion === DOM_RENDER_VERSION
          const pending = compatible && !shared && row.scenePending && row.pane && widget && row.editVersion && row.rendered === checkpoint
            ? { pane: row.pane, widget, version: row.editVersion, checkpoint } : undefined
          const tree = await git(repo, ['rev-parse', `${checkpoint}:sites/${id}`])
          // Initial sharing makes a merge commit but can preserve the exact
          // Website tree. Keep the snapshot's original checkpoint label.
          const matches = row.rendered === checkpoint || (shared && row.rendered &&
            await git(repo, ['rev-parse', `${row.rendered}:sites/${id}`]) === tree)
          async function address() {
            if (row!.pane) return row!.pane
            const destination = await ctx.get(Workspace, { workspace })
            const { thing } = await destination.makeThing!({ kind: EditPane.name, name: 'Edit', input: {} }, ctx)
            await sessions.update(rows => {
              rows.find(r => r.session === workspace)!.pane = thing
              return rows
            }, ctx)
            return thing
          }
          const existing = await withDraftLock(repo, async () => {
            await current()
            if (await surface() === null) return replaced
            if (widget && compatible && matches && !pending) {
              const advice = renderAdvice(row)
              return { widget, pane: await address(), ...(advice && { ...advice, snapshotVersion: row.editVersion }) }
            }
          })
          if (existing) return existing
          async function reportProblem(problem: string, retryEdit: boolean) {
            const advice = { problem: problem.slice(0, 320), retryEdit }
            const failedCheckpoint = checkpoint
            if (!row?.sessionDraft || !failedCheckpoint) return advice
            return withDraftLock(repo, async () => {
              await current()
              if (await surface() === null) return replaced
              await sessions.update(rows => {
                const now = rows.find(r => r.session === workspace)
                if (!now?.sessionDraft || now.id !== id || now.project !== project || now.checkpoint !== failedCheckpoint ||
                    now.pane !== row.pane || now.widget !== widget || now.editVersion !== row.editVersion) throw denied()
                now.renderProblem = {
                  ...advice, checkpoint: failedCheckpoint, stamp: uuidv7(),
                  ...(now.pane && { pane: now.pane }), ...(widget && { widget }),
                  ...(now.editVersion !== undefined && { version: now.editVersion }),
                }
                return rows
              }, ctx)
              return advice
            })
          }
          const configured = Number(process.env.PI_DOABLE_EDIT_LIMIT)
          const limit = Number.isInteger(configured) && configured > 0 && configured <= 12 ? configured : 12
          if (!pending && (row.editWrites ?? 0) >= limit) return reportProblem(`Edit history limit reached. Open ${preview}.`, false)
          const design = input.designSystem ? (await theme(repo, input.designSystem)).css : ''
          const paths = routePaths(input)
          const { html, scene, sceneTooLarge, failure } = await gateway.validate({ tree, paths, edit: { input, checkpoint, design, shared: !!shared } }, ctx)
          if (!html) return reportProblem(`${failure ?? 'Edit unavailable.'} Retry Edit or open ${preview}.`, true)
          async function saveProjection(identity: Static<typeof EditIdentity>, scene: Static<typeof EditScene>, created: boolean) {
            const { pane, widget, version } = identity
            const result = { pane, widget, version, created }
            try {
              await gateway.writeScene({ binding: { identity, project, session: workspace, catalog: thing, site: id }, scene }, ctx)
              await sessions.update(rows => {
                const current = matchingEditRow(rows.find(r => r.session === workspace), identity, project)
                if (!current?.row.scenePending || current.id !== id) throw denied()
                delete current.row.scenePending
                delete current.row.renderProblem
                return rows
              }, ctx)
              return result
            } catch {
              ctx.abortSignal?.throwIfAborted()
              return { ...result, problem: sceneProblem, retryEdit: true }
            }
          }
          return withDraftLock(repo, async () => {
            await current()
            if (pending) {
              // Backfill only the exact acknowledged, still-current Widget
              // version, from verified source. Never read Widget HTML or write
              // a Widget version here (including when history is at its cap).
              const scope = await things.answerOf({ workspace, thing: pending.pane, callerKey: callerKeyOf(caller) }, ctx)
              if (scope?.depth !== 0 || scope.kind !== EditPane.name || !scope.ticks.includes('read')) throw denied()
              const current = matchingEditRow(association(), pending, process.env.PI_DOABLE_PROJECT)
              if (!current?.row.scenePending || current.id !== id) throw denied()
              if (await surface() === null) return replaced
              if (sceneTooLarge) {
                await sessions.update(rows => {
                  const now = matchingEditRow(rows.find(r => r.session === workspace), pending, project)
                  if (!now?.row.scenePending || now.id !== id) throw denied()
                  delete now.row.scenePending
                  now.row.renderProblem = oversizeStatus(pending)
                  return rows
                }, ctx)
                await gateway.clearScene({ pane: pending.pane }, ctx).catch(() => undefined)
                return await surface() === null ? replaced : {
                  pane: pending.pane, widget: pending.widget, snapshotVersion: pending.version, ...oversizeAdvice,
                }
              }
              if (!scene) return { pane: pending.pane, widget: pending.widget, problem: sceneProblem, retryEdit: true }
              const result = await saveProjection(pending, scene, false)
              return await surface() === null ? replaced : result
            }
            // Charge before the external write. Cancellation or lost
            // acknowledgement must not give the budget back.
            await sessions.update(rows => {
              const r = rows.find(r => r.session === workspace)
              if (!r || r.checkpoint !== row.checkpoint || (r.editWrites ?? 0) >= limit) throw denied()
              r.editWrites = (r.editWrites ?? 0) + 1
              return rows
            }, ctx)
            const target = await surface()
            if (target === null) return replaced
            const destination = await ctx.get(Workspace, { workspace })
            if (ctx.principal?.kind !== (correction ? 'person' : 'worker')) throw denied()
            if (target && row.rendered) {
              await current()
              if (!target.changeState || !target.widgetState) throw denied()
              const display = restoredDisplay(input, target.widgetState.value.value, row.rendered)
              await target.changeState({ ops: [['s', [`display:${checkpoint}`], display]] }, ctx)
            }
            const pane = await address()
            await current()
            if (target && await surface() === null) return replaced
            const version = target ? await target.writeVersion!({ html }, ctx) : 1
            const saved = widget ?? (await destination.makeThing!({ kind: WidgetKind.name, name: 'Edit snapshot', input: { html } }, ctx)).thing
            // Record the acknowledged Widget before attempting scene storage.
            // This is bookkeeping for an acknowledged native write. Never
            // advertise a pending scene or infer one from mutable Widget HTML.
            await sessions.update(rows => {
              const r = rows.find(r => r.session === workspace)
              if (!r || r.id !== id || r.checkpoint !== row.checkpoint || r.pane !== pane || r.project !== project) throw denied()
              r.widget = saved
              r.editVersion = version
              r.rendered = checkpoint
              if (dynamic) r.domRenderVersion = DOM_RENDER_VERSION
              else delete r.domRenderVersion
              if (sceneTooLarge) r.renderProblem = oversizeStatus({ checkpoint, pane, widget: saved, version })
              else delete r.renderProblem
              if (scene) r.scenePending = true
              else delete r.scenePending
              return rows
            }, ctx)
            if (scene) return saveProjection({ pane, widget: saved, version, checkpoint }, scene, !widget)
            await gateway.clearScene({ pane }, ctx).catch(() => undefined)
            return sceneTooLarge
              ? { widget: saved, created: !widget, pane, snapshotVersion: version, ...oversizeAdvice }
              : { widget: saved, created: !widget, pane, version }
          })
        })
      }
      // Browser selection names a target, never an actor, binding or source
      // path. Require a unique occurrence in the exact stored scene and the
      // canonical mapping from this Session draft's saved composition.
      async function editTarget(target: Target, ctx: Parameters<typeof sessions.update>[1]) {
        const { identity, route, key, purpose } = target
        const scene = await readEditScene(identity, ctx)
        const current = matchingEditRow(association(), identity, process.env.PI_DOABLE_PROJECT)
        if (!current || current.row.scenePending || renderAdvice(current.row)) throw denied()
        const pages = scene.pages.filter(page => page.route === route)
        if (pages.length !== 1) throw denied()
        const input = current.revision.input
        const scope = { id: current.id, project: current.project, input }
        if (purpose === 'text') {
          const matches = pages[0].nodes.flatMap(node => node.tag === 'text' && node.field?.key === key
            ? [{ field: node.field, text: node.text }] : [])
          const field = resolveField(input, route, key)
          if (matches.length !== 1 || !field?.change || !field.limit || matches[0].field.limit !== field.limit ||
              matches[0].field.label !== field.label || matches[0].text !== field.value) throw denied()
          return { ...scope, label: field.label, original: field.value, limit: field.limit }
        }
        const matches = pages[0].nodes.flatMap(node => node.tag !== 'text' && node.block?.key === key ? [node.block] : [])
        if (input.source && /^dom(?:\.\d+)*$/.test(key) && matches.length === 1)
          return { ...scope, label: matches[0].label, original: undefined, limit: undefined }
        const block = resolveBlock(input, route, key)
        if (matches.length !== 1 || !block || matches[0].label !== block.label) throw denied()
        return { ...scope, label: block.label, original: undefined, limit: undefined }
      }
      function actionPerson(ctx: Parameters<typeof sessions.update>[1]) {
        if (caller.kind !== 'person' || ctx.principal?.kind !== 'person' || caller.person !== ctx.principal.person)
          throw denied()
        return caller.person
      }
      function takeAction(receipt: string, purpose: Target['purpose'], ctx: Parameters<typeof sessions.update>[1]) {
        const person = actionPerson(ctx)
        const action = editActions.get(receipt)
        if (!action || action.expired() || action.target.purpose !== purpose || action.catalog !== thing ||
            action.person !== person || action.session !== workspace) throw forbidden('Open the target again in current Edit.')
        editActions.delete(receipt)
        return action
      }
      async function currentTarget(action: EditAction & { expired: () => boolean }, ctx: Parameters<typeof sessions.update>[1]) {
        if (actionPerson(ctx) !== action.person || action.expired()) throw denied()
        const current = await editTarget(action.target, ctx)
        if (current.id !== action.id || current.project !== action.project || current.label !== action.label ||
            current.original !== action.original || current.limit !== action.limit)
          throw forbidden('The target changed. Open it again in current Edit.')
        return current
      }
      async function mainChat(ctx: Parameters<typeof sessions.update>[1]) {
        actionPerson(ctx)
        const session = sessionOf(workspace)
        const { answer } = await ctx.get(SessionAccess, { session, callerKey: callerKeyOf(caller) })
        const current = answer.value
        if (!current?.ticks.includes('send')) throw forbidden('You cannot send to this Website session.')
        const agentThing = current.agentThing as AgentThingId
        const agent = await ctx.get(AgentKind.contract, { workspace, thing: agentThing })
        const conversation = agent.main?.value
        const stillCurrent = () => {
          const latest = answer.value
          return latest?.agentThing === agentThing && latest.ticks.includes('send') && agent.main?.value === conversation
        }
        if (!conversation || !stillCurrent()) throw forbidden('The main chat is unavailable.')
        const destination: Destination = { agentThing, conversation }
        return { session, destination, stillCurrent }
      }
      function promptContext(action: EditAction) {
        const { route, key, identity } = action.target
        return `Website Edit target: ${action.label}\nWebsite: ${action.id}\nCheckpoint: ${identity.checkpoint}\nRoute: ${route}\nElement key: ${key}\nInstruction:`
      }
      async function revise(change: Static<typeof Revision> | Static<typeof Restoration>, ctx: Parameters<typeof sessions.update>[1], correction?: EditAction & { expired: () => boolean }) {
        const { id, base, request } = change
        if (!correction && (caller.kind !== 'agent' || caller.session !== workspace)) throw denied()
        const tick = correction ? 'editDraft' : 'propose'
        const repo = await access(tick)
        return withDraftLock(repo, async () => {
          const row = association()
          if (await access(tick) !== repo || !row?.project || row.id !== id || (row.checkpoint && !row.sessionDraft)) throw denied()
          const revisions = row.revisions ?? []
          const restore = 'restore' in change ? change.restore : undefined
          const target = revisions.find(r => r.record.checkpoint === restore)
          const input = 'input' in change ? change.input : target?.input
          if (!input) throw invalid('args', 'Select a checkpoint from this draft history.')
          const summary = 'summary' in change ? change.summary : `Restored checkpoint ${restore!.slice(0, 10)}`
          // Preview is best-effort after persistence. Keep the saved identity
          // available to Edit, without storing transient outcomes in history.
          const refresh = async (record: Static<typeof Checkpoint>, checkpoint = record.checkpoint) => {
            try {
              await editDraft(repo, workspace, null, id, undefined, checkpoint)
            } catch {
              return { ...record, retryPreview: true, previewProblem: 'Checkpoint saved, but Preview refresh failed. Retry the same request to refresh without another edit.' }
            }
            return record
          }
          const prior = revisions.find(r => r.record.request === request)
          if (prior && prior.restore === restore && prior.record.base === base && prior.record.summary === summary && isDeepStrictEqual(input, prior.input)) {
            // Initial sharing clears checkpoint, not the live Session tab.
            // Replay may acknowledge an older edit; never rewind the worktree.
            const receipt = await refresh(prior.record, row.checkpoint ?? revisions.at(-1)!.record.checkpoint)
            return row.checkpoint === receipt.checkpoint ? receipt : { ...receipt, superseded: true }
          }
          const shared = !row.checkpoint ? await sharedComposition(repo, id) : undefined
          const previous = shared?.input ?? revisions.at(-1)?.input
          if (!previous || (!shared && !row.checkpoint)) throw denied()
          if (prior || (row.checkpoint ?? shared?.base) !== base) throw forbidden('Draft changed. Check current and resume before editing.')
          // Git can acknowledge initial sharing before Pi persists the link.
          // Keep the confirmed checkpoint retryable until a person finishes it.
          if (row.checkpoint && !row.sharedBase && await git(repo, ['ls-tree', 'HEAD', `sites/${id}`]))
            throw forbidden('Sharing is incomplete. Ask a participant to retry Share first draft before editing.')
          if (!input.source && !correction && !target) throw invalid('args', 'Supply complete website source for chat edits.')
          if (input.name !== previous.name || input.brand !== previous.brand || input.designSystem !== previous.designSystem)
            throw invalid('args', 'Keep the original name, brand and design pin.')
          const transitions = revisionTransitions(row, base, request)
          type Session = NonNullable<typeof row>
          const persist = async (apply: (current: Session) => Session) => {
            if (await access(tick) !== repo || (shared && (await sharedComposition(repo, id))?.base !== base)) throw denied()
            if (correction) await currentTarget(correction, ctx)
            ctx.abortSignal?.throwIfAborted()
            await sessions.update(rows => {
              const index = rows.findIndex(r => r.session === workspace)
              const current = rows[index]
              if (!current || current.id !== id || current.checkpoint !== row.checkpoint) throw denied()
              rows[index] = apply(current)
              return rows
            }, ctx)
          }
          const sourceFailure = async (message: string): Promise<never> => {
            // A rejected literal correction is not a shareable worker repair attempt.
            if (correction) throw invalid('args', message)
            const failure = transitions.sourceFailure(input, message, Number(process.env.PI_DOABLE_REPAIRS ?? 1))
            await persist(failure.apply)
            throw invalid('args', failure.problem)
          }
          if (correction) await currentTarget(correction, ctx)
          const staging = target
            ? restoreSite(repo, id, base, target.record.checkpoint)
            : stageRevision(repo, id, base, input)
          const tree = await staging.catch(error => {
            if (error instanceof SourceFailure) return sourceFailure(error.message)
            throw invalid('args', 'Draft staging unavailable. Check host storage and starter, then retry.')
          })
          if (correction) {
            // Fail closed on generator drift: a correction must not change code,
            // layout or even a second copy file alongside the selected text.
            const changed = await git(repo, ['diff', '--name-only', base, tree])
            if (!changed.startsWith(`sites/${id}/src/`) || !/^[a-z0-9/-]+\.en\.json$/.test(changed))
              throw forbidden('Source mapping changed. Refresh Edit.')
          }
          const site = await git(repo, ['rev-parse', `${tree}:sites/${id}`])
          // Matching a literal to a unique copy value is only a hypothesis.
          // Require the new render to change exactly that run before saving.
          const verify = correction && input.source ? {
            input, checkpoint: base, shared: false,
            design: input.designSystem ? (await theme(repo, input.designSystem)).css : '',
          } : undefined
          const { failure, pageFailed, scene } = await gateway.validate({ tree: site, paths: routePaths(input), edit: verify }, ctx)
          if (failure && pageFailed) return sourceFailure(failure)
          if (failure) throw invalid('args', failure)
          if (correction && verify) {
            const { identity, route, key } = correction.target
            const expected = structuredClone((await readEditScene(identity, ctx)).pages)
            const run = expected.find(p => p.route === route)?.nodes.find(n => n.tag === 'text' && n.field?.key === key)
            const field = resolveField(input, route, key)
            if (!field || run?.tag !== 'text') throw denied()
            run.text = field.value
            if (!isDeepStrictEqual(expected, scene?.pages))
              throw invalid('args', 'This text does not map to one rendered change. Use an Edit prompt instead.')
          }
          if (await access(tick) !== repo) throw denied()
          ctx.abortSignal?.throwIfAborted()
          if (correction) await currentTarget(correction, ctx)
          const checkpoint = await git(repo, [...commitTree(caller.kind === 'person' ? caller.person : { session: workspace }), tree, '-p', base, '-m', summary])
          const ref = `refs/doable/first/${firstRequest(repo, workspace, null)}-edit/${checkpoint}`
          await git(repo, ['update-ref', ref, checkpoint])
          const record = { base, request, checkpoint, actor: correction ? 'person' as const : workspace, summary, time: new Date().toISOString() }
          const revision = { record, input, ...(restore ? { restore } : {}) }
          await persist(current => transitions.checkpoint(current, revision, !!shared))
          return refresh(record)
        })
      }
      async function firstDraft(
        input: Static<typeof Generation>,
        ctx: Parameters<typeof sessions.update>[1],
        person: PersonId | null,
      ) {
        const authorize = async () => {
          try {
            return await access(person === null ? 'propose' : 'createSite')
          } catch {
            throw forbidden('Creation access unavailable. Ask a project Admin to check your role.')
          }
        }
        const repo = await authorize()
        return withDraftLock(repo, async () => {
          await authorize()
          const row = association()
          // A replay may recover only its own checkpoint. Legacy unbound rows
          // without a creation marker remain confirmed-only.
          if (row?.checkpoint && (person === null ? row.sessionDraft : row.owner === person)) return {}
          if (!eligibleForGeneration(row))
            throw forbidden('Generation unavailable. Use a new Website session.')
          const reserved = new Set(sessions.value.value.flatMap(r => r.id ? [r.id] : []))
          const first = await generate(repo, workspace, person, input, reserved,
            async (tree, paths) => {
              const { failure } = await gateway.validate({ tree, paths }, ctx)
              if (failure) throw new GenerationFailure(failure)
              await authorize().catch(() => { throw new AccessLost() })
              ctx.abortSignal?.throwIfAborted()
            }).catch(error => {
              if (error instanceof AccessLost) throw forbidden('Creation access changed. Ask a project Admin to check your role.')
              if (error instanceof SourceFailure || error instanceof DesignFailure || error instanceof GenerationFailure) throw invalid('args', error.message)
              throw invalid('args', 'Could not prepare the website. Check website source and routes before retrying.')
            })
          await authorize()
          await sessions.update(rows => {
            const current = rows.find(r => r.session === workspace)
            if (!current || current.id || rows.some(r => r.id === first.id)) throw denied()
            delete current.creating
            const { base, request, ...binding } = first
            Object.assign(current, binding)
            if (person === null) {
              delete current.owner
              current.project = process.env.PI_DOABLE_PROJECT as WorkspaceId
              current.sessionDraft = true
              current.revisions = [{ input, record: { base, request, checkpoint: first.checkpoint,
                actor: workspace, summary: `First draft of ${first.id}`, time: new Date().toISOString() } }]
            } else current.owner = person
            return rows
          }, ctx)
          return {}
        })
      }
      async function publisher(
        id: string,
        target: string,
        ctx: Parameters<typeof receipts.update>[1],
      ) {
        const row = association()
        if (
          (row?.checkpoint && !hasSharedWebsite(row)) ||
          caller.kind !== 'person' ||
          workspace === process.env.PI_DOABLE_PROJECT ||
          (target !== 'staging' && target !== 'production')
        )
          throw denied()
        requireDraftSite(id)
        const authorize = async () => {
          if (!enabled(target as 'production' | 'staging')) throw denied()
          if (target === 'production') {
            await access('publishProduction')
          }
          return access('publishStage')
        }
        const repo = await authorize()
        return {
          repo,
          provider: resolve({ repo, id, target }),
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
      async function hasSessionBindings(repo: string, id: string) {
        const row = association()
        if (row?.sessionDraft || row?.sharedModel) return true
        if (!row?.project || row.checkpoint) return false
        // Binding before the first edit creates a Session worktree. A later
        // shared pin change invalidates composition, not that binding scope.
        const { dir } = draftLocation(repo, workspace, null, id)
        const existing = await lstat(dir).catch(() => undefined)
        return existing?.isDirectory() || !!await sharedComposition(repo, id)
      }
      async function bindings(
        { id, sessionDraft }: { id: string; sessionDraft?: boolean },
        ctx: Context,
        change?: { connection: string; enabled: boolean },
      ) {
        requireDraftSite(id)
        const repo = await access('editDraft')
        if (caller.kind !== 'person' || workspace === process.env.PI_DOABLE_PROJECT) throw denied()
        try {
          // The original Session grant outlives initial sharing, including
          // the interval before another checkpoint exists.
          const row = association()
          if (sessionDraft && !await hasSessionBindings(repo, id)) throw denied()
          const owner = sessionDraft || draftTarget()?.sessionDraft ? null : caller.person
          await editDraft(repo, workspace, owner, id, undefined, owner === null ? row?.checkpoint : undefined)
          const scope = draftLocation(repo, workspace, owner, id)
          return await withDraftLock(scope.dir, async () => {
            if (change) {
              if ((await access('editDraft')) !== repo) throw denied()
              ctx.abortSignal?.throwIfAborted()
            }
            return connections({ ...scope, person: caller.person }, change)
          })
        } catch {
          throw invalid('args', 'Connection unavailable', {
            message: messages.message('integrationError'),
          })
        }
      }
      async function releaseHistory(
        { id, target }: { id: string; target: string },
        ctx: Parameters<typeof receipts.update>[1],
      ) {
        if (caller.kind !== 'person' || (target !== 'production' && target !== 'staging'))
          throw denied()
        const repo = await access('launchSite')
        return history({ log: receipts, ctx }, { repo, id, target, provider: resolve({ repo, id, target }) })
      }
      return {
        releaseHistory,
        releases: async (site, ctx) => legacyRows(await releaseHistory(site, ctx)),
        stagingEnabled: async () => {
          if (caller.kind !== 'person') throw denied()
          await access('launchSite')
          return enabled('staging')
        },
        productionEnabled: async () => {
          if (caller.kind !== 'person') throw denied()
          await access('launchSite')
          return enabled('production')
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
        connections: (scope, ctx) => bindings(scope, ctx),
        bindPreview: (change, ctx) => bindings(change, ctx, change),
        suggestEdit: async ({ id, copy }) => {
          requireDraftSite(id)
          if (
            workspace === process.env.PI_DOABLE_PROJECT ||
            !(await listWebsites(await access('propose'))).some((website) => website.id === id)
          )
            throw denied()
          if (edits.size >= 256) edits.delete(edits.keys().next().value!)
          edits.set(key + ':' + id, copy)
          choose(id)
          return {}
        },
        suggestions: async ({ id }) => {
          requireDraftSite(id)
          await access('editDraft')
          const copy = edits.get(key + ':' + id)
          return copy ? [copy] : []
        },
        previewDraft: async ({ id, sessionDraft }, ctx) => {
          requireDraftSite(id)
          if (caller.kind !== 'person') throw denied()
          const row = draftTarget(sessionDraft)
          if (row?.checkpoint && !draftBelongsToSessionOrPerson(row, caller.person)) throw denied()
          return gateway.issue({
            person: caller.person, workspace, thing, site: id, draft: true,
            sessionDraft: row?.sessionDraft, checkpoint: row?.checkpoint,
          }, ctx)
        },
        draft: ({ id, sessionDraft }, ctx) => draft(id, ctx, undefined, sessionDraft),
        sessionChanges: async ({ id }) => {
          if (caller.kind !== 'person') throw denied()
          await access('editDraft')
          await access('createSite')
          const row = association()
          if (row?.id !== id || !row.sessionDraft || !row.sharedBase) throw denied()
          return row.revisions?.map(r => r.record) ?? []
        },
        planApply: ({ id, sessionDraft }, ctx) => apply({ id, sessionDraft }, ctx),
        confirmApply: apply,
        saveDraft: (change, ctx) => draft(change.id, ctx, change),
        shareFirst: async ({ id, checkpoint }, ctx) => {
          if (caller.kind !== 'person') throw denied()
          const repo = await access('createSite')
          return withDraftLock(repo, async () => {
            const authorize = async () => {
              const row = association()
              if (!row || row.sharedBase || !draftBelongsToSessionOrPerson(row, caller.person) || row.id !== id || row.checkpoint !== checkpoint ||
                await access('createSite') !== repo) throw denied()
              ctx.abortSignal?.throwIfAborted()
            }
            await authorize()
            try {
              const tree = await git(repo, ['rev-parse', `${checkpoint}:sites/${id}`])
              await shareFirst(repo, workspace, caller.person, id, checkpoint, !!association()?.sessionDraft, authorize)
              await sessions.update(rows => {
                const current = rows.find(r => r.session === workspace)
                if (current?.checkpoint !== checkpoint) throw denied()
                // Only the explicitly shared composition is eligible for new
                // sessions. No failed attempts, history, notes or personal work.
                const input = current.revisions?.at(-1)?.input
                if (input && current.sessionDraft) current.sharedModel = {
                  tree, input: { ...input, assumptions: 'Started from the Shared revision.' },
                }
                delete current.failedBase
                delete current.failed
                delete current.budgets
                delete current.sessionDraft
                delete current.checkpoint
                delete current.assumptions
                return rows
              }, ctx)
              return {}
            } catch {
              throw invalid('args', 'Cannot share. Reopen the draft and retry.')
            }
          })
        },
        generate: (input, ctx) => {
          if (caller.kind !== 'person') throw denied()
          return firstDraft(input, ctx, caller.person)
        },
        verifySession: ({ checkpoint }, ctx) => verifySession(checkpoint, ctx),
        editScene: readEditScene,
        editSession: ({ checkpoint }, ctx) => render(checkpoint, ctx),
        commitEditText: async ({ receipt, proposal }, ctx) => {
          const action = takeAction(receipt, 'text', ctx)
          const { target: { route, key, identity }, id } = action
          const { input: previous } = await currentTarget(action, ctx)
          const input = structuredClone(previous)
          const field = resolveField(input, route, key)
          if (!field?.change || field.value !== action.original) throw denied()
          if (!proposal.trim() || proposal.length > field.limit || proposal === field.value || secret.test(proposal) ||
              /[\p{Bidi_Control}\p{Cs}\u0000-\u0008\u000b-\u001f\u007f]/u.test(proposal))
            throw invalid('args', 'Select editable text and enter different copy.')
          field.change(proposal)
          if (checkValue(RevisionInput, input)) throw invalid('args', 'Unsupported correction.')
          const saved = await revise({
            id, base: identity.checkpoint, request: receipt,
            input, summary: `Corrected ${route} ${key}`,
          }, ctx, action)
          const edit = await render(saved.checkpoint, ctx, true).catch(() => ({ problem: 'Checkpoint saved. Open Preview to see the current draft.' }))
          const verification = await verifySession(saved.checkpoint, ctx, true).catch(() => ({
            checkpoint: saved.checkpoint, ...blockedCheck('Saved checkpoint could not be verified.'),
          }))
          return { ...saved, edit, verification }
        },
        reviseSession: revise,
        restoreSession: revise,
        resumeSession: async ({ id, base }) => {
          if (caller.kind !== 'agent' || caller.session !== workspace) throw denied()
          const repo = await access('propose')
          const row = association()
          if (!row?.project || row.id !== id) throw denied()
          if (!row.checkpoint) {
            const shared = await sharedComposition(repo, id)
            if (shared?.base !== base || await access('propose') !== repo) throw denied()
            return { input: shared.input, history: row.revisions?.map(r => r.record) ?? [], failed: row.failedBase === base ? row.failed : undefined }
          }
          const latest = row?.revisions?.at(-1)
          if (!row?.sessionDraft || row.id !== id || !latest || row.checkpoint !== base) throw denied()
          return { failed: row.failed, input: latest.input, history: row.revisions!.map(r => r.record) }
        },
        generateSession: (input, ctx) => {
          if (caller.kind !== 'agent' || caller.session !== workspace) throw forbidden('Use a new Website session.')
          return firstDraft(input, ctx, null)
        },
        select: async ({ name, id }) => {
          if ((id === undefined) === (name === undefined))
            throw invalid('args', 'Specify either an ID or a name.')
          const cards = await catalogCards(await access('propose'))
          const title = name?.trim().toLowerCase()
          const matches = cards.filter(s => !s.archived).filter((s) =>
            id !== undefined ? s.id === id : s.name.toLowerCase() === title,
          )
          if (matches.length > 1)
            throw invalid('args', 'Multiple websites match. Use find and ask which ID to open.', {
              message: messages.message('ambiguous'),
            })
          const [selected] = matches
          if (!selected) throw denied()
          choose(selected.id)
          return selected
        },
        websiteSessions: async (ctx) => {
          if (caller.kind !== 'person') throw denied()
          await access('browse')
          const callerKey = callerKeyOf(caller)
          const visible = []
          const canSeeDrafts = await access('createSite').catch(() => undefined)
          for (const row of sessions.value.value) {
            const { session, id } = row
            if (!id || (row.project && row.project !== process.env.PI_DOABLE_PROJECT)) continue
            // A checked first draft is a Website for this session, not a
            // Shared revision. Keep it out of shared search and recent().
            const draft = !hasSharedWebsite(row)
            if (draft && (!canSeeDrafts || !row.sessionDraft || !row.checkpoint)) continue
            const child = await things.answerOf({ workspace: session, thing: session, callerKey }, ctx)
            if (!child?.ticks.includes('present') ||
              !child.above?.some((id) => id === process.env.PI_DOABLE_PROJECT)) continue
            const catalog = await things.answerOf({ workspace: session, thing, callerKey }, ctx)
            if (catalog?.depth !== 1 || !catalog.ticks.includes('browse')) continue
            if (!draft) visible.push({ session, id })
            else if (catalog.ticks.includes('createSite')) {
              const first = row.revisions?.[0]?.input
              visible.push({ session, id, draftName: first?.name ?? first?.heading ?? id })
            }
          }
          return visible
        },
        draftVersion: () => self.derive([sessions.value], ([rows]) => {
          const row = rows.find(r => r.session === workspace)
          if (caller.kind !== 'person' || !row) return ''
          return row.widget || row.sessionDraft ? `${row.revisions?.length}:${row.editVersion}:${!!row.pane}:${!!row.checkpoint}:${!!row.scenePending}:${row.renderProblem?.stamp ?? ''}` : ''
        }),
        privateReady: () => self.derive([sessions.value], ([rows]) =>
          rows.some(row => row.session === workspace && !!row.checkpoint && caller.kind === 'person' && draftBelongsToSessionOrPerson(row, caller.person))),
        bound: () => self.derive([sessions.value], ([rows]) =>
          rows.some((row) => row.session === workspace && hasSharedWebsite(row))),
        openEditTarget: async (target, ctx) => {
          const person = actionPerson(ctx)
          const { id, project, label, original, limit } = await editTarget(target, ctx)
          const prompt = target.purpose === 'prompt'
          const destination = prompt ? (await mainChat(ctx)).destination : undefined
          const action = { person, project, session: workspace, catalog: thing, id, target, label, original, limit, destination }
          const receipt = randomBytes(24).toString('base64url')
          editActions.set(receipt, action)
          return { receipt, route: target.route, label,
            recipient: prompt ? 'Pi · this Website session’s main chat' : 'This Session draft',
            ...(prompt ? { context: promptContext(action) } : { original, limit }),
          }
        },
        submitEditPrompt: async ({ receipt, instruction }, ctx) => {
          const action = takeAction(receipt, 'prompt', ctx)
          const request = instruction.trim()
          if (!request || secret.test(request) || /[\p{Bidi_Control}\p{Cs}\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/u.test(request))
            throw invalid('args', 'Enter a plain-text instruction without credentials.')
          const main = await mainChat(ctx)
          if (!isDeepStrictEqual(main.destination, action.destination)) throw forbidden('The main chat changed. Open the target again.')
          const feed = await ctx.get(AgentConversation, { session: main.session, conversation: main.destination.conversation })
          const repo = await access('editDraft')
          return withDraftLock(repo, async () => {
            await currentTarget(action, ctx)
            if (!feed.submit || !main.stillCurrent()) throw forbidden('The main chat changed or is unavailable.')
            ctx.abortSignal?.throwIfAborted()
            await feed.submit({ parts: [`${promptContext(action)}\n\n${request}`], to: 'agent', whenBusy: 'followUp', requestId: receipt }, ctx)
            return null
          })
        },
        sessionInfo: async (ctx) => {
          const repo = await access('browse')
          const row = association()
          const cards = hasSharedWebsite(row) ? await catalogCards(repo) : []
          const card = cards.find(s => s.id === row?.id)
          async function binding() {
            if (caller.kind !== 'person' || !row) return
            const failure = row.renderProblem
            const advice = renderAdvice(row)
            if (!row.widget || !row.pane) return advice && !row.widget ? { edit: advice } : undefined
            for (const thing of [row.widget, row.pane]) {
              const scope = await things.answerOf({ workspace, thing, callerKey: callerKeyOf(caller) }, ctx)
              if (scope?.depth !== 0 || scope.kind !== (thing === row.widget ? WidgetKind.name : EditPane.name) || !scope.ticks.includes('read')) return
            }
            const surface = { widget: row.widget, pane: row.pane, snapshotVersion: row.editVersion }
            const recovery = advice ?? (row.scenePending && row.rendered === row.checkpoint
              ? { problem: sceneProblem, retryEdit: true } : undefined)
            if (recovery) {
              const widget = await ctx.get(WidgetKind.contract, { workspace, thing: row.widget as WidgetId }).catch(() => undefined)
              const newest = widget?.newest?.value.version
              if (newest === undefined) return
              const now = association()
              if (!now || now.id !== row.id || now.project !== row.project || now.checkpoint !== row.checkpoint ||
                  now.pane !== row.pane || now.widget !== row.widget || now.editVersion !== row.editVersion ||
                  now.scenePending !== row.scenePending || now.renderProblem?.stamp !== failure?.stamp) return
              return { edit: { ...surface, ...(newest === row.editVersion ? recovery : replacedEdit('Preview session draft')) } }
            }
            return { edit: { ...surface, ...(row.rendered === row.checkpoint && { version: row.editVersion }) } }
          }
          if (row?.checkpoint) {
            const project = process.env.PI_DOABLE_PROJECT as WorkspaceId
            if (caller.kind === 'agent' && caller.session === workspace && row.sessionDraft) {
              await access('propose')
            } else {
              if (caller.kind !== 'person' || !draftBelongsToSessionOrPerson(row, caller.person))
                return { project, creating: false }
              if (card) {
                // Browse is sufficient for the shared link, never the draft.
                if (!await access('createSite').catch(() => undefined))
                  return { project, creating: false, id: card.id, name: card.name }
              } else await access('createSite')
            }
            const site = (await listWebsites(repo, row.checkpoint)).find(s => s.id === row.id)
            if (!site) throw denied()
            const suggestedPins = site.designSystem === independentDesign
              ? (await designs(repo)).filter(d => d.brand.toLowerCase() === site.brand.toLowerCase()).map(d => d.pin)
              : []
            return { project, creating: false, id: site.id, name: card?.name ?? site.name,
              designSystem: site.designSystem, suggestedPins, ...(row.sessionDraft && await binding()),
              sharedBase: row.sharedBase, sessionDraft: row.sessionDraft, checkpoint: row.checkpoint, assumptions: row.assumptions }
          }
          const selected = selectedWebsiteId()
          const shared = row?.project && card && caller.kind === 'agent' && caller.session === workspace
            ? await sharedComposition(await access('propose'), card.id) : undefined
          return {
            ...(shared && { sharedBase: shared.base }),
            ...(card && await binding()),
            project: process.env.PI_DOABLE_PROJECT as WorkspaceId,
            creating: !!row && !row.id,
            ...(row && !row.id && !eligibleForGeneration(row) && { confirmedOnly: true }),
            ...(caller.kind === 'person' && selected !== row?.id && cards.some((s) => s.id === selected) && { selected }),
            ...(row?.id && { id: row.id, name: card ? card.name : row.id }),
          }
        },
        startSession: async ({ id, model }, ctx) => {
          if (caller.kind !== 'person') throw denied()
          const repo = await access('createSite')
          const site = id ? (await catalogCards(repo)).find((s) => s.id === id) : undefined
          if (id && !site) throw denied()
          // Use the native operation as this person, not a trusted server make.
          const place = await ctx.get(Workspace, { workspace: process.env.PI_DOABLE_PROJECT as WorkspaceId })
          if (!place.makeWorkspace || ctx.principal?.kind !== 'person') throw denied()
          const { workspace: session } = await place.makeWorkspace({
            kind: SessionWorkspace.name,
            name: site?.name ?? 'Website idea',
            input: { nameFromFirstMessage: true, ...(model && { model }) },
          }, ctx)
          await sessions.update((rows) => [...rows, { session, project: process.env.PI_DOABLE_PROJECT as WorkspaceId, ...(id ? { id } : { creating: true }) }], ctx)
          return session
        },
        focus: async () => {
          await access('browse')
          // A bound conversation always resumes its website. Temporary selection
          // still drives agent guidance and unbound catalog navigation.
          const row = association()
          if (row?.id) return hasSharedWebsite(row) ? row.id : ''
          return selectedWebsiteId()
        },
        prepare: async ({ id }, ctx) => {
          if (caller.kind !== 'person') throw denied()
          return gateway.issue({ person: caller.person, workspace, thing, site: id }, ctx)
        },
        thumbnail: async ({ id, revision }) => {
          const repo = await access('launchSite')
          if (revision !== await sharedCardRevision(repo, id)) return {}
          const result = await images(repo, process.env.PI_DOABLE_PROJECT!, id, revision)
          if (repo !== await access('launchSite') || revision !== await sharedCardRevision(repo, id)) return {}
          return result
        },
        discovery: async ({ id }) => {
          const repo = await access('launchSite')
          const revision = await sharedCardRevision(repo, id)
          const changed = (await sharedHistory(repo, revision, id))[0]?.at
          const routes = await Promise.all([
            discoveryRoute(resolve, { repo, id, target: 'staging' }),
            discoveryRoute(resolve, { repo, id, target: 'production' }),
          ])
          const live = routes.filter(route => route.state === 'observed').map(route => route.target)
          return { revision, changed, live, routes }
        },
        recent: async () => {
          const repo = await access('browse')
          const head = await git(repo, ['rev-parse', 'HEAD'])
          if (!recent || recent.repo !== repo || recent.head !== head)
            recent = { repo, head, cards: await bySharedChange(repo, head) }
          const { cards } = recent
          if (repo !== await access('browse')) throw denied()
          return withIdentities(cards).filter(site => !site.archived).slice(0, 5)
        },
        find: async ({ query, includeArchived }) =>
          (await catalogCards(await access('browse')))
            .filter(site => includeArchived || !site.archived).filter(matchesWebsite(query)),
        renameWebsite: updateIdentity,
        archiveWebsite: updateIdentity,
        publishDesign: async ({ source, reviewedRights }) => {
          if (!reviewedRights) throw invalid('args', 'Review file rights before publishing.')
          return designAction('manageDesigns', (repo) => publishDesign(repo, source))
        },
        designSource: async ({ pin }) =>
          designAction('manageDesigns', (repo) => designSource(repo, pin)),
        designs: async () => designs(await access('browse')),
        adoptDesign: async (request) =>
          designAction('createSite', (repo, person) => adoptDesign(repo, request, person)),
        creationGuidance: async ({ pin }) => {
          const row = association()
          if (caller.kind !== 'person' && (caller.kind !== 'agent' || caller.session !== workspace ||
            !eligibleForGeneration(row))) throw denied()
          const repo = await access(caller.kind === 'agent' ? 'propose' : 'createSite')
          try {
            return { pin, untrustedGuidance: (await theme(repo, pin)).guidance }
          } catch {
            throw invalid('args', 'Design unavailable', { message: messages.message('designError') })
          }
        },
        guidance: async () => {
          const repo = await access('propose')
          const cards = await listWebsites(repo)
          const id = selectedWebsiteId()
          const selected = cards.find(website => website.id === id)
          if (!selected) throw denied()
          const pin = selected.designSystem
          if (pin === 'starter@1.0.0' || pin === independentDesign) return { pin, untrustedGuidance: '' }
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

export default serverWith()
