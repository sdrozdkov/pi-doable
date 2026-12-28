import { type RailModel, RailRowView } from '@earendil-works/pi-roam/v1/web/coding'
import { Project } from '@earendil-works/pi-roam/v1/coding'
import { SessionWorkspace } from '@earendil-works/pi-roam/v1/sessions'
import { idOf, type WorkspaceId } from '@earendil-works/pi-roam/v1'
import { useLinks, useThings, useThing, useWorkspace, useWatch } from '@earendil-works/pi-roam/v1/web'
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { Static } from '@earendil-works/pi-roam/v1'
import { usePageView, useAction, ErrorLine, type Target, type ThingViewProps } from '@earendil-works/pi-roam/v1/web'
import { Catalog, type WebsiteSession, type SessionInfo, type Ticket, type Card } from './contract.ts'
import { mayLeaveDraft } from './draft-editor.tsx'
import styles from './catalog.module.css'

// The rail and catalog mount independently. Invalidate their lookups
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
    if (mayLeaveDraft()) links.open(target)
  }
}

export function SessionHint({ workspace }: { workspace: WorkspaceId }) {
  const list = useThings(workspace, { kind: Catalog })
  const row = list.kind === 'ready' ? list.rows.at(-1) : undefined
  const thing = row && idOf(Catalog, row)
  const hold = useThing(Catalog, workspace, thing, [])
  return hold.kind === 'ready' && thing ? (
    <Hint key={workspace} held={hold.held} workspace={workspace} thing={thing} />
  ) : null
}

function Hint({ held, workspace, thing }: Omit<ThingViewProps<typeof Catalog>, 'route'>) {
  const open = useGuardedLink()
  const action = useAction(held)
  const ready = useWatch(held.can.browse?.privateReady)
  const bound = useWatch(held.can.browse?.bound)
  const [info, setInfo] = useState<Static<typeof SessionInfo>>()
  useEffect(() => {
    if (!held.can.browse) return
    let current = true
    void action.overlap((ctx) => held.can.browse!.sessionInfo(ctx)).then((result) => {
      if (current) setInfo(result.kind === 'done' ? result.value : undefined)
    })
    return () => { current = false }
  }, [!!held.can.browse, bound, ready])
  const project = useWorkspace(info?.checkpoint ? info.project : undefined, [])
  if (info?.checkpoint) return info.id && held.can.createSite && held.can.editDraft &&
    project.kind === 'ready' && project.held.can.request ? (
    <PrivateDraft held={held} id={info.id} key={workspace + info.id} info={info} />
  ) : null
  return (info?.creating || info?.id) && held.can.browse ? <div>
    {info.creating && <span>Describe your website, attach references, or choose a design system.</span>}{' '}
    <button onClick={() => open({ kind: 'thing', workspace, thing })}>
      {info.id ? `Website: ${info.name} · ${info.id}` : 'Websites'}
    </button>
  </div> : null
}

type CatalogHold = ThingViewProps<typeof Catalog>['held']

function PrivateDraft({ held, id, info }: { held: CatalogHold; id: string; info: Static<typeof SessionInfo> }) {
  const action = useAction(held)
  const [ticket, setTicket] = useState<Static<typeof Ticket>>()
  useEffect(() => {
    if (!ticket) return
    const timer = setTimeout(() => setTicket(undefined), ticket.linkWindowMs ?? 0)
    return () => clearTimeout(timer)
  }, [ticket])
  async function share() {
    if (!info.checkpoint || !window.confirm(
      `Share ${info.name} · ${id} (first checkpoint ${info.checkpoint.slice(0, 10)}) with the project? This will not deploy it.`,
    )) return
    const result = await action.run(ctx => held.can.createSite!.shareFirst({ id, checkpoint: info.checkpoint! }, ctx))
    if (result.kind === 'done') refreshWebsites()
  }
  async function prepare() {
    const start = performance.now()
    const result = await action.run(ctx => held.can.editDraft!.previewDraft({ id }, ctx))
    if (result.kind !== 'done') return
    const linkWindowMs = (result.value.linkWindowMs ?? 0) - (performance.now() - start)
    if (linkWindowMs > 0) setTicket({ ...result.value, linkWindowMs })
  }
  return <div>
    <strong>Private draft: {info.name} · {id}</strong> {info.assumptions} Verify claims and placeholders.{' '}
    {ticket ? <a href={`${ticket.origin}/_preview/launch#${ticket.code}`} target="_blank" rel="noopener noreferrer"
      onClick={() => setTicket(undefined)}>Open private preview</a> :
      <button disabled={action.pending} onClick={prepare}>Prepare private preview</button>}
    <button disabled={action.pending} onClick={share}>Share first draft</button>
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
    if (!create || !mayLeaveDraft()) return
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
        if (event.target instanceof Element && event.target.closest('a') && !mayLeaveDraft()) {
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
            run: async (ctx) => mayLeaveDraft() ? item.run(ctx) : undefined,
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
    {navigation.canStart && <button disabled={navigation.pending} onClick={() => navigation.start()}>New website</button>}
    {cards.map((site) => (
      <details key={site.id} onToggle={navigation.onToggle}>
        <summary>{site.name} · {site.id}</summary>
        <SessionButtons rail={{ model, project: workspace }} navigation={navigation} id={site.id} />
      </details>
    ))}
    <ErrorLine text={action.error || navigation.error} />
  </>
}
