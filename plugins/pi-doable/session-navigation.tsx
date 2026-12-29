import { type RailModel, RailRowView } from '@earendil-works/pi-roam/v1/web/coding'
import { Project } from '@earendil-works/pi-roam/v1/coding'
import { SessionWorkspace } from '@earendil-works/pi-roam/v1/sessions'
import { idOf, type WorkspaceId } from '@earendil-works/pi-roam/v1'
import { WidgetKind, WidgetView, type WidgetId } from '@earendil-works/pi-roam/v1/html-widgets'
import { HostedView, useLinks, useThings, useThing, useWorkspace, useWatch } from '@earendil-works/pi-roam/v1/web'
import { useEffect, useLayoutEffect, useRef, useMemo, useState, useSyncExternalStore } from 'react'
import type { Static } from '@earendil-works/pi-roam/v1'
import { usePageView, useAction, ErrorLine, type Target, type ThingViewProps } from '@earendil-works/pi-roam/v1/web'
import { EditPane, Catalog, type WebsiteSession, type SessionInfo, type Selection, type Card } from './contract.ts'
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

function useGuardedLink() {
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
type SessionData = CatalogSession & { info: Static<typeof SessionInfo> }
type SessionSlot = {
  fallback?: React.ReactNode
  children: (session: SessionData) => React.ReactNode
}

function SessionLookup({ workspace, fallback, children }: SessionSlot & { workspace: WorkspaceId }) {
  const list = useThings(workspace, { kind: Catalog })
  const row = list.kind === 'ready' ? list.rows.at(-1) : undefined
  const thing = row && idOf(Catalog, row)
  const hold = useThing(Catalog, workspace, thing, [])
  if (list.kind === 'ready' && !row) return null
  return hold.kind === 'ready' && thing ? (
    <SessionDetails key={workspace} held={hold.held} workspace={workspace} thing={thing} fallback={fallback}>
      {children}
    </SessionDetails>
  ) : fallback
}

function SessionDetails({ held, workspace, thing, fallback, children }: CatalogSession & SessionSlot) {
  const action = useAction(held)
  const checkpoint = useWatch(held.can.browse?.draftVersion)
  const ready = useWatch(held.can.browse?.privateReady)
  const bound = useWatch(held.can.browse?.bound)
  const version = useRevision()
  const [info, setInfo] = useState<Static<typeof SessionInfo>>()
  useEffect(() => {
    if (!held.can.browse) return
    let current = true
    void action.overlap((ctx) => held.can.browse!.sessionInfo(ctx)).then((result) => {
      if (current) setInfo(result.kind === 'done' ? result.value : undefined)
    })
    return () => { current = false }
  }, [!!held.can.browse, bound, ready, version, checkpoint])
  return info && held.can.browse ? children({ held, workspace, thing, info }) : fallback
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
      ? 'To create a website, choose Websites → Show more → New. Your work stays in this older session.'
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
      <summary>{info.sessionDraft ? 'Session' : 'Personal'} draft · Preview{!info.sharedBase && ' & share'}</summary>
      <div className={styles.draftOptions}>
        {info.edit?.pane && <button onClick={() => open({kind:'thing',workspace,thing:info.edit!.pane!})}>Show Edit</button>}
        <DraftPreview held={held} id={info.id!} sessionDraft={info.sessionDraft} />
        <FirstDraft held={held} id={info.id!} info={info} />
      </div>
    </details>}
  </>
}

type Pane = ThingViewProps<typeof EditPane, readonly [], string>
export function SessionEdit(pane: Pane) {
  return <SessionLookup workspace={pane.workspace} fallback={<SessionDisclosure />}>
    {session => <EditSurface session={session} pane={pane} />}
  </SessionLookup>
}

function EditSurface({ session, pane }: { session: SessionData; pane: Pane }) {
  const { workspace, held, info } = session
  const { website, draft } = useSessionNavigation(session)
  const { route } = pane
  if (!pane.held.can.read || !info.edit?.widget || info.edit.pane !== pane.thing) return <>Edit unavailable. Check the sidebar for Preview.</>
  return <section aria-label="Website Edit" className={styles.editPane}>
    <div className={styles.editTools}>
      {draft && info.sessionDraft ? <>
        {route.inner.length ? <small>History · read-only</small> : <SelectionReview held={held} workspace={workspace} checkpoint={info.checkpoint!}
          widget={info.edit.widget as WidgetId} version={info.edit.version} />}
        <DraftPreview held={held} id={info.id!} sessionDraft />
        <details><summary title="Draft details and sharing" aria-label="Draft details and sharing">•••</summary>
          <FirstDraft held={held} id={info.id!} info={info} />
        </details>
      </> : info.checkpoint ? <small>Draft controls unavailable.</small> : <><small>Shared Edit is read-only.</small>{website}</>}
    </div>
    <HostedView target={{kind:'thing', workspace, thing:info.edit.widget}} view={WidgetView}
      piece={route.inner} onPiece={(piece, how) => how === 'push' ? route.go('',piece) : route.replace('',piece)} />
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
    <strong>{info.sessionDraft ? 'Session draft by Pi' : 'Personal draft'}: {info.name} · {id}</strong> · {info.designSystem}.{' '}
    {!!info.suggestedPins?.length && <span>Suggested for this brand (not applied): {info.suggestedPins.join(', ')}. </span>}
    {info.sessionDraft && <span>Checkpoint {info.checkpoint?.slice(0, 10)}</span>}{' '}
    {info.assumptions} Verify claims and placeholders.{' '}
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
  const sites = new Map(bindings.map(({ session, id }) => [session, id]))
  const sessions = (rows ?? []).flatMap(({ workspace, name, presence }) => {
    const id = sites.get(workspace)
    return id && presence.kind === 'present' ? [{ id, workspace, name, presence, touched: presence.touchedAt }] : []
  }).sort((a, b) => b.touched - a.touched)
  const make = useAction(held)
  const links = useLinks()
  const makes = useWatch(place.kind === 'ready' ? place.held.can.present?.makes : undefined)
  const create = held.can.createSite
  async function start(id?: string) {
    if (!create || make.pending || !mayLeave()) return
    const result = await make.run((ctx) => create.startSession(id ? { id } : {}, ctx))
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
  return { onToggle, sessions, canStart, start, resume, pending: make.pending, error }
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
  const place = useWorkspace(showSessions ? workspace : undefined, ['children'])
  const sessions = place.kind === 'ready' ? place.held.data.children.rows.flatMap(row =>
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
      <details onToggle={event => setOpen(event.currentTarget.open)}>
        <summary>Websites</summary>
        {open && <RailSites model={model} workspace={workspace} thing={thing} held={held} />}
      </details>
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

function SelectionReview({ held, checkpoint, workspace, widget, version }: {
  held: CatalogHold; checkpoint: string; workspace: WorkspaceId; widget: WidgetId; version?: number
}) {
  // A passive guard only: never open, focus or fetch a review on a state change.
  const hold = useThing(WidgetKind, workspace, widget, ['newest', 'widgetState'])
  const data = hold.kind === 'ready' ? hold.held.data : undefined
  const current = !!data && data.newest.version === version
  const pick = data?.widgetState.value[`pick:${checkpoint}`]
  const action = useAction(held)
  const [review, setReview] = useState<Static<typeof Selection>>()
  const [proposal, setProposal] = useState<string>()
  const [notice, setNotice] = useState('')
  const edit = held.can.editDraft
  const trigger = useRef<HTMLButtonElement>(null)
  const disclosure = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const [expired, expire] = useState(false)
  const changed = !!review && (!current || checkpoint !== review.checkpoint ||
    !pick || typeof pick !== 'object' || Array.isArray(pick) || pick.checkpoint !== checkpoint ||
    pick.key !== review.key || pick.route !== review.route)
  const open = review && !expired && !changed
  useLayoutEffect(() => {
    if (changed) expire(true)
  }, [changed])
  const editing = proposal !== undefined
  const restore = useRef(false)
  useLayoutEffect(() => {
    if (open) {
      restore.current = true
      if (editing) field.current?.select()
      else disclosure.current?.focus()
    } else if (!review && restore.current && !action.pending) {
      restore.current = false
      trigger.current?.focus()
    }
  }, [open, editing, action.pending, review])
  function dismiss() {
    expire(false)
    setReview(undefined)
    setProposal(undefined)
  }
  async function inspect() {
    if (!current) return
    setNotice('')
    dismiss()
    const result = await action.run(ctx => edit!.reviewSelection(ctx))
    if (result.kind === 'done') setReview(result.value)
  }
  async function correct() {
    const result = await action.run(ctx => edit!.beginCorrection(review!, ctx))
    if (result.kind !== 'done') return dismiss()
    setReview(result.value)
    setProposal(result.value.original)
  }
  async function save() {
    const result = await action.run(ctx => edit!.saveCorrection({ selection: review!, proposal: proposal! }, ctx))
    dismiss()
    if (result.kind === 'done') {
      setNotice([result.value.edit?.problem, result.value.previewProblem && 'Checkpoint saved. Reopen Preview to refresh.'].filter(Boolean).join(' '))
      refreshWebsites()
    }
  }
  async function send() {
    await action.run(ctx => edit!.sendSelection(review!, ctx))
    dismiss()
  }
  if (!edit) return null
  return <>
    {notice && <span role="status">{notice}</span>}
    {review ? <div style={{ overflowWrap: 'anywhere' }} onKeyDown={event => {
      if (event.key !== 'Escape' || action.pending || event.nativeEvent.isComposing) return
      event.stopPropagation()
      event.preventDefault()
      dismiss()
    }}>
      {/* Keep the focused node and Escape handler mounted on untrusted pick changes. */}
      {!open && <span role="status">{action.pending ? 'Checking…' : 'Selection changed. Review again.'} </span>}
      {editing ? <>
        <div><strong>Session draft only</strong> · {review.route} · {review.label}</div>
        Replace <bdi>{review.original}</bdi> (no chat message)
        <label style={{display:'block'}}>Correction
          <textarea ref={field} rows={2} style={{display:'block',width:'100%',boxSizing:'border-box',font:'inherit'}}
            value={proposal} readOnly={!open} maxLength={review.limit} disabled={action.pending}
            onChange={event => setProposal(event.target.value)} />
        </label>
        <button disabled={action.pending || !proposal.trim() || proposal === review.original} aria-disabled={!open || undefined} onClick={open ? save : undefined}>
          {action.pending ? 'Saving…' : 'Save correction'}
        </button>{' '}
      </> : <>
        <strong>Verified context</strong> · Shared pick, visible to this session if sent to Pi:
        <div className={styles.message} ref={disclosure} tabIndex={-1}>{review.message}</div>
        <button disabled={action.pending} aria-disabled={!open || undefined} onClick={open ? send : undefined}>Send selection to Pi</button>{' '}
        {review.limit > 0 && <button disabled={action.pending} aria-disabled={!open || undefined} onClick={open ? correct : undefined}>Correct text</button>}{' '}
      </>}
      <button disabled={action.pending} onClick={dismiss}>Cancel</button>
    </div> : <>
      <button ref={trigger} aria-disabled={!current} disabled={action.pending} onClick={inspect}>Review selection</button>
      {!current && <small>Snapshot not current · Open Preview to see the current draft.</small>}
    </>}{' '}
    <ErrorLine text={action.error} />
  </>
}
