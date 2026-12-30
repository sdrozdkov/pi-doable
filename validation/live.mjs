import { expectForbidden, fixtureActor } from './navigation.mjs'
// Run via live.sh with a disposable Compose directory containing key and starter/.
import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createServer } from 'node:tls'
import { createServer as tcp, connect } from 'node:net'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
const api = (file) =>
  import(pathToFileURL(join(process.env.ROAM_ROOT, 'dist/src/api/v1', file + '.js')))
const { TEST_MODEL_PROVIDER, testModelProvider, callAnswer, testServer, thingsStore, owner, targetPath } = await api('testing')
// Code Mode only shows images explicitly emitted by a script. Keep the same
// evidence path in the scripted model as in a real Website session.
const websiteTurn = code => callAnswer('codemode', { code: `// @options: {"timeout_ms": 240000}
  function show({verification, ...receipt}) {
    if (verification) {
      const {captures, ...report} = verification
      text(report)
      for (const {images, ...view} of captures) {
        text(view)
        for (const block of images) image(block)
      }
    }
    return receipt
  }
  ${code}` })
const {
  BACKGROUND_CONTEXT: ctx,
  defineFacet,
  Workspace,
  callerKeyOf,
  sessionOf,
} = await api('index')
const { Http, Things } = await api('server')
for (const name of Object.keys(process.env))
  if (name.startsWith('PI_DOABLE_')) delete process.env[name]
const root = process.argv[2],
  dir = mkdtempSync(join(tmpdir(), 'doable-'))
const attachments = ['attachments', 'design-session'].includes(process.env.GENERATION) && process.env.CATALOG === '1'
const iteration = ['iterate', 'stress', 'reconnect'].includes(process.env.GENERATION)
const designUpgrade = ['design-upgrade', 'padding-upgrade'].includes(process.env.GENERATION) && process.env.CATALOG === '1'
const generation = attachments || designUpgrade || ((iteration || ['source','1', 'edit','edit-selection', 'edit-limits', 'edit-gallery', 'edit-content', 'edit-cost', 'operations', 'bindings'].includes(process.env.GENERATION)) && process.env.CATALOG === '1')
if (attachments) {
  assert.equal(homedir(), process.env.DISPOSABLE_GENERATION_HOME)
  assert.equal(homedir(), process.env.HOME)
  assert(!process.env.PI_HOME && !process.env.PI_ROAM_HOME)
}
const discovery = process.env.WEBSITE_SESSIONS === 'discovery' && process.env.CATALOG === '1'
const websiteSessions = generation || ['1', 'rail'].includes(process.env.WEBSITE_SESSIONS) && process.env.CATALOG === '1'
const baseline = process.env.EDIT_BASELINE === '1'
const review = process.env.REVIEW_FLOW === '1'
const integrations = process.env.INTEGRATIONS === '1'
const drafts = ['1', 'apply'].includes(process.env.DRAFTS)
const design = process.env.DESIGN_FLOW === '1'
const catalog = process.env.CATALOG === '1'
const hero = join(root, 'starter/src/hero.en.json'),
  before = readFileSync(hero)
let server,
  browser,
  changed = false,
  stage = 'setup',
  piPort
const sockets = new Set(),
  listeners = []
async function listen(s) {
  s.listen(0, '127.0.0.1')
  await once(s, 'listening')
  return s.address().port
}
function ingress(port) {
  const s = createServer(
    { key: readFileSync(join(dir, 'key.pem')), cert: readFileSync(join(dir, 'cert.pem')) },
    (socket) => {
      const proxy = connect(port(), '127.0.0.1')
      sockets.add(socket)
      sockets.add(proxy)
      proxy.on('error', () => socket.destroy())
      socket.on('error', () => proxy.destroy())
      socket.pipe(proxy).pipe(socket)
    },
  )
  listeners.push(s)
  return listen(s)
}
scenario: try {
  execFileSync(
    'openssl',
    [
      'req',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-x509',
      '-days',
      '1',
      '-subj',
      '/CN=localhost',
      '-keyout',
      'key.pem',
      '-out',
      'cert.pem',
    ],
    { cwd: dir, stdio: 'ignore' },
  )
  const temp = tcp(),
    port = await listen(temp)
  temp.close()
  const origin = `https://${catalog ? 'shared.test' : '127.0.0.1'}:${await ingress(() => port)}`
  const host = `pi.test:${await ingress(() => piPort)}`,
    pi = `https://${host}`
  stage = 'testServer'
  const upgrade = catalog && process.env.UPGRADE_SMOKE === '1' ? await import('./upgrade.mjs') : null
  const previous = designUpgrade ? (await import('./upgrade.mjs')).previousVersion(dir, process.env.GENERATION) : upgrade?.previousVersion(dir)
  server = await testServer(
    {
      plugins: [previous?.plugin ?? resolve('../plugins/pi-doable'), ...(generation || process.env.WEBSITE_SESSIONS === 'rail' ? [TEST_MODEL_PROVIDER] : [])],
      facets: [
        {
          name: 'test.admission',
          facet: defineFacet((_, self) => self.contribute(Http, { hosts: [host] })),
        },
      ],
    },
    ctx,
  )
  piPort = server.port
  let store = await thingsStore(server.host, ctx),
    by = { kind: 'person', person: (await owner(server, ctx)).person }
  stage = 'project'
  const workspace = await store.makeWorkspace(
    {
      workspace: store.pi,
      kind: 'pi.coding.project',
      name: 'Team',
      input: { folder: server.home },
      by,
    },
    ctx,
  )
  Object.assign(process.env, {
    PI_DOABLE_PROJECT: workspace,
    ...(generation && process.env.CHROME_BIN && { PI_DOABLE_CHROME: process.env.CHROME_BIN }),
    ...(process.env.PUBLISH_FLOW === 'disabled' && { PI_DOABLE_STAGING: 'off' }),
    ...(['production', 'rollback'].includes(process.env.PUBLISH_FLOW) && {
      PI_DOABLE_PRODUCTION: 'local',
    }),
    PI_DOABLE_PI_ORIGIN: pi,
    PI_DOABLE_ORIGIN: origin,
    PI_DOABLE_PORT: String(port),
    ...((generation || drafts || upgrade) && {
      PI_DOABLE_DRAFT_ORIGIN: `https://drafts.test:${new URL(origin).port}`,
      PI_DOABLE_IDLE_SECONDS: iteration ? '40' : integrations || generation ? '120' : '16',
      ...(process.env.GENERATION === 'edit-limits' && {PI_DOABLE_EDIT_LIMIT:'2'}),
      PI_DOABLE_DRAFT_LIMIT: process.env.GENERATION === 'design-session' ? '3' : iteration || process.env.GENERATION === 'source' || process.env.GENERATION?.startsWith('edit') ? '2' : generation ? '1' : '2',
      PI_DOABLE_CPUS: '1',
    }),
    ...(!catalog && {
      PI_DOABLE_UPSTREAM: 'http://127.0.0.1:5174',
      PI_DOABLE_RELAY_KEY: readFileSync(join(root, 'key'), 'utf8').trim(),
    }),
  })
  let seedCove
  if (catalog) {
    const repo = join(dir, 'sites.git')
    execFileSync('git', ['init', '--bare', '-q', repo])
    const git = (...args) =>
      execFileSync('git', args, { cwd: repo, input: '', encoding: 'utf8' }).trim()
    const base = git(
      '-c',
      'user.name=Demo',
      '-c',
      'user.email=test@example.org',
      'commit-tree',
      git('mktree'),
      '-m',
      'base',
    )
    git('update-ref', 'HEAD', base)
    seedCove = () => {
      const cove = git('hash-object', '-w', resolve('fixtures/cove.json'))
      git('update-ref', 'refs/doable/designs/cove@1.0.0', cove)
    }
    if (discovery) seedCove()
    Object.assign(process.env, {
      ...(discovery && process.env.CAPTURE === '1' && {
        PI_DOABLE_CAPTURE: resolve('../renderer/render.mjs'),
        PI_DOABLE_CHROME: process.env.CHROME_BIN,
      }),
      PI_DOABLE_REPO: repo,
      PI_DOABLE_STARTER: previous?.starter ?? resolve(root, 'starter'),
    })
  }
  if (catalog && process.env.GENERATION === 'reconnect') {
    // Model the observed dev-server exit during a route change. Only this
    // disposable fixture is modified; no Docker control from generated code.
    const { cpSync } = await import('node:fs')
    const fixture = join(dir, 'interrupted-starter')
    cpSync(process.env.PI_DOABLE_STARTER, fixture, { recursive: true, filter: path => !path.endsWith('/node_modules') })
    const config = join(fixture, 'vite.config.ts')
    writeFileSync(config, readFileSync(config, 'utf8').replace('  plugins: [', `  plugins: [{
      name: 'synthetic-interruption',
      apply: 'serve',
      configureServer(server) {
        server.middlewares.use('/fixture-exit', (_, response) => {
          response.end('exiting')
          setTimeout(() => process.exit(1), 50)
        })
        server.watcher.on('add', file => {
          if (file.endsWith('/visit.tsx')) process.exit(1)
        })
      },
    },`))
    process.env.PI_DOABLE_STARTER = fixture
  }
  server = await server.restart(ctx)
  piPort = server.port
  store = await thingsStore(server.host, ctx)
  const restricted = []
  stage = 'Owner disables inherited device and tools'
  await server.host.root(
    async (c) => {
      const here = await c.get(Workspace, { workspace })
      // Optional synthetic attach replay only: keep testServer's native
      // machine default. No coding tools, no grants, no production provider.
      const hide = attachments ? ['pi.tools.coding'] : ['pi.environments.this-device', 'pi.tools.coding']
      for (const kind of hide) {
        let seed
        for (let i = 0; i < 100 && !seed; i++) {
          seed = (await store.placesIn(store.pi, ctx)).find((p) => p.kind === kind)
          if (!seed) await new Promise((r) => setTimeout(r, 25))
        }
        assert(seed)
        restricted.push(seed.thing)
        await here.hideThing({ thing: seed.thing, shown: false }, c)
      }
    },
    ctx,
    { principal: await owner(server, ctx) },
  )
  stage = 'session'
  const session = await store.makeWorkspace(
    { workspace, kind: 'pi.sessions.session', name: 'Review', input: { shared: true }, by },
    ctx,
  )
  const thing = await store.make(
    {
      workspace,
      kind: catalog ? 'doable.sites.catalog' : 'doable.sites.preview',
      name: upgrade ? 'Event team' : catalog ? 'Websites' : 'Shared starter',
      input: {},
      by,
    },
    ctx,
  )
  const path = targetPath([store.pi, workspace, session], {
    kind: 'thing',
    thing,
    workspace: session,
  })
  if (catalog && process.env.GENERATION === 'operations') {
    stage = 'Session draft operations'
    await (await import('./iteration-operations.mjs')).operations({ server, ctx, workspace, thing,
      principal: await owner(server, ctx), dir, listen, sessionOf })
    break scenario
  }
  if (designUpgrade) {
    stage = process.env.GENERATION
    const { upgradeDesign } = await import('./design-session.mjs')
    await upgradeDesign({ workspace, thing, ctx, previous, sessionOf, principal: await owner(server, ctx),
      server: () => server, restart: async () => {
        previous.update()
        process.env.PI_DOABLE_STARTER = resolve(root, 'starter')
        server = await server.restart(ctx)
        piPort = server.port
      },
    })
    break scenario
  }
  stage = 'browser'
  browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN,
    args: [
      '--no-proxy-server',
      '--host-resolver-rules=MAP pi.test 127.0.0.1, MAP *.shared.test 127.0.0.1, MAP *.drafts.test 127.0.0.1, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    ],
  })
  const previews = []
  let editorPage
  for (const [role, width] of discovery ? [['viewer', 375], ['editor', 1280]] : websiteSessions ? [['editor', 1280], [process.env.WEBSITE_SESSIONS === 'rail' ? 'viewer' : 'participant', 375]] : drafts
    ? [
        ['participant', 375],
        ['editor', 1280],
        ['viewer', 1280],
      ]
    : design
      ? [
          ['editor', 1280],
          ['participant', 375],
        ]
      : catalog
        ? [
            ['participant', 375],
            ['viewer', 1280],
          ]
        : [
            ['viewer', 1280],
            ['participant', 375],
          ]) {
    stage = `${role} invitation`
    const { link } = await store.createInvite({ workspace, role, by, caller: by }, ctx)
    const context = await browser.newContext({
      ignoreHTTPSErrors: true,
      viewport: { width, height: 812 },
      isMobile: width < 500,
      hasTouch: width < 500 || process.env.WEBSITE_SESSIONS === 'rail' || process.env.GENERATION === 'source',
    })
    context.setDefaultTimeout(websiteSessions || discovery ? 30000 : 7000)
    const page = await context.newPage()
    await page.goto(pi + '/_pi-roam/invite/#' + link)
    await page.locator('#name').fill(role)
    await page.locator('#join button').click()
    await page.waitForURL((url) => !url.pathname.includes('invite'))
    const member = (await store.persons(ctx)).find((p) => p.name === role)
    assert(member)
    fixtureActor(context, member.person)
    assert(
      (await store.rolesOf({ kind: 'person', person: member.person }, ctx)).some(
        (r) => r.at === workspace && r.role === role,
      ),
    )
    if (discovery) {
      const url = pi + targetPath([store.pi, workspace], { kind: 'thing', workspace, thing })
      const besideChat = id => pi + targetPath([store.pi, workspace, id],
        { kind: 'workspace', workspace: id }, { kind: 'app', app: 'pi.coding.app' }, ['~thing', thing])
      await (await import('./discovery.mjs')).discover({ sessionOf, page, role, url, member, server, ctx, workspace, thing, besideChat })
      continue
    }
    if (websiteSessions) {
      const url = pi + targetPath([store.pi, workspace], { kind: 'thing', workspace, thing })
      if (process.env.GENERATION === 'source') {
        const input = { heading:'North Studio', description:'Weekend workshops', cta:'Visit', assumptions:'Synthetic fixture', pages:[],
          source:{ app:`import hero from './hero.en.json'
            import copy from './content.en.json'
            import { ModelViewer } from './model-viewer'
            function buildModel(T: typeof import('three')) {
              return new T.Mesh(new T.TorusKnotGeometry(0.7,0.22,128,24), new T.MeshStandardMaterial({color:0xffaa55}))
            }
            export default function App(){return <main><h1>{hero.heading}</h1>
              <details><summary>Hours</summary>{copy.hours}</details>
              <section><ModelViewer create={buildModel} label={copy.model} fallback={<span>{copy.model}</span>} /></section>
            </main>}`,
            css:'main{padding:24px;background:#173549;color:white}section{height:clamp(240px,45vh,380px)}',
            copy:'{"hours":"Open daily","model":"Copper knot"}', design:'Navy and white' } }
        await testModelProvider(server, { workspace, name:'Faux', by, script:[
          websiteTurn(`
            const generated = await tools.doable__sites__catalog__generate(${JSON.stringify({catalog:thing,input})})
            const report = generated.verification
            if (report?.passed && report.checkpoint === generated.checkpoint &&
                [1440,390].every(width => report.captures.some(view => view.width === width &&
                  view.checks.includes('WebGL model rendered')))) store('verified',generated.checkpoint)
            return show(generated)
          `),
          // Script the post-review turn for this fixed synthetic model only.
          websiteTurn(`
            const checkpoint = load('verified')
            if (checkpoint) return tools.doable__sites__catalog__edit({catalog:${JSON.stringify(thing)},checkpoint})
          `),
          'Website request processed.',
        ] }, ctx)
        await page.goto(url)
        const rail = page.getByRole('navigation', { name:'Websites in Team' })
        await rail.getByRole('button', {name:'New website'}).click()
        const composer = page.getByRole('region',{name:'New website'})
        await composer.getByRole('textbox').fill('Build a website for North Studio')
        await composer.getByRole('button',{name:'Send',exact:true}).click()
        await page.getByText('Website request processed.',{exact:true}).waitFor({timeout:120000})
        await rail.getByText('Websites',{exact:true}).click()
        await rail.getByRole('button',{name:'North Studio · Draft'}).waitFor({timeout:8000})
        await rail.getByText('North Studio',{exact:true}).click()
        await rail.getByRole('button',{name:'Open website'}).click()
        const surface = page.getByRole('region',{name:'Website Edit'})
        await surface.getByRole('heading',{name:'North Studio'}).waitFor({timeout:8000})
        if (process.env.CAPTURE) await page.screenshot({path:`${process.env.CAPTURE}/studio.png`})
        await surface.getByRole('button',{name:'Run live'}).waitFor()
        assert.equal(await rail.getByRole('button',{name:/Show Edit|Preview session draft/}).count(),0)
        for (const width of [1280, 375]) {
          stage = `Live preview at ${width}px`
          if (width === 375) {
            await page.setViewportSize({ width, height:812 })
            await page.reload()
          }
          const activate = locator => width === 375 ? locator.tap() : locator.click()
          const button = name => surface.getByRole('button',{name,exact:true})
          await activate(button('Live preview'))
          await button('Interact').waitFor()
          const live = surface.frameLocator('iframe[title="Live website"]')
          const heading = live.getByRole('heading',{name:'North Studio',exact:true})
          const editor = surface.locator('textarea[aria-label="Edit selected text"]')
          const model = live.getByRole('img',{name:'Copper knot'}).and(live.locator('[data-model-state="ready"]'))
          await model.locator('canvas[data-engine^="three.js"]').waitFor()
          // Without switching modes, a site click must open the trusted native editor.
          await activate(heading)
          await editor.waitFor()
          assert.equal(await editor.inputValue(),'North Studio')
          if (process.env.CAPTURE) await page.screenshot({path:`${process.env.CAPTURE}/studio-select-${width}.png`})
          await page.keyboard.press('Escape')
          await editor.waitFor({state:'hidden'})
          if (width === 1280) {
            await live.owner().focus()
            await page.keyboard.press('ArrowDown')
            await page.keyboard.press('Enter')
            await editor.waitFor()
            assert.equal(await editor.inputValue(),'North Studio')
            await page.keyboard.press('Escape')
            await editor.waitFor({state:'hidden'})
            console.log('PASS live iframe keyboard: ArrowDown → Enter selects heading → Escape')
          }
          // The renderer's canvas ignores pointer events; pick its visible host.
          await activate(model)
          const prompt = surface.getByRole('dialog',{name:'Ask Pi'})
          await prompt.waitFor()
          if (process.env.CAPTURE) await page.screenshot({path:`${process.env.CAPTURE}/studio-model-${width}.png`})
          await page.keyboard.press('Escape')
          await prompt.waitFor({state:'hidden'})
          await activate(button('Interact'))
          await button('Select elements').waitFor()
          await activate(live.locator('summary'))
          await live.locator('details[open]').waitFor()
          assert.equal(await editor.isVisible(),false)
          if (process.env.CAPTURE) await page.screenshot({path:`${process.env.CAPTURE}/studio-interact-${width}.png`})
          console.log(`PASS ${stage}: default selection → native text editor → Escape → Three.js model prompt → Escape → interact`)
          if (width === 375) {
            stage = 'Live preview text save'
            await activate(button('Select elements'))
            await activate(heading)
            await editor.fill('North Studio Workshops')
            await activate(button('Save text edit'))
            await editor.waitFor({state:'hidden',timeout:120000})
            await live.getByRole('heading',{name:'North Studio Workshops',exact:true}).waitFor()
            await model.waitFor()
            if (process.env.CAPTURE) await page.screenshot({path:`${process.env.CAPTURE}/studio-saved-${width}.png`})
            console.log(`PASS ${stage}: updated heading in live website`)
          }
        }
        break
      }
      if (generation) {
        if (role === 'editor') { editorPage = page; continue }
        const editor = (await store.persons(ctx)).find(p => p.name === 'editor')
        await (await import('./generation.mjs')).generateFlow({ widgetURL: (workspaceId,widget) => pi + targetPath([store.pi,workspace,workspaceId],{kind:'thing',workspace:workspaceId,thing:widget}), editor, editorPage, page, catalogUrl: url, urlFor: id => pi + targetPath([store.pi, workspace, id], { kind: 'workspace', workspace: id }), member, workspace, thing, ctx, sessionOf,
          designTurn: (name, code, answer) => testModelProvider(server, { workspace, name, by,
            script: [websiteTurn(`const catalog = ${JSON.stringify(thing)}; return show(await (async () => {${code}})())`), answer],
          }, ctx),
          script: (input, name = 'Faux') => testModelProvider(server, { workspace, name, by, script: [
            ...(input.designSystem ? [callAnswer('codemode', {
              code: `return tools.doable__sites__catalog__creation_guidance(${JSON.stringify({ catalog: thing, pin: input.designSystem })})`,
            })] : []),
            callAnswer('codemode', { code: `return tools.doable__sites__catalog__current(${JSON.stringify({ catalog: thing })})` }),
            websiteTurn(`
              const result = await tools.doable__sites__catalog__generate(${JSON.stringify({ catalog: thing, input })})
              ${['edit','edit-selection'].includes(process.env.GENERATION) ? 'if(result.verification?.passed && result.edit?.created) await tools.pi__things__workspace__open({thing:result.edit.pane})' : ''}
              return show(result)
            `),
            input.designSystem ? 'Waitlist draft checked.' : 'Conference draft checked.',
            ...(process.env.GENERATION === 'edit-selection' ? [websiteTurn(`
              const catalog = ${JSON.stringify(thing)}
              const {id,checkpoint:base} = await tools.doable__sites__catalog__current({catalog})
              const {input} = await tools.doable__sites__catalog__resume({catalog,id,base})
              const card = input.home.find(section => section.id === 'tracks')?.items.find(item=>item.id === 'sources')
              if (!card) throw Error('Target no longer exists')
              card.text = 'Trace highland springs with a field guide.'
              return show(await tools.doable__sites__catalog__revise({catalog,id,base,input,request:'headwaters-card',summary:'Updated the Headwaters card.'}))
            `), 'Headwaters edit checked.'] : process.env.GENERATION === 'edit' ? [] : [websiteTurn(`
              const result = await tools.doable__sites__catalog__generate(${JSON.stringify({ catalog: thing, input })})
              return 'Retried checkpoint: ' + show(result).checkpoint
            `),
            'Retry checked.']),
            websiteTurn(`
              const catalog = ${JSON.stringify(thing)}
              const {id, checkpoint: base} = await tools.doable__sites__catalog__current({catalog})
              const {input} = await tools.doable__sites__catalog__resume({catalog,id,base})
              input.heading = 'River Week'
              input.composition = 'stack'
              input.pages.push({slug:'visit',title:'Visit',sections:[{id:'arrival',kind:'faq',heading:'Getting here',items:[{id:'bus',title:'By bus',text:'Take the blue line.'}]}]})
              return show(await tools.doable__sites__catalog__revise({catalog,id,base,input,request:'visit-route',summary:'Added travel FAQ, stacked hero and changed headline.'}))
            `),
            'Travel edit checked.',
            websiteTurn(`
              const catalog = ${JSON.stringify(thing)}
              const {id, checkpoint: base} = await tools.doable__sites__catalog__current({catalog})
              const {history} = await tools.doable__sites__catalog__resume({catalog,id,base})
              const restore = () => tools.doable__sites__catalog__restore({catalog,id,base,request:'bring-back',restore:history[0].checkpoint})
              const saved = show(await restore())
              ${process.env.GENERATION === 'edit' ? `
                if (saved.retryPreview === true && saved.previewProblem && saved.edit?.widget) {
                  const replay = show(await restore())
                  if (replay.retryPreview === true && replay.previewProblem === saved.previewProblem && replay.edit?.widget === saved.edit.widget && replay.checkpoint === saved.checkpoint)
                    return 'Independent Edit on both attempts: ' + saved.previewProblem
                }` : ''}
              return saved
            `),
            'Restore checked.',
            ...(process.env.GENERATION === 'edit' ? [
              callAnswer('codemode', { code: `return tools.doable__sites__catalog__edit({catalog:${JSON.stringify(thing)}})` }),
              'Snapshot retried.',
              callAnswer('codemode', {code:`
              const result = await tools.doable__sites__catalog__edit({catalog:${JSON.stringify(thing)}})
              return tools.pi__things__workspace__open({thing:result.pane})
            `}), 'Open checked.',
              callAnswer('codemode', {code:`
                const result = await tools.doable__sites__catalog__edit({catalog:${JSON.stringify(thing)}})
                return tools.pi__things__workspace__open({thing:result.pane})
              `}), 'Shared open checked.'] : []),
            websiteTurn(`
              const catalog = ${JSON.stringify(thing)}
              const {id, sharedBase} = await tools.doable__sites__catalog__current({catalog})
              const {history} = await tools.doable__sites__catalog__resume({catalog,id,base:sharedBase})
              const {base,request,summary} = history.at(-1)
              const input = {...${JSON.stringify(input)},previewTests:true}
              const result = await tools.doable__sites__catalog__revise({catalog,id,base,request,summary,input})
              if (result.superseded && !result.edit && !result.retryPreview && !result.previewProblem)
                return 'Shared replay refreshed: ' + result.checkpoint
              return show(result)
            `),
            'Recovery checked.',
          ] }, ctx),
          relocate: async (session, check) => {
            // Keep the same direct inheritance and native worker ticks, but
            // move both items to an unrelated disposable parent.
            const to = await store.makeWorkspace({ workspace: store.pi, kind: 'pi.coding.project',
              name: 'Other', input: { folder: server.home }, by }, ctx)
            await store.moveWorkspace({ parent: workspace, workspace: session, to, caller: by }, ctx)
            await store.move({ workspace: to, from: workspace, thing, caller: by }, ctx)
            try {
              await check()
            } finally {
              await store.move({ workspace, from: to, thing, caller: by }, ctx)
              await store.moveWorkspace({ parent: to, workspace: session, to: workspace, caller: by }, ctx)
            }
          },
          workerAccess: (id, enabled) => {
            const party = { kind: 'agent', session: sessionOf(id) }
            return enabled
              ? store.unsetRole({ workspace, thing, party, caller: by }, ctx)
              : store.setRole({ workspace, thing, party, role: 'none', source: { kind: 'manual' }, by }, ctx)
          },
          changeRole: role => store.setRole({ workspace, party: { kind: 'person', person: member.person },
            role, source: by, by, caller: by }, ctx),
          server: () => server, restart: async () => {
            server = await server.restart(ctx)
            piPort = server.port
            store = await thingsStore(server.host, ctx)
          } })
        break
      }
      if (process.env.WEBSITE_SESSIONS === 'rail') {
        if (role === 'editor') await testModelProvider(server, { workspace, name: 'Faux', by, script: [
          callAnswer('codemode', { code: `const state = await tools.doable__sites__catalog__current({catalog:${JSON.stringify(thing)}}); if (!state.creating) throw Error('Expected creation session'); return state.creating` }),
          'Workshop request received.',
        ] }, ctx)
        await (await import('./rail.mjs')).railFlow({ seedCove, page, url, role, member, server, ctx, workspace, thing, store, by,
          visibility: async (session, shown) => server.host.root(async c => {
            const place = await c.get(Workspace, { workspace: session })
            await place.hideThing({ thing, shown }, c)
          }, ctx, { principal: await owner(server, ctx) }),
        })
        continue
      }
      const flow = await import('./sessions.mjs')
      if (role === 'participant') {
        const editor = (await store.persons(ctx)).find((p) => p.name === 'editor')
        await flow.collaboration({ sessionOf, page, url, member, editor, server, workspace, thing, ctx, Workspace, store, by })
        continue
      }
      await flow.websiteSessions({ page, url, renameFirst: async () => {
        const { Catalog } = await import('../plugins/pi-doable/contract.ts')
        await server.host.root(async c => {
          const ref = await c.get(Catalog.contract, { workspace, thing })
          const [first] = await ref.websiteSessions(c)
          await (await c.get(Workspace, { workspace: first.session })).setName({ name:'First concept' }, c)
        }, ctx, { principal: { kind:'person', person:member.person } })
      }, restart: async () => {
        server = await server.restart(ctx)
        piPort = server.port
        store = await thingsStore(server.host, ctx)
      } })
      continue
    }
    stage = `${role} restricted session`
    await server.host.root(async (c) => {
      const things = await c.get(Things, {})
      for (const principal of [
        { kind: 'person', person: member.person },
        { kind: 'agent', session: sessionOf(session) },
      ]) {
        const callerKey = callerKeyOf(principal)
        for (const capability of restricted) {
          const access = await things.answerOf(
            { workspace: session, thing: capability, callerKey },
            ctx,
          )
          assert(!access?.ticks.some((tick) => ['work', 'use', 'read'].includes(tick)))
        }
      }
    }, ctx)
    stage = `${role} prepare`
    if (upgrade) {
      const url = pi + path
      if (role === 'participant') {
        await page.goto(url)
        await page.getByRole('heading', { name: 'Landing sites', exact: true }).waitFor()
        await upgrade.seed({ server, ctx, session, thing, person: member.person, previous })
        await page.goto('about:blank')
        previous.update()
        process.env.PI_DOABLE_STARTER = resolve(root, 'starter')
        server = await server.restart(ctx)
        piPort = server.port
        store = await thingsStore(server.host, ctx)
      }
      await upgrade.reopen({ page, context, role, url })
      continue
    }
    if (drafts || review) {
      previews.push({ role, width, context, page, person: member.person })
      continue
    }
    if (catalog) {
      const fresh = await store.makeWorkspace(
        { workspace, kind: 'pi.sessions.session', name: 'Campaigns', input: { shared: true }, by },
        ctx,
      )
      if (!design) {
        const { Catalog } = await import('../plugins/pi-doable/contract.ts')
        await server.host.root(
          async (c) => {
            const ref = await c.get(Catalog.contract, { workspace: fresh, thing })
            assert.equal(ref.create, undefined)
            if (role === 'viewer') {
              assert.equal((await ref.select({ name: 'Open Studio' }, c)).id, 'open-studio')
            }
          },
          ctx,
          { principal: { kind: 'worker', session: sessionOf(fresh) } },
        )
      }
      const url = targetPath([store.pi, workspace, fresh], {
        kind: 'thing',
        thing,
        workspace: fresh,
      })
      const preview = await (
        await (design ? import('./design.mjs') : import('./catalog.mjs'))
      ).catalogFlow({ page, context, width, pi, path: url, origin, role })
      await store.unsetRole(
        { workspace, party: { kind: 'person', person: member.person }, caller: by },
        ctx,
      )
      await expectForbidden(preview, preview.url(), () => preview.reload())
      continue
    }
    await page.goto(pi + path)
    await page.getByRole('button', { name: 'Prepare preview' }).click()
    stage = `${role} launch`
    const open = page.getByRole('link', { name: 'Open preview in new tab' })
    await open.waitFor()
    console.log(role, 'invited and prepared')
    assert.equal((await context.request.get(origin)).status(), 403)
    const [preview] = await Promise.all([context.waitForEvent('page'), open.click()])
    stage = `${role} starter`
    const ws = await preview.waitForEvent('websocket')
    await preview.getByRole('heading', { name: JSON.parse(before).heading }).waitFor()
    await preview.getByText(/first draft of your website/).waitFor()
    await preview.waitForLoadState('networkidle')
    assert(await preview.evaluate(() => window.opener === null))
    assert.equal(preview.url(), origin + '/')
    assert(ws.url().startsWith(origin.replace('https', 'wss') + '/'))
    if (baseline) {
      const { geometry } = await import('./edit-geometry.mjs')
      const rows = { '/': await geometry(preview) }
      await preview.goto(origin + '/details', { waitUntil: 'networkidle' })
      await preview.getByRole('heading', { name: 'Who it’s for' }).waitFor()
      rows['/details'] = await geometry(preview)
      writeFileSync(join(root, 'baseline.json'), JSON.stringify(rows))
      break
    }
    previews.push({ preview, ws, person: member.person })
  }
  if (review) {
    stage = 'revision review'
    await (
      await import('./review.mjs')
    ).reviewFlow({
      previews,
      server,
      store,
      pi,
      path,
      session,
      thing,
      ctx,
      workspace,
      by,
      sessionOf,
      sessions: await import(
        pathToFileURL(join(process.env.ROAM_ROOT, 'dist/plugins/sessions/contract.js'))
      ),
    })
  }
  if (drafts) {
    stage = 'session drafts'
    const flow = process.env.DRAFTS === 'apply' ? './apply.mjs' : process.env.PUBLISH_FLOW === 'rollback'
      ? './rollback.mjs'
      : process.env.PUBLISH_FLOW === 'production'
        ? './production.mjs'
        : ['1', 'bindings', 'identity'].includes(process.env.PUBLISH_FLOW)
          ? './publish.mjs'
          : integrations ? './integrations.mjs' : './drafts.mjs'
    await (await import(flow)).draftFlow({
      fixtureRoot: dir,
      previews,
      listen,
      listeners,
      server,
      store,
      by,
      workspace,
      thing,
      pi,
      ctx,
      targetPath,
      sessionOf,
      restart: async () => {
        server = await server.restart(ctx)
        piPort = server.port
        return server
      },
    })
  }
  if (!catalog && !baseline) {
    stage = 'edit'
    const [desktop, mobile] = previews
    await desktop.preview.getByRole('link', { name: 'Find out more' }).click()
    await desktop.preview.getByRole('heading', { name: 'Who it’s for' }).waitFor()
    for (const entry of previews) {
      entry.route = entry.preview.url()
      entry.scroll = await entry.preview.evaluate(() => {
        window.scrollTo(0, 80)
        return window.scrollY
      })
    }
    assert(previews.some(({ scroll }) => scroll > 0))
    changed = true
    writeFileSync(hero, JSON.stringify({
      ...JSON.parse(before), heading: 'Changed in session', audience: 'Live edit on details',
    }))
    await mobile.preview.getByRole('heading', { name: 'Changed in session' }).waitFor()
    await desktop.preview.getByText('Live edit on details').waitFor()
    for (const { preview, route, scroll } of previews) {
      assert.equal(preview.url(), route)
      const position = await preview.evaluate(() => window.scrollY)
      assert.equal(position, scroll)
    }
    console.log('PASS route and scroll retained on hot reload')
    stage = 'revocation'
    for (const { preview, person, ws } of previews) {
      assert(!ws.isClosed())
      const closed = ws.waitForEvent('close', { timeout: 5000 })
      await store.unsetRole({ workspace, party: { kind: 'person', person }, caller: by }, ctx)
      await closed
      await expectForbidden(preview, preview.url(), () => preview.reload())
    }
    console.log('PASS: anonymous denial, both launches, edit, socket and HTTP revocation')
  }
} catch (err) {
  if (discovery || websiteSessions || process.env.DRAFTS === 'apply') console.error(err.stack?.split('\n').filter(line => !line.includes('https:')).join('\n'))
  console.error(stage, err.name, err.code ?? 'failed')
  process.exitCode = 1
} finally {
  if (changed) writeFileSync(hero, before)
  await browser?.close()
  for (const s of sockets) s.destroy()
  for (const s of listeners) s.close()
  await server?.close(ctx)
  rmSync(dir, { recursive: true, force: true })
}
