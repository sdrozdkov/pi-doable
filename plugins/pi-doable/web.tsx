import { useLeaveGuard } from './leave-guard.ts'
import { matchesWebsite } from './search.ts'
import { WebsiteSummary } from './discovery.tsx'
import { CodingRailSections } from '@earendil-works/pi-roam/v1/web/coding'
import { composerPart } from '@earendil-works/pi-roam/v1/web/transcript'
import { refreshWebsites, WebsiteRail, SessionDisclosure, SessionHint, useWebsiteSessions, SessionButtons } from './session-navigation.tsx'
import { DeploymentLink } from './publish-ui.tsx'
import { ReviewPanel } from './review-panel.tsx'
import { PreviewLink, startPreviewRequest, type PreparedPreview } from './preview-link.tsx'
import { DraftEditor } from './draft-editor.tsx'
import { DesignManager, DesignPicker, Adoption } from './design-ui.tsx'
import { Catalog, CatalogView, type SessionInfo, type Card, type Design, type Brief } from './contract.ts'
import styles from './catalog.module.css'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { defineFacet, type Static, Translations } from '@earendil-works/pi-roam/v1'
import {
  AddIcon,
  Menu,
  MoreHorizIcon,
  ErrorLine,
  thingPage,
  type ThingViewProps,
  useAction,
  useMessages,
} from '@earendil-works/pi-roam/v1/web'
import { messages, Preview, PreviewView } from './contract.ts'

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

function Library({ held, workspace }: ThingViewProps<typeof Catalog, []>) {
  const action = useAction(held)
  const browse = held.can.browse
  const create = held.can.createSite
  const [session, setSession] = useState<Static<typeof SessionInfo>>()
  const project = session?.project
  const navigation = useWebsiteSessions(held, project)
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
  const [proposal, propose] = useState<Static<typeof Brief>>()
  const [editing, edit] = useState(false)
  const [briefDirty, setBriefDirty] = useState(false)
  useLeaveGuard('brief', editing && !!create && briefDirty)
  async function load() {
    if (!browse) return
    rename(undefined)
    setState('loading')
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
      if (create) {
        const pending = await action.run((ctx) => create.pending(ctx))
        if (pending.kind === 'done' && pending.value[0]) {
          propose(pending.value[0])
          edit(true)
        }
      }
      const chosen = await action.run((ctx) => browse.focus(ctx))
      if (chosen.kind === 'done' && result.value.some((s) => s.id === chosen.value && (!s.archived || info.kind === 'done' && info.value.id === s.id)))
        openWebsite(chosen.value)
      setState('ready')
    } else setState('failed')
  }
  useEffect(() => {
    void load()
  }, [!!browse])
  if (!browse) return null
  const selected = cards.find((s) => !s.archived && s.id === session?.selected)
  const creating = editing && !!create
  const visible = cards.filter(site => !!site.archived === archived)
  const filtered = visible.filter(matchesWebsite(query))
  const initialPin = proposal?.designSystem || 'starter@1.0.0'
  const alternatives = [...new Set([...recent, ...cards.map(site => site.id)])]
    .filter(id => id !== current && cards.some(site => site.id === id && !site.archived)).slice(0, 6)
  return (
    <section className={styles.library}>
      <div className={styles.row}>
        <h1>Websites</h1>
        {navigation.canStart && (
          <button className={styles.primary} disabled={navigation.pending} onClick={() => navigation.start()}>
            New website
          </button>
        )}
        {create && session && !session.id && (
          <button
            className={styles.primary}
            onClick={() => {
              propose(undefined)
              setBriefDirty(false)
              edit(!editing)
            }}
          >
            {editing ? 'Cancel' : 'Create from brief'}
          </button>
        )}
      </div>
      {navigation.canStart && <small><SessionDisclosure /></small>}
      <ErrorLine text={navigation.error} />
      {creating ? (
        <form
          onChange={e => {
            const initial = { ...proposal, designSystem: initialPin }
            // FormData still omits the disabled custom Brand while switching back to Starter.
            setBriefDirty(Array.from(e.currentTarget.elements).some(field =>
              (field instanceof HTMLInputElement ||
                field instanceof HTMLTextAreaElement ||
                field instanceof HTMLSelectElement) &&
              field.value !== (initial[field.name as keyof typeof initial] ?? '')
            ))
          }}
          onSubmit={async (e) => {
            e.preventDefault()
            const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>
            const result = await action.run((ctx) =>
              create.create({ ...data, name: data.name!, goal: data.goal! }, ctx),
            )
            if (result.kind === 'done') {
              refreshWebsites()
              // Creation advances the Shared revision. Replace cards as on Refresh
              // so mounted draft editors recheck the head without losing copy.
              setCards((old) => [result.value, ...old.map((card) => ({ ...card }))])
              setBriefDirty(false)
              edit(false)
              if (session?.creating) {
                setSession({ project: session.project, creating: false, ...result.value })
              }
              search('')
              openWebsite(result.value.id)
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
          <DesignPicker designs={designs} proposal={proposal} initialPin={initialPin} />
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
          {selected && (
            <details key={selected.id} className={styles.sessions} onToggle={navigation.onToggle}>
              <summary>View {selected.name} · {selected.id} sessions</summary>
              <SessionButtons navigation={navigation} id={selected.id} />
            </details>
          )}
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
              placeholder="Search by name, brand or ID"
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
                {navigation.canStart && <Menu.Item disabled={navigation.pending} onClick={() => navigation.start()}>New website</Menu.Item>}
                <Menu.Item onClick={showResults}>All websites</Menu.Item>
              </Menu.Popup></Menu.Positioner></Menu.Portal>
            </Menu.Root>
            <button onClick={showResults}>All websites</button>
          </div> : <>
            <div className={styles.row}>
              <span role="status">
                {state !== 'ready' ? null : filtered.length
                  ? `${filtered.length} of ${visible.length} ${visible.length === 1 ? 'website' : 'websites'}`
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
      )}
      {cards.length > 0 && (
        <div hidden={creating}>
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
