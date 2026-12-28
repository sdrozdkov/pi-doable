import { Project } from '@earendil-works/pi-roam/v1/coding'
import { CodingRailSections } from '@earendil-works/pi-roam/v1/web/coding'
import { SessionWorkspace } from '@earendil-works/pi-roam/v1/sessions'
import { composerPart } from '@earendil-works/pi-roam/v1/web/transcript'
import { idOf, type WorkspaceId } from '@earendil-works/pi-roam/v1'
import { useLinks, useThings, useThing, useWorkspace, useWatch } from '@earendil-works/pi-roam/v1/web'
import { DeploymentLink } from './publish-ui.tsx'
import { ReviewPanel } from './review-panel.tsx'
import { DraftEditor } from './draft-editor.tsx'
import { DesignManager, DesignPicker, Adoption } from './design-ui.tsx'
import { Catalog, CatalogView, type WebsiteSession, type SessionInfo, type Card, type Design, type Brief } from './contract.ts'
import styles from './catalog.module.css'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { defineFacet, type Static, Translations } from '@earendil-works/pi-roam/v1'
import {
  AddIcon,
  ErrorLine,
  thingPage,
  type ThingViewProps,
  useAction,
  useMessages,
  usePageView,
} from '@earendil-works/pi-roam/v1/web'
import { messages, Preview, PreviewView, type Ticket } from './contract.ts'

export default defineFacet((_, self) => {
  self.contribute(CodingRailSections, [{
    slot: 'body', part: 'doable.sites.websites', order: 40, component: WebsiteRail,
  }])
  composerPart(self, {
    slot: 'below', part: 'doable.sites.website',
    component: ({ where }) => where.session ? <SessionHint workspace={where.session} /> : null,
  })
  thingPage(self, Catalog, {
    title: messages.message('catalog'),
    icon: AddIcon,
    views: [
      {
        id: CatalogView,
        title: messages.message('catalog'),
        area: 'main',
        component: Library,
        read: [],
      },
    ],
  })
  thingPage(self, Preview, {
    title: messages.message('title'),
    icon: AddIcon,
    views: [
      {
        id: PreviewView,
        title: messages.message('preview'),
        area: 'main',
        component: Screen,
        read: [],
      },
    ],
  })
  self.contribute(Translations, messages.translations)
})

function Screen({ held }: ThingViewProps<typeof Preview, []>) {
  const permission = held.can.preview
  const action = useAction(held)
  const { t } = useMessages(messages)
  const [ticket, setTicket] = useState<Static<typeof Ticket>>()
  useEffect(() => {
    if (!ticket) return
    const timeout = setTimeout(() => setTicket(undefined), 25_000)
    return () => clearTimeout(timeout)
  }, [ticket])
  if (!permission) return null
  // Pi's form-action 'self' forbids cross-origin POST. The preview origin
  // exchanges the one-use fragment; keep navigation a direct user gesture.
  if (ticket)
    return (
      <a
        href={`${ticket.origin}/_preview/launch#${ticket.code}`}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => setTimeout(() => setTicket(undefined), 0)}
      >
        {t('open')}
      </a>
    )
  return (
    <>
      <button
        type="button"
        disabled={action.pending}
        onClick={async () => {
          const result = await action.run((ctx) => permission.launch(ctx))
          if (result.kind === 'done') setTicket(result.value)
        }}
      >
        {t('prepare')}
      </button>
      <ErrorLine text={action.error} />
    </>
  )
}

function SessionHint({ workspace }: { workspace: WorkspaceId }) {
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
    <button onClick={() => links.open({ kind: 'thing', workspace, thing })}>
      {info.id ? `Website: ${info.name} · ${info.id}` : 'Websites'}
    </button>
  </div> : null
}

type CatalogHold = ThingViewProps<typeof Catalog>['held']

function useWebsiteSessions(held: CatalogHold, project?: WorkspaceId) {
  const place = useWorkspace(project, ['children'])
  const rows = place.kind === 'ready' ? place.held.data.children.rows : undefined
  const action = useAction(held)
  const [bindings, setBindings] = useState<Static<typeof WebsiteSession>[]>([])
  useEffect(() => {
    if (!rows || !held.can.browse) return
    let current = true
    void action.run((ctx) => held.can.browse!.websiteSessions(ctx)).then((result) => {
      if (current) setBindings(result.kind === 'done' ? result.value : [])
    })
    return () => { current = false }
  }, [rows, !!held.can.browse])
  const sites = new Map(bindings.map(({ session, id }) => [session, id]))
  return (rows ?? []).flatMap(({ workspace, name, presence }) => {
    const id = sites.get(workspace)
    return id && presence.kind === 'present' ? [{ id, workspace, name, touched: presence.touchedAt }] : []
  }).sort((a, b) => b.touched - a.touched)
}

function WebsiteRail() {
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
  const sessions = useWebsiteSessions(held, workspace)
  const place = useWorkspace(workspace, [])
  const makes = useWatch(place.kind === 'ready' ? place.held.can.present?.makes : undefined)
  const create = held.can.createSite
  useEffect(() => {
    void action.run((ctx) => held.can.browse!.find({ query: '' }, ctx)).then((result) => {
      if (result.kind === 'done') setCards(result.value)
    })
  }, [])
  async function start(id?: string) {
    if (!create) return
    const result = await action.run((ctx) => create.startSession(id ? { id } : {}, ctx))
    if (result.kind === 'done') links.open({ kind: 'workspace', workspace: result.value })
  }
  const canStart = create && makes?.includes(SessionWorkspace.name)
  return <>
    <button onClick={() => links.open({ kind: 'thing', workspace, thing })}>All websites</button>
    {canStart && <button disabled={action.pending} onClick={() => start()}>New website</button>}
    {cards.map((site) => (
      <details key={site.id}>
        <summary>{site.name} · {site.id}</summary>
        {canStart && <button disabled={action.pending} onClick={() => start(site.id)}>New session</button>}
        {sessions.filter((row) => row.id === site.id).map(({ workspace, name }) => (
          <button key={workspace} onClick={() => links.open({ kind: 'workspace', workspace })}>{name}</button>
        ))}
      </details>
    ))}
    <ErrorLine text={action.error} />
  </>
}

function Library({ held, workspace }: ThingViewProps<typeof Catalog, []>) {
  const action = useAction(held)
  const browse = held.can.browse
  const create = held.can.createSite
  const links = useLinks()
  const [session, setSession] = useState<Static<typeof SessionInfo>>()
  const project = session?.project
  const place = useWorkspace(project, [])
  const makes = useWatch(place.kind === 'ready' ? place.held.can.present?.makes : undefined)
  const sessions = useWebsiteSessions(held, project)
  const canStart = create && makes?.includes(SessionWorkspace.name)
  async function start(id?: string) {
    if (!create) return
    const result = await action.run((ctx) => create.startSession(id ? { id } : {}, ctx))
    if (result.kind === 'done') links.open({ kind: 'workspace', workspace: result.value })
  }
  // Search preserves local draft fields but reopens reviews against a fresh snapshot.
  const [pins, setPins] = useState(new Map<string, string>())
  const [launch, setLaunch] = useState<{ id: string; ticket: Static<typeof Ticket> }>()
  useEffect(() => {
    if (launch) {
      const t = setTimeout(() => setLaunch(undefined), 25000)
      return () => clearTimeout(t)
    }
  }, [launch])
  const [designs, setDesigns] = useState<Static<typeof Design>[]>([])
  const [production, setProduction] = useState(false)
  const [cards, setCards] = useState<Static<typeof Card>[]>([])
  const [{ query, exact }, setFilter] = useState({ query: '', exact: false })
  const search = (query: string, exact = false) => setFilter({ query, exact })
  const searchBox = useRef<HTMLInputElement>(null)
  const [origin, setOrigin] = useState<string>()
  const returnButton = useRef<HTMLButtonElement>(null)
  const clearing = useRef(false)
  useLayoutEffect(() => {
    if (!clearing.current) return
    clearing.current = false
    setOrigin(undefined)
    const target = returnButton.current ?? searchBox.current
    target?.focus()
  }, [query])
  const [proposal, propose] = useState<Static<typeof Brief>>()
  const [editing, edit] = useState(false)
  async function load(initial = false) {
    if (!browse) return
    const result = await action.run((ctx) => browse.find({ query: '' }, ctx))
    if (result.kind === 'done') {
      setCards(result.value)
      const info = await action.run((ctx) => browse.sessionInfo(ctx))
      if (info.kind === 'done') setSession(info.value)
      if (held.can.launchSite) {
        const enabled = await action.run((ctx) => held.can.launchSite!.productionEnabled(ctx))
        setProduction(enabled.kind === 'done' && enabled.value)
      }
      const available = await action.run((ctx) => browse.designs(ctx))
      if (available.kind === 'done') setDesigns(available.value)
      if (initial && create) {
        const pending = await action.run((ctx) => create.pending(ctx))
        if (pending.kind === 'done' && pending.value[0]) {
          propose(pending.value[0])
          edit(true)
        }
      }
      if (initial) {
        const chosen = await action.run((ctx) => browse.focus(ctx))
        if (chosen.kind === 'done' && result.value.some((s) => s.id === chosen.value))
          search(chosen.value, true)
      }
    }
  }
  useEffect(() => {
    void load(true)
  }, [!!browse])
  if (!browse) return null
  const creating = editing && !!create
  const filtered = new Set(cards.filter((s) =>
    exact
      ? s.id === query
      : [s.name, s.id, s.brand].some((x) => x.toLowerCase().includes(query.trim().toLowerCase())),
  ))
  return (
    <section className={styles.library}>
      <div className={styles.row}>
        <h1>Websites</h1>
        {canStart && <button className={styles.primary} disabled={action.pending} onClick={() => start()}>New website</button>}
        {create && session && !session.id && (
          <button
            className={styles.primary}
            onClick={() => {
              propose(undefined)
              edit(!editing)
            }}
          >
            {editing ? 'Cancel' : 'Create from brief'}
          </button>
        )}
      </div>
      {creating ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>
            const result = await action.run((ctx) =>
              create.create({ ...data, name: data.name!, goal: data.goal! }, ctx),
            )
            if (result.kind === 'done') {
              setCards([result.value, ...cards])
              edit(false)
              if (session?.creating) {
                setSession({ project: session.project, creating: false, ...result.value })
                search(result.value.id, true)
              } else search('')
            }
          }}
        >
          {proposal && <p>Suggested in chat. Review the brief before creating this shared website.</p>}
          <label>
            Website name
            <input defaultValue={proposal?.name} name="name" maxLength={80} required />
          </label>
          <label>
            Campaign brief
            <textarea
              defaultValue={proposal?.goal}
              name="goal"
              placeholder="What should visitors know or do?"
              maxLength={320}
              required
            />
          </label>
          <p>
            Defaults: English, your website name as brand, starter@1.0.0, general audience and a
            details page.
          </p>
          <DesignPicker designs={designs} proposal={proposal} />
          <details open={!!proposal}>
            <summary>Customize the brief</summary>
            {Object.entries({
              id: 'Identifier',
              audience: 'Audience message',
              cta: 'Call to action',
              assets: 'Asset notes',
              integrations: 'Integration notes',
              constraints: 'Constraints',
            }).map(([key, label]) => (
              <label key={key}>
                {label}
                <input defaultValue={proposal?.[key as keyof typeof proposal]} name={key} />
              </label>
            ))}
          </details>
          <p>Notes are saved for later edits. Do not include credentials.</p>
          <button className={styles.primary} disabled={action.pending}>
            Create website
          </button>
        </form>
      ) : (
        <>
          <DesignManager
            held={held}
            designs={designs}
            added={(design) => setDesigns((old) => [...old, design])}
          />
          <div className={styles.row}>
            <input
              ref={searchBox}
              type="search"
              aria-label="Search websites"
              placeholder="Search websites"
              value={query}
              onChange={(e) => {
                setOrigin(undefined)
                search(e.target.value)
              }}
            />
            <button onClick={() => load(true)}>Refresh</button>
          </div>
          <div className={styles.row}>
            <span role="status">
              {filtered.size
                ? `${filtered.size} of ${cards.length} ${cards.length === 1 ? 'website' : 'websites'}`
                : action.pending ? 'Loading…' : query ? 'No matching websites.' : 'No websites yet.'}
            </span>
            {query && (
              <button onClick={() => {
                clearing.current = true
                search('')
              }}>All websites</button>
            )}
          </div>
        </>
      )}
      {cards.length > 0 && (
        <div hidden={creating}>
          {cards.map((website) => (
            <article key={website.id} hidden={!filtered.has(website)}>
              <header className={styles.row}>
                <div>
                  <h2>{website.name}</h2>
                  <span>{website.brand} · {website.id} · {website.designSystem}</span>
                </div>
                {!exact && (
                  <button
                    ref={origin === website.id ? returnButton : undefined}
                    onClick={() => {
                      setOrigin(website.id)
                      searchBox.current?.focus()
                      search(website.id, true)
                    }}
                  >Focus website</button>
                )}
              </header>
              <details className={styles.sessions}>
                <summary>Website sessions</summary>
                {canStart && <button disabled={action.pending} onClick={() => start(website.id)}>New session</button>}
                {sessions.filter((row) => row.id === website.id).map(({ workspace, name }) => (
                  <button key={workspace} onClick={() => links.open({ kind: 'workspace', workspace })}>{name}</button>
                ))}
                {held.can.editDraft && project === workspace && <p>Open a session to edit your draft.</p>}
              </details>
              <div className={styles.workbench}>
                <section className={styles.shared}>
                  <strong>Shared revision</strong>
                  <Adoption
                    key={website.designSystem}
                    website={website}
                    held={held}
                    designs={designs}
                    updated={(card) => {
                      setLaunch(undefined)
                      setCards((old) => old.map((s) => (s.id === card.id ? card : s)))
                    }}
                  />
                  {website.warning && <p>{website.warning}</p>}
                  {held.can.launchSite && (launch?.id === website.id ? (
                    <a
                      href={`${launch.ticket.origin}/_preview/launch#${launch.ticket.code}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setTimeout(() => setLaunch(undefined), 0)}
                    >
                      Open preview in new tab
                    </a>
                  ) : (
                    <button
                      disabled={action.pending}
                      onClick={async () => {
                        const result = await action.run((ctx) =>
                          held.can.launchSite!.prepare({ id: website.id }, ctx),
                        )
                        if (result.kind === 'done') setLaunch({ id: website.id, ticket: result.value })
                      }}
                    >
                      {action.pending ? 'Preparing…' : 'Prepare preview'}
                    </button>
                  ))}
                  {filtered.has(website) && <ReviewPanel
                    key={'review:' + workspace}
                    held={held}
                    id={website.id}
                    pinned={pins.get(`${workspace}:${website.id}`)}
                    pin={(revision) =>
                      setPins((old) => new Map(old).set(`${workspace}:${website.id}`, revision))
                    }
                    prepared={launch?.id === website.id ? launch.ticket : undefined}
                  />}
                </section>
                {session && project !== workspace && !session.creating && (!session.id || session.id === website.id) && (
                  <DraftEditor production={production} key={workspace} held={held} website={website} />
                )}
              </div>
              {held.can.launchSite && (
                <footer className={styles.targets}>
                  <small>Deployment targets</small>
                  <DeploymentLink held={held} id={website.id} target="staging" />
                  {production && <DeploymentLink held={held} id={website.id} target="production" />}
                </footer>
              )}
            </article>
          ))}
        </div>
      )}
      <ErrorLine text={action.error} />
    </section>
  )
}
