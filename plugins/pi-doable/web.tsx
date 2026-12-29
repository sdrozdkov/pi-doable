import { matchesWebsite } from './search.ts'
import { WebsiteSummary } from './discovery.tsx'
import { CodingRailSections } from '@earendil-works/pi-roam/v1/web/coding'
import type { ModelChoice } from '@earendil-works/pi-roam/v1/harness'
import { firstOffered, ModelPicker, useSessionModels } from '@earendil-works/pi-roam/v1/web/providers'
import { useNearestDefaults } from '@earendil-works/pi-roam/v1/web/sessions'
import { Composer, composerPart } from '@earendil-works/pi-roam/v1/web/transcript'
import { useGuardedLink, refreshWebsites, useDesignReturn, WebsiteRail, SessionDisclosure, SessionEdit, SessionHint, useWebsiteSessions, SessionButtons } from './session-navigation.tsx'
import { DeploymentLink } from './publish-ui.tsx'
import { ReviewPanel } from './review-panel.tsx'
import { PreviewLink, startPreviewRequest, type PreparedPreview } from './preview-link.tsx'
import { DraftEditor } from './draft-editor.tsx'
import { DesignManager, Adoption } from './design-ui.tsx'
import { EditPane, EditView, Catalog, CatalogView, type SessionInfo, type Card, type Design } from './contract.ts'
import styles from './catalog.module.css'
import { useEffect, useId, useMemo, useLayoutEffect, useRef, useState } from 'react'
import { sessionOf, defineFacet, type Static, Translations } from '@earendil-works/pi-roam/v1'
import {
  AddIcon,
  Menu,
  MoreHorizIcon,
  ErrorLine,
  thingPage,
  type ThingViewProps, type RouteShape,
  useAction, useLinks,
  useMessages,
} from '@earendil-works/pi-roam/v1/web'
import { messages, Preview, PreviewView } from './contract.ts'

const editRoute: RouteShape<string> = { parse: inner => ({ value: '', inner }), format: () => [] }
const libraryRoute: RouteShape<string> = {
  parse: ([page, visit, ...rest]) => {
    if (!page) return { value: '', inner: [] }
    if (page !== 'new' && page !== 'grid' && page !== 'designs' && !/^site-[a-z][a-z0-9-]{0,47}$/.test(page)) return
    if (!visit || !/^[a-f0-9-]{36}$/.test(visit) || rest.length) return
    return { value: `${page}/${visit}`, inner: [] }
  },
  format: value => value ? value.split('/') : [],
}

export default defineFacet((_, self) => {
  self.contribute(CodingRailSections, [{
    slot: 'body', part: 'doable.sites.websites', order: 60, component: WebsiteRail,
  }])
  composerPart(self, {
    slot: 'below', part: 'doable.sites.website',
    component: ({ where }) => where.session ? <SessionHint workspace={where.session} /> : null,
  })
  thingPage(self, EditPane, {
    title: messages.message('edit'), icon: AddIcon,
    views: [{ id: EditView, title: messages.message('edit'), area: 'main', keepMounted: true, read: [],
      route: editRoute,
      component: SessionEdit,
    }],
  })
  thingPage(self, Catalog, {
    title: messages.message('catalog'),
    icon: AddIcon,
    views: [
      {
        id: CatalogView,
        title: messages.message('catalog'),
        area: 'main',
        route: libraryRoute,
        component: (props: ThingViewProps<typeof Catalog, readonly [], string>) =>
          props.route.value.startsWith('new/') ? <WebsiteStart {...props} /> : <Library key={props.route.value} {...props} />,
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
  const [ticket, setTicket] = useState<PreparedPreview>()
  if (!permission) return null
  if (ticket)
    return <PreviewLink ticket={ticket} label={t('open')} clear={() => setTicket(undefined)} />
  return (
    <>
      <button
        type="button"
        disabled={action.pending}
        onClick={async () => {
          const prepareTicket = startPreviewRequest()
          const result = await action.run((ctx) => permission.launch(ctx))
          if (result.kind === 'done') setTicket(prepareTicket(result.value))
        }}
      >
        {t('prepare')}
      </button>
      <ErrorLine text={action.error} />
    </>
  )
}

// Composer owns device/person-local drafts and pending attachments. Bind
// the session before handing off the first send so the worker sees creating.
function WebsiteStart({ held, workspace, thing }: ThingViewProps<typeof Catalog, readonly [], string>) {
  const links = useLinks()
  const create = held.can.createSite
  const offered = useSessionModels(workspace, 'new')
  const defaults = useNearestDefaults(workspace)
  const models = offered.kind === 'ready' ? offered.rows : undefined
  const [choice, choose] = useState<ModelChoice | null>()
  const model = choice === undefined ? (defaults.kind === 'ready' ? defaults.defaults?.model : null) ?? firstOffered(models) : choice
  const footer = useMemo(() => <ModelPicker addProvidersAt={workspace} models={models} onChange={choose} value={model} variant="ghost" />, [workspace, models, model])
  const sending = useRef(false)
  const mounted = useRef(true)
  const where = useMemo(() => ({ workspace }), [workspace])
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  if (!create) return <p>Website creation unavailable.</p>
  return <section className={styles.websiteStart} aria-label="New website">
    <h1>What website would you like to build?</h1>
    <Composer footer={footer} draft={`website/${workspace}/${thing}`} where={where} placeholder="Describe your website…"
      send={async (_parts, _how, ctx, handOver) => {
        if (!model) throw Error('Choose a model before sending.')
        if (!handOver || sending.current) throw Error('A website session is already starting.')
        sending.current = true
        try {
          const session = await create.startSession({ model }, ctx)
          handOver(sessionOf(session))
          if (mounted.current) links.open({ kind: 'workspace', workspace: session })
        } finally { sending.current = false }
      }} />
  </section>
}

function Library({ held, workspace, thing, route }: ThingViewProps<typeof Catalog, readonly [], string>) {
  const action = useAction(held)
  const browse = held.can.browse
  const library = route.value.startsWith('designs/')
  const returnToSession = useDesignReturn(workspace, route.value.split('/')[1])
  const create = held.can.createSite
  const [session, setSession] = useState<Static<typeof SessionInfo>>()
  const project = session?.project
  const navigation = useWebsiteSessions(held, project)
  const visitWebsite = useGuardedLink()
  const start = () => project && visitWebsite({ kind: 'thing', workspace: project, thing }, 'new')
  // Search preserves local draft fields but reopens reviews against a fresh snapshot.
  const [pins, setPins] = useState(new Map<string, string>())
  const [launch, setLaunch] = useState<{ id: string; ticket: PreparedPreview }>()
  const [designs, setDesigns] = useState<Static<typeof Design>[]>([])
  const [staging, setStaging] = useState(false)
  const [production, setProduction] = useState(false)
  const [cards, setCards] = useState<Static<typeof Card>[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [query, search] = useState('')
  const [current, select] = useState('')
  const [recent, visit] = useState<string[]>([])
  const [archived, showArchived] = useState(false)
  async function archive(site: Static<typeof Card>) {
    if (!create || action.pending) return
    if (!site.archived && !window.confirm(
      `Archive website ${site.name} · ${site.id}? Deployments remain live. Sessions, drafts and history are kept.`,
    )) return
    const result = await action.run(ctx => create.archiveWebsite({
      id: site.id, version: site.version ?? '', action: site.archived ? 'restore' : 'confirmArchive',
    }, ctx))
    if (result.kind !== 'done') return
    updated(result.value)
    rename(undefined)
    showArchived(false)
    searchBox.current?.focus()
  }
  const [renaming, rename] = useState<Static<typeof Card>>()
  function updated(card: Static<typeof Card>) {
    setCards(old => old.map(site => site.id === card.id ? card : site))
    refreshWebsites()
  }
  const [list, setList] = useState(false)
  const searchBox = useRef<HTMLInputElement>(null)
  const summary = useId()
  const returnButton = useRef<HTMLButtonElement>(null)
  const returning = useRef<'results' | 'search' | null>(null)
  const [section, setSection] = useState('')
  function openWebsite(id: string, section = '') {
    rename(undefined)
    setSection(section)
    visit(old => [id, ...old.filter(other => other !== id)])
    select(id)
  }
  function showResults() {
    showArchived(false)
    returning.current = 'results'
    select('')
  }
  useLayoutEffect(() => {
    if (returning.current) {
      const target = returning.current === 'search' ? searchBox.current : returnButton.current
      returning.current = null
      ;(target ?? searchBox.current)?.focus()
    } else if (current) {
      searchBox.current?.focus()
      searchBox.current?.select()
    }
  }, [current])
  // Consume the entry route once per visit, after a successful find.
  // An empty route requests remembered focus; undefined means already consumed.
  const pendingRoute = useRef<string | undefined>(route.value)
  async function load() {
    if (!browse) return
    rename(undefined)
    setState('loading')
    if (library) {
      const available = await action.run(ctx => browse.designs(ctx))
      if (available.kind === 'done') setDesigns(available.value)
      setState(available.kind === 'done' ? 'ready' : 'failed')
      return
    }
    const result = await action.run((ctx) => browse.find({ query: '', includeArchived: true }, ctx))
    if (result.kind === 'done') {
      setCards(result.value)
      if (current && !result.value.some(site => site.id === current)) select('')
      const info = await action.run((ctx) => browse.sessionInfo(ctx))
      if (info.kind === 'done') setSession(info.value)
      if (held.can.launchSite) {
        const enabled = await action.run((ctx) => held.can.launchSite!.productionEnabled(ctx))
        const stage = await action.run((ctx) => held.can.launchSite!.stagingEnabled(ctx))
        setStaging(stage.kind === 'done' && stage.value)
        setProduction(enabled.kind === 'done' && enabled.value)
      }
      const available = await action.run((ctx) => browse.designs(ctx))
      if (available.kind === 'done') setDesigns(available.value)
      const entry = pendingRoute.current
      pendingRoute.current = undefined
      if (entry?.startsWith('site-')) {
        const id = entry.split('/')[0].slice('site-'.length)
        if (result.value.some(s => s.id === id && !s.archived)) openWebsite(id)
      } else if (entry === '') {
        const chosen = await action.run((ctx) => browse.focus(ctx))
        if (chosen.kind === 'done' && result.value.some((s) => s.id === chosen.value && (!s.archived || info.kind === 'done' && info.value.id === s.id)))
          openWebsite(chosen.value)
      }
      setState('ready')
    } else setState('failed')
  }
  useEffect(() => {
    void load()
  }, [!!browse])
  if (!browse) return null
  if (library) return <section className={styles.library}>
    <h1>Design System</h1>
    {state === 'ready' ? <DesignManager held={held} designs={designs}
      added={design => setDesigns(old => [...old, design])} {...{ returnToSession }} />
      : state === 'failed' ? <button onClick={load}>Retry</button> : <p role="status">Loading versions…</p>}
    <ErrorLine text={action.error} />
  </section>
  const selected = cards.find((s) => !s.archived && s.id === session?.selected)
  const visible = cards.filter(site => !!site.archived === archived)
  const filtered = visible.filter(matchesWebsite(query))
  const total = visible.length + (archived ? 0 : navigation.drafts.length)
  const drafts = archived ? [] : navigation.drafts.filter(row => matchesWebsite(query)({ id: row.id, name: row.draftName!, brand: '' }))
  const alternatives = [...new Set([...recent, ...cards.map(site => site.id)])]
    .filter(id => id !== current && cards.some(site => site.id === id && !site.archived)).slice(0, 6)
  return (
    <section className={styles.library}>
      <div className={styles.row}>
        <h1>Websites</h1>
        {navigation.canStart && (
          <button className={styles.primary} disabled={navigation.pending} onClick={start}>
            {navigation.pending ? 'Opening…' : 'New'}
          </button>
        )}
      </div>
      {navigation.canStart && <small><SessionDisclosure /></small>}
      <ErrorLine text={navigation.error} />
        <>
          {selected && (
            <details key={selected.id} className={styles.sessions} onToggle={navigation.onToggle}>
              <summary>View {selected.name} · {selected.id} sessions</summary>
              <SessionButtons navigation={navigation} id={selected.id} />
            </details>
          )}
          <div className={styles.row}>
            <input
              ref={searchBox}
              type="search"
              aria-label="Search websites"
              placeholder="Name, brand or ID"
              onFocus={e => { if (current) e.target.select() }}
              value={current || query}
              onChange={(e) => {
                select('')
                search(e.target.value)
              }}
            />
            <button aria-disabled={action.pending} onClick={() => {
              if (action.pending) return
              refreshWebsites()
              void load()
            }}>
              {state === 'failed' ? 'Retry' : 'Refresh'}
            </button>
          </div>
          {state !== 'ready' && <p role="status">
            {state === 'loading' ? 'Loading websites…' : 'Could not load websites.'}
          </p>}
          {current ? <div className={styles.row}>
            <Menu.Root>
              <Menu.Trigger>Switch website</Menu.Trigger>
              <Menu.Portal><Menu.Positioner align="start"><Menu.Popup>
                {alternatives.map(id => {
                  const site = cards.find(card => card.id === id)
                  return site && <Menu.Item key={id} onClick={() => openWebsite(id)}>{site.name} · {id}</Menu.Item>
                })}
                <Menu.Item onClick={() => { returning.current = 'search'; showArchived(false); select(''); search('') }}>Search websites</Menu.Item>
                {navigation.canStart && <Menu.Item disabled={navigation.pending} onClick={start}>New</Menu.Item>}
                <Menu.Item onClick={showResults}>All websites</Menu.Item>
              </Menu.Popup></Menu.Positioner></Menu.Portal>
            </Menu.Root>
            <button onClick={showResults}>All websites</button>
          </div> : <>
            <div className={styles.row}>
              <span role="status">
                {state !== 'ready' ? null : filtered.length + drafts.length
                  ? `${filtered.length + drafts.length} of ${total} ${total === 1 ? 'website' : 'websites'}`
                  : query ? 'No matching websites.'
                  : archived ? 'No archived websites.'
                  : cards.length ? 'No active websites. See Archived websites.'
                  : create ? 'Create your first website' : 'No shared websites yet.'}
              </span>
              {query && <button onClick={() => { search(''); searchBox.current?.focus() }}>Clear search</button>}
              {(archived || cards.some(site => site.archived)) && <button aria-pressed={archived}
                onClick={() => { rename(undefined); showArchived(!archived) }}>Archived websites</button>}
              <button aria-pressed={!list} onClick={() => setList(false)}>Grid</button>
              <button aria-pressed={list} onClick={() => setList(true)}>List</button>
            </div>
            {renaming && create && <form key={renaming.id} className={styles.row}
              onKeyDown={e => { if (e.key === 'Escape') { rename(undefined); searchBox.current?.focus() } }}
              onSubmit={async e => {
                e.preventDefault()
                const name = String(new FormData(e.currentTarget).get('name')).trim()
                const result = await action.run(ctx => create.renameWebsite({
                  id: renaming.id, version: renaming.version ?? '', name,
                }, ctx))
                if (result.kind !== 'done') return
                updated(result.value)
                rename(undefined)
                searchBox.current?.focus()
              }}>
              <label>Display name · {renaming.id}
                <input autoFocus required pattern=".*\S.*" name="name" maxLength={80} defaultValue={renaming.name} />
              </label>
              <button disabled={action.pending}>Save name</button>
              <button type="button" onClick={() => { rename(undefined); searchBox.current?.focus() }}>Cancel</button>
            </form>}
            <div className={list ? styles.list : styles.grid}>
              {drafts.map(row => <button key={row.workspace} className={styles.tile}
                onClick={() => navigation.resume(row.id, row.workspace)}>{row.draftName} · Draft</button>)}
              {filtered.map(site => (
                <div key={site.id} className={styles.entry}>
                  <button className={styles.tile}
                    ref={site.id === recent[0] ? returnButton : undefined}
                    aria-describedby={`${summary}-${site.id}-brand ${summary}-${site.id}-status`}
                    aria-label={`Open ${site.name} · ${site.id}`} onClick={() => openWebsite(site.id)}>
                    <WebsiteSummary prefix={`${summary}-${site.id}`} held={held} site={site} list={list} />
                  </button>
                  <Menu.Root>
                    <Menu.Trigger aria-label={`Actions for ${site.name} · ${site.id}`}><MoreHorizIcon /></Menu.Trigger>
                    <Menu.Portal><Menu.Positioner align="end"><Menu.Popup>
                      {create && !site.archived && <Menu.Item onClick={() => rename(site)}>Rename</Menu.Item>}
                      {create && <Menu.Item disabled={action.pending} onClick={() => archive(site)}>
                        {site.archived ? 'Restore website' : 'Archive website'}
                      </Menu.Item>}
                      <Menu.Item onClick={() => openWebsite(site.id, 'sessions')}>Website sessions</Menu.Item>
                      {held.can.reviewSite && <Menu.Item onClick={() => openWebsite(site.id, 'comments')}>Comments and history</Menu.Item>}
                      {held.can.launchSite && <Menu.Item onClick={() => openWebsite(site.id)}>Preview and releases</Menu.Item>}
                    </Menu.Popup></Menu.Positioner></Menu.Portal>
                  </Menu.Root>
                </div>
              ))}
            </div>
          </>}
        </>
      {cards.length > 0 && (
        <div>
          {cards.filter(site => recent.includes(site.id)).map((website) => (
            <article key={website.id} hidden={current !== website.id}>
              <header className={styles.row}>
                <div>
                  <h2>{website.name}</h2>
                  {website.archived && <span>Archived website · </span>}
                  <span>{website.brand} · {website.id} · {website.designSystem}</span>
                </div>
              </header>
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
                      setCards((old) => old.map((s) => (s.id === card.id ? { ...s, designSystem: card.designSystem, warning: card.warning } : s)))
                    }}
                  />
                  {website.warning && <p>{website.warning}</p>}
                  {held.can.launchSite && (launch?.id === website.id ? (
                    <>
                      <span role="status">Preview shared revision · {launch.ticket.revision?.slice(0, 8)}</span>
                      <PreviewLink
                        ticket={launch.ticket}
                        label="Open preview in new tab"
                        clear={() => setLaunch(undefined)}
                      />
                    </>
                  ) : (
                    <button
                      disabled={action.pending}
                      onClick={async () => {
                        const prepareTicket = startPreviewRequest()
                        const result = await action.run((ctx) =>
                          held.can.launchSite!.prepare({ id: website.id }, ctx),
                        )
                        if (result.kind !== 'done') return
                        const ticket = prepareTicket(result.value)
                        if (ticket) setLaunch({ id: website.id, ticket })
                      }}
                    >
                      {action.pending ? 'Preparing…' : 'Prepare preview'}
                    </button>
                  ))}
                  <details open={section === 'sessions' && current === website.id} className={styles.sessions} onToggle={navigation.onToggle}>
                    <summary>Website sessions</summary>
                    <SessionButtons navigation={navigation} id={website.id} />
                    {held.can.editDraft && project === workspace && <p>Open a session to edit your draft.</p>}
                  </details>
                  <ReviewPanel active={current === website.id} requested={section === 'comments'}
                    key={'review:' + workspace}
                    held={held}
                    id={website.id}
                    pinned={pins.get(`${workspace}:${website.id}`)}
                    pin={(revision) =>
                      setPins((old) => new Map(old).set(`${workspace}:${website.id}`, revision))
                    }
                    prepared={launch?.id === website.id ? launch.ticket : undefined}
                  />
                </section>
                {session && project !== workspace && !session.creating && (!session.id || session.id === website.id) && (
                  <DraftEditor staging={staging} production={production} key={workspace} held={held} website={website} />
                )}
              </div>
              {held.can.launchSite && (
                <footer className={styles.targets}>
                  <small>Deployment targets</small>
                  <DeploymentLink held={held} id={website.id} target="staging" enabled={staging} />
                  <DeploymentLink held={held} id={website.id} target="production" enabled={production} />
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
