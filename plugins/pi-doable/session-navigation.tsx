import { Project } from '@earendil-works/pi-roam/v1/coding'
import { SessionWorkspace } from '@earendil-works/pi-roam/v1/sessions'
import { idOf, type WorkspaceId } from '@earendil-works/pi-roam/v1'
import { useLinks, useThings, useThing, useWorkspace, useWatch } from '@earendil-works/pi-roam/v1/web'
import { useEffect, useState } from 'react'
import type { Static } from '@earendil-works/pi-roam/v1'
import { usePageView, useAction, ErrorLine, type ThingViewProps } from '@earendil-works/pi-roam/v1/web'
import { Catalog, type WebsiteSession, type SessionInfo, type Card } from './contract.ts'
import { mayLeaveDraft } from './draft-editor.tsx'
import styles from './catalog.module.css'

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
  const links = useLinks()
  const action = useAction(held)
  const [info, setInfo] = useState<Static<typeof SessionInfo>>()
  useEffect(() => {
    if (!held.can.browse) return
    void action.run((ctx) => held.can.browse!.sessionInfo(ctx)).then((result) => {
      if (result.kind === 'done') setInfo(result.value)
    })
  }, [!!held.can.browse])
  return (info?.creating || info?.id) && held.can.browse ? <div>
    {info.creating && <span>Describe your website, attach references, or choose a design system.</span>}{' '}
    <button onClick={() => mayLeaveDraft() && links.open({ kind: 'thing', workspace, thing })}>
      {info.id ? `Website: ${info.name} · ${info.id}` : 'Websites'}
    </button>
  </div> : null
}

type CatalogHold = ThingViewProps<typeof Catalog>['held']

export function useWebsiteSessions(held: CatalogHold, project?: WorkspaceId) {
  const place = useWorkspace(project, ['children'])
  const rows = place.kind === 'ready' ? place.held.data.children.rows : undefined
  const action = useAction(held)
  const [bindings, setBindings] = useState<Static<typeof WebsiteSession>[]>([])
  useEffect(() => {
    if (!rows || !held.can.browse) return
    let current = true
    void action.overlap((ctx) => held.can.browse!.websiteSessions(ctx)).then((result) => {
      if (current) setBindings(result.kind === 'done' ? result.value : [])
    })
    return () => { current = false }
  }, [rows, !!held.can.browse])
  const sites = new Map(bindings.map(({ session, id }) => [session, id]))
  const sessions = (rows ?? []).flatMap(({ workspace, name, presence }) => {
    const id = sites.get(workspace)
    return id && presence.kind === 'present' ? [{ id, workspace, name, touched: presence.touchedAt }] : []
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
  return { sessions, canStart, start, pending: make.pending, error: make.error || action.error }
}

export function SessionButtons({ navigation, id }: {
  navigation: ReturnType<typeof useWebsiteSessions>
  id: string
}) {
  const links = useLinks()
  const { canStart, start, pending, sessions } = navigation
  return <>
    {canStart && <button disabled={pending} onClick={() => start(id)}>New session</button>}
    {sessions.filter((row) => row.id === id).map(({ workspace, name }) => (
      <button key={workspace} onClick={() => mayLeaveDraft() && links.open({ kind: 'workspace', workspace })}>
        {name}
      </button>
    ))}
  </>
}

export function WebsiteRail() {
  const page = usePageView()
  const path = page.kind === 'app' ? page.path : []
  const project = [...path].reverse().find((row) => row.kind === Project.name && row.present)
  return project ? <ProjectWebsites key={project.workspace} {...project} /> : null
}

function ProjectWebsites({ workspace, name }: { workspace: WorkspaceId; name: string }) {
  const listed = useThings(workspace, { kind: Catalog, from: 'here' })
  const [open, setOpen] = useState(false)
  if (listed.kind !== 'ready' || !listed.rows.length) return null
  return (
    <nav aria-label={`Websites in ${name}`} className={styles.rail}>
      <details onToggle={(event) => setOpen(event.currentTarget.open)}>
        <summary>Websites</summary>
        {open && listed.rows.map((row) => (
          <RailCatalog key={row.thing} workspace={workspace} thing={idOf(Catalog, row)!} />
        ))}
      </details>
    </nav>
  )
}

type CatalogLocation = Pick<ThingViewProps<typeof Catalog>, 'workspace' | 'thing'>
function RailCatalog({ workspace, thing }: CatalogLocation) {
  const hold = useThing(Catalog, workspace, thing, [])
  return hold.kind === 'ready' && hold.held.can.browse ? (
    <RailSites workspace={workspace} thing={thing} held={hold.held} />
  ) : null
}

function RailSites({ workspace, thing, held }: CatalogLocation & { held: CatalogHold }) {
  const [cards, setCards] = useState<Static<typeof Card>[]>([])
  const links = useLinks()
  const action = useAction(held)
  const navigation = useWebsiteSessions(held, workspace)
  useEffect(() => {
    void action.run((ctx) => held.can.browse!.find({ query: '' }, ctx)).then((result) => {
      if (result.kind === 'done') setCards(result.value)
    })
  }, [])
  return <>
    <button onClick={() => mayLeaveDraft() && links.open({ kind: 'thing', workspace, thing })}>All websites</button>
    {navigation.canStart && <button disabled={navigation.pending} onClick={() => navigation.start()}>New website</button>}
    {cards.map((site) => (
      <details key={site.id}>
        <summary>{site.name} · {site.id}</summary>
        <SessionButtons navigation={navigation} id={site.id} />
      </details>
    ))}
    <ErrorLine text={action.error || navigation.error} />
  </>
}
