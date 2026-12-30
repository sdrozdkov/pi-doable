import { type RailModel, RailRowView } from '@earendil-works/pi-roam/v1/web/coding'
import { Project } from '@earendil-works/pi-roam/v1/coding'
import { SessionWorkspace } from '@earendil-works/pi-roam/v1/sessions'
import { idOf, isChordError, type WorkspaceId } from '@earendil-works/pi-roam/v1'
import { WidgetKind, WidgetView, type WidgetId } from '@earendil-works/pi-roam/v1/html-widgets'
import { AddIcon, HostedView, useLinks, useThings, useThing, useWorkspace, useWatch } from '@earendil-works/pi-roam/v1/web'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { Static } from '@earendil-works/pi-roam/v1'
import { usePageView, useAction, ErrorLine, type Target, type ThingViewProps } from '@earendil-works/pi-roam/v1/web'
import { EditPane, Catalog, type WebsiteSession, type SessionInfo, type Card } from './contract.ts'
import { ContextualEdit } from './contextual-edit.tsx'
import editStyles from './contextual-edit.module.css'
import { DraftPreview } from './draft-preview.tsx'
import { mayLeave } from './leave-guard.ts'
import styles from './catalog.module.css'

// The rail, composer and catalog mount independently. Invalidate their lookups
// together, never share an answer (each hold rechecks its own permissions).
let revision = 0
const changes = new EventTarget()
export function refreshWebsites() {
  revision++
  changes.dispatchEvent(new Event('refresh'))
}
function subscribe(refresh: () => void) {
  changes.addEventListener('refresh', refresh)
  return () => changes.removeEventListener('refresh', refresh)
}
const useRevision = () => useSyncExternalStore(subscribe, () => revision)

// A return suggestion lives in this browser only. Neither an arbitrary route
// nor a pin can identify a session or grant access to it.
const creations = new Set<WorkspaceId>()
let origin: { visit: string; project: WorkspaceId; session: WorkspaceId } | undefined
let suggestion: { project: WorkspaceId; session: WorkspaceId; pin: string } | undefined

export function useDesignReturn(project: WorkspaceId, visit: string) {
  const links = useLinks()
  const from = origin
  if (!from || from.visit !== visit || from.project !== project) return
  return (pin: string) => {
    if (!mayLeave()) return
    suggestion = { project, session: from.session, pin }
    links.open({ kind: 'workspace', workspace: from.session })
  }
}

export function useGuardedLink() {
  const links = useLinks()
  return (target: Target, page?: string) => {
    // A new visit even to the current grid must reset its filters and detail.
    if (mayLeave()) links.open(target, page ? { kind: 'piece', piece: [page, crypto.randomUUID()] } : undefined)
  }
}

export function SessionDisclosure() {
  return <span>Current and future session readers and agents may see prompts, attachments, tool inputs,
    generated content and retained Widget versions. Session writers may replace Edit; access to history can outlast membership changes. Don’t include secrets or private material.</span>
}

type CatalogSession = Omit<ThingViewProps<typeof Catalog>, 'route'>
type SessionData = CatalogSession & { info: Static<typeof SessionInfo>; lookup: 'ready' | 'checking' | 'retry'; retryLookup: () => void }
type SessionSlot = {
  fallback?: React.ReactNode
  keepEditInput?: boolean
  children: (session: SessionData) => React.ReactNode
}

function SessionLookup({ workspace, fallback, keepEditInput, children }: SessionSlot & { workspace: WorkspaceId }) {
  const list = useThings(workspace, { kind: Catalog })
  const row = list.kind === 'ready' ? list.rows.at(-1) : undefined
  const thing = row && idOf(Catalog, row)
  const hold = useThing(Catalog, workspace, thing, [])
  if (list.kind === 'ready' && !row) return null
  return hold.kind === 'ready' && thing ? (
    <SessionDetails key={workspace} held={hold.held} workspace={workspace} thing={thing} fallback={fallback} keepEditInput={keepEditInput}>
      {children}
    </SessionDetails>
  ) : fallback
}

function SessionDetails({ held, workspace, thing, fallback, keepEditInput, children }: CatalogSession & SessionSlot) {
  const action = useAction(held)
  const draftVersion = useWatch(held.can.browse?.draftVersion)
  const ready = useWatch(held.can.browse?.privateReady)
  const bound = useWatch(held.can.browse?.bound)
  const version = useRevision()
  const [attempt, setAttempt] = useState(0)
  const stamp = JSON.stringify([draftVersion,ready,bound,version,attempt])
  const [resolved, setResolved] = useState<{stamp:string;info:Static<typeof SessionInfo>}>()
  const [failed, setFailed] = useState<string>()
  const browse = held.can.browse
  useEffect(() => {
    if (!browse) { setResolved(undefined); return }
    let current = true
    void action.overlap(async ctx => {
      try { return {info:await browse.sessionInfo(ctx)} }
      catch (error) {
        // Keep only the local editor through an inconclusive read. A refusal,
        // real scope loss or disappearance must drop its old binding entirely.
        if (keepEditInput && (!isChordError(error) || isChordError(error,'unavailable') ||
            isChordError(error,'not_ready') || isChordError(error,'aborted'))) return {retry:true}
        throw error
      }
    }).then(result => {
      if (!current) return
      if (result.kind === 'done' && result.value.info) {
        setResolved({stamp,info:result.value.info}); setFailed(undefined)
      } else if (result.kind === 'done' && result.value.retry) setFailed(stamp)
      else { setResolved(undefined); setFailed(undefined) }
    })
    return () => { current = false }
  }, [!!browse,stamp,keepEditInput,action.overlap])
  const lookup = resolved?.stamp === stamp ? 'ready' : failed === stamp ? 'retry' : 'checking'
  return resolved && browse ? children({held,workspace,thing,info:resolved.info,lookup,retryLookup:()=>setAttempt(n=>n+1)}) : fallback
}

export function SessionHint({ workspace }: { workspace: WorkspaceId }) {
  return <SessionLookup workspace={workspace} fallback={<SessionDisclosure />}>
    {session => <ComposerHint {...session} />}
  </SessionLookup>
}

function ComposerHint({ workspace, info }: SessionData) {
  useEffect(() => {
    if (!info.creating || info.confirmedOnly) return
    creations.add(workspace)
    return () => { creations.delete(workspace) }
  }, [workspace, info.creating, info.confirmedOnly])
  return info.creating || info.id ? <div className={styles.disclosure}>
    {info.creating && <span>{info.confirmedOnly
      ? 'To create a website, choose + beside Websites. Your work stays in this older session.'
      : <>Describe your website, attach references, or choose a design system.{' '}
          {suggestion?.session === workspace && suggestion.project === info.project &&
            <strong>Ask Pi to use {suggestion.pin} in your message. Not selected yet. </strong>}
          <strong>This draft is visible in this session, not in the shared catalog.</strong>{' '}
          </>}
    </span>}{' '}
    <SessionDisclosure />
  </div> : null
}

function useSessionNavigation({ workspace, held, thing, info }: SessionData) {
  const open = useGuardedLink()
  const project = useWorkspace(info.checkpoint ? info.project : undefined, [])
  const website = (
    <button onClick={() => open({ kind: 'thing', workspace, thing })}>
      {info.id ? `Website: ${info.name} · ${info.id}` : 'Websites'}
    </button>
  )
  const draft = info.id && info.checkpoint && held.can.createSite && held.can.editDraft &&
    project.kind === 'ready' && project.held.can.request
  return { open, website, draft }
}

function SessionSidebar(session: SessionData) {
  const { workspace, held, info } = session
  const { open, website, draft } = useSessionNavigation(session)
  return <>
    {info.id && (!info.checkpoint || info.sharedBase) && website}
    {draft && <details key={workspace + info.id}>
      <summary>{info.name ?? info.id}</summary>
      <div className={styles.draftOptions}>
        {info.edit?.pane && <button onClick={() => open({kind:'thing',workspace,thing:info.edit!.pane!})}>Open website</button>}
        {session.lookup === 'ready' && !info.edit?.pane && info.edit?.problem && <div role="status">
          <ErrorLine text={info.edit.problem} />
          {info.edit.retryEdit && <small>Ask Pi to Retry Edit for this saved Checkpoint.</small>}
        </div>}
        {!info.edit?.pane && <DraftPreview held={held} id={info.id!} sessionDraft={info.sessionDraft} />}
        <FirstDraft held={held} id={info.id!} info={info} />
      </div>
    </details>}
  </>
}

type Pane = ThingViewProps<typeof EditPane, readonly [], string>
// Browser-local viewport preferences survive a reopen, not a site edit or
// another reader's picks. Keep only bounded coordinates, never draft input.
const editLocations = new Map<string, {route:string;width:string;top:number}>()
function locationFor(id: string) {
  const location = editLocations.get(id) ?? {route:'/',width:'Fit',top:0}
  editLocations.delete(id)
  editLocations.set(id,location)
  if (editLocations.size>32) editLocations.delete(editLocations.keys().next().value!)
  return location
}
export function SessionEdit(pane: Pane) {
  return <SessionLookup workspace={pane.workspace} fallback={<SessionDisclosure />} keepEditInput>
    {session => <EditSurface session={session} pane={pane} />}
  </SessionLookup>
}

function EditSurface({ session, pane }: { session: SessionData; pane: Pane }) {
  const { workspace, held, info, lookup, retryLookup } = session
  const { route } = pane
  const paneRoot = useRef<HTMLElement>(null)
  const edit = info.edit
  const widget = edit?.pane === pane.thing ? edit.widget as WidgetId | undefined : undefined
  const latest = useThing(WidgetKind, workspace, widget, ['newest'])
  const location = useMemo(() => locationFor(pane.thing),[pane.thing])
  const projected = !!(info.sessionDraft && info.checkpoint && held.can.editDraft)
  const history = route.inner.length > 0
  const prefix = route.inner[0] === 'history'
  if (!pane.held.can.read || !widget || (latest.kind === 'ready' && !latest.held.can.read) ||
      (latest.kind !== 'ready' && latest.kind !== 'loading')) return <>Edit unavailable. Check the sidebar for Preview.</>
  const identity = lookup === 'ready' && projected && latest.kind === 'ready' && edit?.version === latest.held.data.newest.version && info.checkpoint ?
    {pane:pane.thing, widget, version:edit.version, checkpoint:info.checkpoint} : undefined
  const acknowledged = edit?.snapshotVersion ?? edit?.version
  const knownVersion = latest.kind === 'ready' && latest.held.data.newest.version === acknowledged ? acknowledged : undefined
  const native = (historyRoute: boolean) => <HostedView target={{kind:'thing', workspace, thing:widget}} view={WidgetView}
    piece={prefix ? route.inner.slice(1) : route.inner} onPiece={(piece, how) => {
      const next = historyRoute || projected ? ['history',...piece] : piece
      if (how === 'push') route.go('',next)
      else route.replace('',next)
    }} />
  return <section aria-label="Website Edit" tabIndex={-1} ref={paneRoot} className={styles.editPane}>
    {history || !held.can.editDraft ? <>
      <div className={editStyles.tools}>
        <small>{projected ? 'History · read-only' : 'Read-only snapshot'}</small>
        {projected && <button type="button" className={editStyles.history} onClick={() => route.go('',[])}>Current Edit</button>}
      </div>
      {native(history)}
    </> : <ContextualEdit website={info.id} key={widget} held={held} identity={identity} location={location} projected={projected}
      live={projected && info.id ? <DraftPreview key={info.checkpoint} held={held} id={info.id} sessionDraft compact /> : null}
      lookup={lookup} retryLookup={retryLookup}
      checking={projected && !!edit?.version && latest.kind === 'loading'} checkpoint={info.checkpoint} snapshotVersion={knownVersion}
      problem={lookup === 'ready' && knownVersion && projected ? edit?.problem : undefined} retryEdit={edit?.retryEdit}
      history={() => route.go('',['history'])} refreshed={refreshWebsites} fallback={native(false)}
      focusFallback={() => paneRoot.current?.focus({preventScroll:true})} />}
  </section>
}

type CatalogHold = ThingViewProps<typeof Catalog>['held']

function FirstDraft({ held, id, info }: { held: CatalogHold; id: string; info: Static<typeof SessionInfo> }) {
  const action = useAction(held)
  async function share() {
    if (!info.checkpoint || !window.confirm(
      `Share ${info.name} · ${id} (checkpoint ${info.checkpoint.slice(0, 10)}) with the project? This will not deploy it.`,
    )) return
    const result = await action.run(ctx => held.can.createSite!.shareFirst({ id, checkpoint: info.checkpoint! }, ctx))
    if (result.kind === 'done') refreshWebsites()
  }
  return <div>
    <details><summary>Draft details</summary>
    <strong>{info.name} · {id}</strong> · {info.designSystem}.{' '}
    {!!info.suggestedPins?.length && <span>Suggested for this brand (not applied): {info.suggestedPins.join(', ')}. </span>}
    {info.sessionDraft && <span>Checkpoint {info.checkpoint?.slice(0, 10)}</span>}{' '}
    {info.assumptions} Verify claims and placeholders.</details>
    {!info.sharedBase && <button disabled={action.pending} onClick={share}>Share first draft</button>}
    <ErrorLine text={action.error} />
  </div>
}

export function useWebsiteSessions(held: CatalogHold, project?: WorkspaceId, watch = false) {
  const place = useWorkspace(project, ['children'])
  const rows = place.kind === 'ready' ? place.held.data.children.rows : undefined
  const action = useAction(held)
  const version = useRevision()
  const [expanded, setExpanded] = useState(0)
  const onToggle = ({ currentTarget }: { currentTarget: HTMLDetailsElement }) => {
    if (currentTarget.open) setExpanded(n => n + 1)
  }
  useEffect(() => {
    if (!watch) return
    const timer = window.setInterval(() => setExpanded(n => n + 1), 4000)
    return () => clearInterval(timer)
  }, [watch])
  const [bindings, setBindings] = useState<Static<typeof WebsiteSession>[]>([])
  useEffect(() => {
    if (!rows || !held.can.browse) return
    let current = true
    void action.overlap((ctx) => held.can.browse!.websiteSessions(ctx)).then((result) => {
      if (current) setBindings(result.kind === 'done' ? result.value : [])
    })
    return () => { current = false }
  }, [rows, !!held.can.browse, version, expanded])
  const sites = new Map(bindings.map(row => [row.session, row]))
  const sessions = (rows ?? []).flatMap(({ workspace, name, presence }) => {
    const site = sites.get(workspace)
    return site && presence.kind === 'present' ? [{ ...site, workspace, name, presence, touched: presence.touchedAt }] : []
  }).sort((a, b) => b.touched - a.touched)
  const make = useAction(held)
  const links = useLinks()
  const makes = useWatch(place.kind === 'ready' ? place.held.can.present?.makes : undefined)
  const create = held.can.createSite
  async function start(id: string) {
    if (!create || make.pending || !mayLeave()) return
    const result = await make.run((ctx) => create.startSession({ id }, ctx))
    if (result.kind === 'done') links.open({ kind: 'workspace', workspace: result.value })
  }
  async function resume(id: string, workspace: WorkspaceId) {
    if (!held.can.browse || !mayLeave()) return
    // Native links check workspace access, but a still-visible conversation
    // may no longer inherit this Catalog. Check the association on activation.
    const result = await action.overlap(ctx => held.can.browse!.websiteSessions(ctx))
    const visible = result.kind === 'done' ? result.value : []
    setBindings(visible)
    if (visible.some(row => row.id === id && row.session === workspace))
      links.open({ kind: 'workspace', workspace })
  }
  const canStart = create && makes?.includes(SessionWorkspace.name)
  const error = make.error ? 'Could not start a session. Check your project access and try again.' : action.error
  const drafts = sessions.filter(row => row.draftName !== undefined)
  return { onToggle, sessions, drafts, canStart, start, resume, pending: make.pending, error }
}

type PresentSession = Pick<ReturnType<typeof useWebsiteSessions>['sessions'][number], 'workspace' | 'name' | 'presence'>
function sessionRow(project: WorkspaceId, { workspace, name, presence }: PresentSession) {
  return {
    kind: 'workspace' as const, workspace, name, workspaceKind: SessionWorkspace.name,
    path: [project, workspace], presence, access: presence.access,
  }
}

export function SessionButtons({ navigation, id, rail }: {
  rail?: { model: RailModel; project: WorkspaceId }
  navigation: ReturnType<typeof useWebsiteSessions>
  id: string
}) {
  const { canStart, start, resume, pending, sessions } = navigation
  return <>
    {sessions.filter((row) => row.id === id).map(({ workspace, name, presence }) => rail ? (
      <div key={workspace} onClickCapture={(event) => {
        if (event.target instanceof Element && event.target.closest('a')) {
          event.preventDefault()
          event.stopPropagation()
          void resume(id, workspace)
        }
      }}>
        <RailRowView model={rail.model} row={sessionRow(rail.project, { workspace, name, presence })} />
      </div>
    ) : (
      <button key={workspace} onClick={() => resume(id, workspace)}>
        {name}
      </button>
    ))}
    {canStart && <button disabled={pending} onClick={() => start(id)}>New session</button>}
  </>
}

// Archive runs from the native menu, not through the row link. Guard the
// active session's immediate removal action before Pi leaves that session.
// Keep the host model untouched, including its own Delete confirmation.
function guardedRail(model: RailModel, active?: WorkspaceId): RailModel {
  if (!active) return model
  return {
    ...model,
    menus: {
      ...model.menus,
      menu(row, levels) {
        const menu = model.menus.menu(row, levels)
        if (row.workspace !== active || menu.kind !== 'ready') return menu
        return {
          ...menu,
          end: menu.end.map((item) => item.kind === 'run' ? {
            ...item,
            run: async (ctx) => mayLeave() ? item.run(ctx) : undefined,
          } : item),
        }
      },
    },
  }
}

export function WebsiteRail({ model }: { model: RailModel }) {
  const page = usePageView()
  const path = page.kind === 'app' ? page.path : []
  const project = [...path].reverse().find((row) => row.kind === Project.name && row.present)
  const active = path.find((row) => row.kind === SessionWorkspace.name)?.workspace
  const guarded = useMemo(() => guardedRail(model, active), [model, active])
  return project ? <ProjectWebsites active={active} model={guarded} key={project.workspace} {...project} /> : null
}

type ProjectProps = { model: RailModel; workspace: WorkspaceId; name: string; active?: WorkspaceId }
function ProjectWebsites(props: ProjectProps) {
  const listed = useThings(props.workspace, { kind: Catalog, from: 'here' })
  const row = listed.kind === 'ready' && listed.rows.at(-1)
  const thing = row ? idOf(Catalog, row) : undefined
  const hold = useThing(Catalog, props.workspace, thing, [])
  return thing && hold.kind === 'ready' && hold.held.can.browse ? (
    <ProjectLinks {...props} key={thing} thing={thing} held={hold.held} />
  ) : null
}

type CatalogLocation = Pick<ThingViewProps<typeof Catalog>, 'workspace' | 'thing'> & { model: RailModel }
function ProjectLinks({ model, workspace, name, active, thing, held }: ProjectProps & CatalogLocation & { held: CatalogHold }) {
  const [open, setOpen] = useState(false)
  const [showSessions, setShowSessions] = useState(false)
  const links = useLinks()
  const place = useWorkspace(workspace, ['children'])
  const makes = useWatch(place.kind === 'ready' ? place.held.can.present?.makes : undefined)
  const canStart = held.can.createSite && makes?.includes(SessionWorkspace.name)
  const visit = useGuardedLink()
  const sessions = showSessions && place.kind === 'ready' ? place.held.data.children.rows.flatMap(row =>
    row.kind === SessionWorkspace.name && row.presence.kind === 'present'
      ? [{ ...row, presence: row.presence }] : []).sort((a,b) => b.presence.touchedAt - a.presence.touchedAt) : []
  function designs() {
    if (!mayLeave()) return
    const visit = crypto.randomUUID()
    origin = active && creations.has(active) ? { visit, project: workspace, session: active } : undefined
    links.open({ kind: 'thing', workspace, thing }, { kind:'piece', piece:['designs',visit] })
  }
  return (
    <nav aria-label={`Websites in ${name}`} className={styles.rail}>
      <details onToggle={event => setShowSessions(event.currentTarget.open)}>
        <summary>Sessions</summary>
        <div onClickCapture={event => {
          if (event.target instanceof Element && event.target.closest('a') && !mayLeave()) {
            event.preventDefault()
            event.stopPropagation()
          }
        }}>
          {sessions.map(row => <RailRowView model={model} key={row.workspace} row={sessionRow(workspace, row)} />)}
        </div>
      </details>
      <div className={styles.websitesGroup}>
        <details onToggle={event => setOpen(event.currentTarget.open)}>
          <summary>Websites</summary>
          {open && <RailSites model={model} workspace={workspace} thing={thing} held={held} />}
        </details>
        {canStart && <button className={styles.newWebsite} type="button" aria-label="New website" title="New website"
          onClick={() => visit({ kind: 'thing', workspace, thing }, 'new')}><AddIcon /></button>}
      </div>
      <button onClick={designs}>Design System</button>
      {active && <SessionLookup workspace={active}>
        {session => <SessionSidebar {...session} />}
      </SessionLookup>}
    </nav>
  )
}

function RailSites({ model, workspace, thing, held }: CatalogLocation & { held: CatalogHold }) {
  const version = useRevision()
  const [cards, setCards] = useState<Static<typeof Card>[]>([])
  const open = useGuardedLink()
  const action = useAction(held)
  const navigation = useWebsiteSessions(held, workspace, true)
  useEffect(() => {
    let current = true
    // Git can advance outside this client. Only poll while expanded; the
    // server caches the immutable ranking and rechecks current visibility.
    let timer: number
    async function read() {
      const result = await action.overlap(ctx => held.can.browse!.recent(ctx))
      if (!current) return
      setCards(result.kind === 'done' ? result.value : [])
      timer = window.setTimeout(read, 4000)
    }
    void read()
    return () => { current = false; clearTimeout(timer) }
  }, [version])
  return <>
    {navigation.drafts.map(row => <button key={row.workspace} onClick={() => navigation.resume(row.id, row.workspace)}>
      {row.draftName} · Draft
    </button>)}
    {cards.map((site) => (
      <details key={site.id} onToggle={navigation.onToggle}>
        <summary>{site.name} · {site.id}</summary>
        <button onClick={() => open({ kind: 'thing', workspace, thing }, `site-${site.id}`)}>Website</button>
        <div>Sessions</div>
        <SessionButtons rail={{ model, project: workspace }} navigation={navigation} id={site.id} />
      </details>
    ))}
    <ErrorLine text={action.error || navigation.error} />
    <button onClick={() => open({ kind: 'thing', workspace, thing }, 'grid')}>Show more</button>
  </>
}
