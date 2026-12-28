import { type RailModel, RailRowView } from '@earendil-works/pi-roam/v1/web/coding'
import { Project } from '@earendil-works/pi-roam/v1/coding'
import { SessionWorkspace } from '@earendil-works/pi-roam/v1/sessions'
import { idOf, type WorkspaceId } from '@earendil-works/pi-roam/v1'
import { useLinks, useThings, useThing, useWorkspace, useWatch } from '@earendil-works/pi-roam/v1/web'
import { useEffect, useLayoutEffect, useRef, useMemo, useState, useSyncExternalStore } from 'react'
import type { Static } from '@earendil-works/pi-roam/v1'
import { usePageView, useAction, ErrorLine, type Target, type ThingViewProps } from '@earendil-works/pi-roam/v1/web'
import { Catalog, type WebsiteSession, type SessionInfo, type Selection, type Card } from './contract.ts'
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

function useGuardedLink() {
  const links = useLinks()
  return (target: Target) => {
    if (mayLeave()) links.open(target)
  }
}

export function SessionDisclosure() {
  return <span>Current and future session readers and agents may see prompts, attachments, tool inputs,
    generated content and retained Widget versions. Session writers may replace Edit; access to history can outlast membership changes. Don’t include secrets or private material.</span>
}

export function SessionHint({ workspace }: { workspace: WorkspaceId }) {
  const list = useThings(workspace, { kind: Catalog })
  const row = list.kind === 'ready' ? list.rows.at(-1) : undefined
  const thing = row && idOf(Catalog, row)
  const hold = useThing(Catalog, workspace, thing, [])
  return hold.kind === 'ready' && thing ? (
    <Hint key={workspace} held={hold.held} workspace={workspace} thing={thing} />
  ) : list.kind === 'ready' && !row ? null : <SessionDisclosure />
}

function Hint({ held, workspace, thing }: Omit<ThingViewProps<typeof Catalog>, 'route'>) {
  const open = useGuardedLink()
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
  const project = useWorkspace(info?.checkpoint ? info.project : undefined, [])
  if (!info || !held.can.browse) return <SessionDisclosure />
  const website = (
    <button onClick={() => open({ kind: 'thing', workspace, thing })}>
      {info.id ? `Website: ${info.name} · ${info.id}` : 'Websites'}
    </button>
  )
  if (info.checkpoint) return <div>
    <SessionDisclosure />
    {info.sharedBase && website}
    {info.id && held.can.createSite && held.can.editDraft &&
      project.kind === 'ready' && project.held.can.request ? (
        <FirstDraft held={held} id={info.id} key={workspace + info.id} info={info} />
      ) : null}
  </div>
  return info.creating || info.id ? <div>
    {info.id && <><SessionDisclosure /> Shared Edit is read-only. Review selections and correct text only in a current Session draft. </>}
    {info.creating && <span>{info.confirmedOnly
      ? 'This older session supports confirmed creation only. Choose Create from brief in Websites.'
      : <>Describe your website, attach references, or choose a design system.{' '}
          <strong>This draft is visible in this session, not in the shared catalog.</strong>{' '}
          <SessionDisclosure /></>}
    </span>}{' '}
    {website}
  </div> : null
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
    {info.sessionDraft && <SelectionReview held={held} checkpoint={info.checkpoint} />}
    <DraftPreview held={held} id={id} sessionDraft={info.sessionDraft} />{' '}
    {!info.sharedBase && <button disabled={action.pending} onClick={share}>Share first draft</button>}
    <ErrorLine text={action.error} />
  </div>
}

export function useWebsiteSessions(held: CatalogHold, project?: WorkspaceId) {
  const place = useWorkspace(project, ['children'])
  const rows = place.kind === 'ready' ? place.held.data.children.rows : undefined
  const action = useAction(held)
  const version = useRevision()
  const [expanded, setExpanded] = useState(0)
  const onToggle = ({ currentTarget }: { currentTarget: HTMLDetailsElement }) => {
    if (currentTarget.open) setExpanded(n => n + 1)
  }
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
    if (!create || !mayLeave()) return
    const result = await make.run((ctx) => create.startSession(id ? { id } : {}, ctx))
    if (result.kind === 'done') links.open({ kind: 'workspace', workspace: result.value })
  }
  const canStart = create && makes?.includes(SessionWorkspace.name)
  return { onToggle, sessions, canStart, start, pending: make.pending, error: make.error || action.error }
}

export function SessionButtons({ navigation, id, rail }: {
  rail?: { model: RailModel; project: WorkspaceId }
  navigation: ReturnType<typeof useWebsiteSessions>
  id: string
}) {
  const open = useGuardedLink()
  const { canStart, start, pending, sessions } = navigation
  return <>
    {canStart && <button disabled={pending} onClick={() => start(id)}>New session</button>}
    {sessions.filter((row) => row.id === id).map(({ workspace, name, presence }) => rail ? (
      <div key={workspace} onClickCapture={(event) => {
        // Keep the native menu and link behavior, but allow Cancel before navigation.
        if (event.target instanceof Element && event.target.closest('a') && !mayLeave()) {
          event.preventDefault()
          event.stopPropagation()
        }
      }}>
        <RailRowView model={rail.model} row={{
          kind: 'workspace', workspace, name, workspaceKind: SessionWorkspace.name,
          path: [rail.project, workspace], presence, access: presence.access,
        }} />
      </div>
    ) : (
      <button key={workspace} onClick={() => open({ kind: 'workspace', workspace })}>
        {name}
      </button>
    ))}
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
  return project ? <ProjectWebsites model={guarded} key={project.workspace} {...project} /> : null
}

function ProjectWebsites({ model, workspace, name }: { model: RailModel; workspace: WorkspaceId; name: string }) {
  const listed = useThings(workspace, { kind: Catalog, from: 'here' })
  const [open, setOpen] = useState(false)
  if (listed.kind !== 'ready' || !listed.rows.length) return null
  return (
    <nav aria-label={`Websites in ${name}`} className={styles.rail}>
      <details onToggle={(event) => setOpen(event.currentTarget.open)}>
        <summary>Websites</summary>
        {open && listed.rows.map((row) => (
          <RailCatalog model={model} key={row.thing} workspace={workspace} thing={idOf(Catalog, row)!} />
        ))}
      </details>
    </nav>
  )
}

type CatalogLocation = Pick<ThingViewProps<typeof Catalog>, 'workspace' | 'thing'> & { model: RailModel }
function RailCatalog({ model, workspace, thing }: CatalogLocation) {
  const hold = useThing(Catalog, workspace, thing, [])
  return hold.kind === 'ready' && hold.held.can.browse ? (
    <RailSites model={model} workspace={workspace} thing={thing} held={hold.held} />
  ) : null
}

function RailSites({ model, workspace, thing, held }: CatalogLocation & { held: CatalogHold }) {
  const version = useRevision()
  const [cards, setCards] = useState<Static<typeof Card>[]>([])
  const open = useGuardedLink()
  const action = useAction(held)
  const navigation = useWebsiteSessions(held, workspace)
  useEffect(() => {
    let current = true
    void action.overlap((ctx) => held.can.browse!.find({ query: '' }, ctx)).then((result) => {
      if (current && result.kind === 'done') setCards(result.value)
    })
    return () => { current = false }
  }, [version])
  return <>
    <button onClick={() => open({ kind: 'thing', workspace, thing })}>All websites</button>
    {navigation.canStart && <>
      <button disabled={navigation.pending} onClick={() => navigation.start()}>New website</button>
      <small><SessionDisclosure /></small>
    </>}
    {cards.map((site) => (
      <details key={site.id} onToggle={navigation.onToggle}>
        <summary>{site.name} · {site.id}</summary>
        <SessionButtons rail={{ model, project: workspace }} navigation={navigation} id={site.id} />
      </details>
    ))}
    <ErrorLine text={action.error || navigation.error} />
  </>
}

function SelectionReview({ held, checkpoint }: { held: CatalogHold; checkpoint?: string }) {
  const action = useAction(held)
  const [review, setReview] = useState<Static<typeof Selection>>()
  const [proposal, setProposal] = useState<string>()
  const [notice, setNotice] = useState('')
  const edit = held.can.editDraft
  const trigger = useRef<HTMLButtonElement>(null)
  const disclosure = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const open = review && review.checkpoint === checkpoint
  const editing = proposal !== undefined
  const restore = useRef(false)
  useLayoutEffect(() => {
    if (open) {
      restore.current = true
      if (editing) field.current?.select()
      else disclosure.current?.focus()
    } else if (restore.current && !action.pending) {
      restore.current = false
      trigger.current?.focus()
    }
  }, [open, editing, action.pending])
  function dismiss() {
    setReview(undefined)
    setProposal(undefined)
  }
  async function inspect() {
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
    {open ? <div style={{ overflowWrap: 'anywhere' }} onKeyDown={event => {
      if (event.key !== 'Escape' || action.pending || event.nativeEvent.isComposing) return
      event.stopPropagation()
      event.preventDefault()
      dismiss()
    }}>
      {editing ? <>
        <div>Save to this Session draft only · {review.route} · {review.label}</div>
        Replace <bdi>{review.original}</bdi> (no chat message)
        <label style={{display:'block'}}>Correction
          <textarea ref={field} rows={2} style={{display:'block',width:'100%',boxSizing:'border-box',font:'inherit'}}
            value={proposal} maxLength={review.limit} disabled={action.pending}
            onChange={event => setProposal(event.target.value)} />
        </label>
        <button disabled={action.pending || !proposal.trim() || proposal === review.original} onClick={save}>
          {action.pending ? 'Saving…' : 'Save correction'}
        </button>{' '}
      </> : <>
        Shared selection · To Pi in this session (visible in chat):
        <div ref={disclosure} tabIndex={-1}>{review.message}</div>
        <button disabled={action.pending} onClick={send}>Send selection to Pi</button>{' '}
        {review.limit > 0 && <button disabled={action.pending} onClick={correct}>Correct text</button>}{' '}
      </>}
      <button disabled={action.pending} onClick={dismiss}>Cancel</button>
    </div> : <button ref={trigger} disabled={action.pending} onClick={inspect}>Review selection</button>}{' '}
    <ErrorLine text={action.error} />
  </>
}
