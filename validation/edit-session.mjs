import { checkDisclosure, options } from './session-options.mjs'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
const contract = (name) =>
  import(pathToFileURL(join(process.env.ROAM_ROOT, 'dist/plugins', name, 'contract.js')))

export async function widgetVersions({ session, widget, worker, server, ctx }, expected = 3) {
  const { WidgetKind } = await contract('html-widgets')
  await server().host.root(
    async (c) => {
      const ref = await c.get(WidgetKind.contract, { workspace: session, thing: widget })
      assert.equal(ref.newest.value.version, expected, 'unexpected Widget history length')
      let bytes = 0
      for (let version = 1; version <= expected; version++) {
        const { html } = await ref.readVersion({ version }, c)
        bytes += Buffer.byteLength(html)
        assert.equal(html.match(/<script>/g)?.length, 1)
        assert.doesNotMatch(html, /pi\.send|https?:|<form|href=|\b(?:src|onload)=/i)
        console.log('PASS Widget history version, bytes, retained', version, Buffer.byteLength(html), bytes)
      }
    },
    ctx,
    { principal: worker(session) },
  )
}

export async function history({ session, widget, worker, server, ctx, maker }) {
  await widgetVersions({session, widget, worker, server, ctx})
  const transcript = await conversation({ session, worker, server, ctx, maker })
  assert.ok(!transcript.includes('pi.html-widgets.send'))
  assert.ok(/Independent Edit on both attempts: Checkpoint saved.*Preview refresh failed.*Retry/.test(transcript))
  console.log('PASS failed Preview refresh and failed replay reported with same Edit and checkpoint')
}

export async function conversation({ session, worker, server, ctx, maker }) {
  const { AgentConversation, ROOT_MAIN } = await contract('sessions')
  return server().host.root(
    async (c) => {
      const ref = await c.get(AgentConversation, {
        session: worker(session).session,
        conversation: ROOT_MAIN,
      })
      return JSON.stringify(await ref.entries({ limit: 100 }, c))
    },
    ctx,
    { principal: maker },
  )
}

export async function editSession({
  start,
  worker,
  call,
  maker,
  workspace,
  river,
  widgetURL,
  page,
  editorPage,
  urlFor,
}) {
  const design = JSON.parse(readFileSync('fixtures/cove.json', 'utf8'))
  design.tokens.font = { woff2: 'dot', fallback: 'serif' }
  design.originals.dot = 'data:font/woff2;base64,' + readFileSync('fixtures/dot.woff2').toString('base64')
  await call(workspace, 'publishDesign', { reviewedRights: true, source: JSON.stringify(design) }, maker)
  const second = await start()
  const generate = (input) => call(second, 'generateSession', input, worker(second))
  const branded = { ...river, designSystem: design.pin, signup: { label: 'Email', confirmation: 'Done' } }
  await generate(branded)
  const result = await call(second, 'editSession', {}, worker(second))
  assert.ok(result.widget, 'branded signup Edit unavailable')
  await page.goto(widgetURL(second, result.widget))
  const frame = page.frameLocator('[data-html-widgets-view] iframe')
  await frame.getByText('Email').waitFor()
  assert.equal(await frame.locator('form,input,button[type=submit],a[href]').count(), 0)
  assert.equal(
    await frame.locator('main').evaluate((el) => getComputedStyle(el).backgroundColor),
    'rgb(244, 234, 219)',
  )
  await frame.getByRole('button', { name: '390' }).tap()
  assert.equal(await frame.locator('main').evaluate((el) => el.offsetWidth), 390)
  await capture(page, 'touch')
  await editorPage.goto(urlFor(second))
  await options(editorPage)
  await editorPage.getByRole('button', { name: 'Preview session draft', exact: true }).waitFor()
  await editorPage.getByRole('button',{name:'Show Edit',exact:true}).click()
  const current = editorPage.getByRole('region',{name:'Website Edit'})
  await current.getByText('Email',{exact:true}).waitFor()
  assert.equal(await current.locator('form,input,button[type=submit],a[href]').count(),0)
  assert.equal(await current.locator('main').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(244, 234, 219)')
  await options(editorPage)
  await compare({ page: editorPage, frame:current, paths: ['/'], heading: 'River Assembly' })
  console.log('PASS branded touch snapshot and native Edit match Preview without activating forms or navigation')
}

export async function capture(page, name) {
  if (process.env.REDESIGN_EVIDENCE !== '18') return
  const clip = await page.locator('[data-html-widgets-view]').boundingBox()
  assert.ok(clip)
  await page.screenshot({ path: `../evidence/18/${name}.png`, clip, animations: 'disabled' })
}

async function geometry(view) {
  return view.locator('main').evaluate(async (main) => {
    await Promise.race([
      document.fonts.ready,
      new Promise((_, reject) => setTimeout(() => reject(Error('Fonts did not settle')), 10000)),
    ])
    if (Array.from(document.fonts).some(face => face.status === 'error')) throw Error('Font unavailable')
    const selectors = ['h1', 'nav', 'p', '.brand-action', 'article', 'svg', 'li', 'h2']
    return selectors.map((selector) => {
      const item = main.querySelector(selector)
      if (!item) return null
      const style = getComputedStyle(item)
      return [
        selector,
        item.textContent,
        item.offsetLeft,
        item.offsetTop,
        item.offsetWidth,
        item.offsetHeight,
        style.fontFamily.replace(/DoableEditFont\d+/g,'BrandFont'),
        style.color,
        style.backgroundColor,
      ]
    })
  })
}

export async function theme({server, ctx, maker}, tab, frame) {
  const { MyPreferences } = await contract('preferences')
  const before = await geometry(frame)
  await server().host.root(async c => {
    const ref = await c.get(MyPreferences, {key: 'pi.chrome.theme'})
    await ref.set({version:1, value:'dark'}, c)
  }, ctx, {principal:maker})
  await tab.locator('html[data-color-scheme="dark"]').waitFor({timeout:5000})
  assert.ok(await tab.locator('[data-html-widgets-older]').isVisible())
  assert.ok(await frame.getByRole('button',{name:'Fit'}).isVisible())
  assert.ok(await frame.getByLabel('Route').isVisible())
  assert.deepEqual(await geometry(frame), before)
  console.log('PASS native Pi Dark preference, controls visible, unchanged site geometry and colors')
}

// Compare every illustration, not just the first visible card. Coordinates
// are relative to main; the gallery uses a wide pane (no fit scaling).
async function illustrations(view) {
  return view.locator('main').evaluate(main => {
    const origin = main.getBoundingClientRect()
    return [...main.querySelectorAll('article svg')].map(svg => {
      const { x, y, width, height } = svg.getBoundingClientRect()
      const { fill, transform } = getComputedStyle(svg)
      return [x - origin.x, y - origin.y, width, height, fill, transform,
        svg.getAttribute('viewBox'), [...svg.children].map(shape => [shape.localName,
          [...shape.attributes].map(a => [a.name, a.value]).sort()])]
    })
  })
}

async function compareGallery(frame, tab, galleryTab, width) {
  const expected = await illustrations(tab)
  assert.equal(expected.length, 200)
  assert.ok(expected.every(([, , w, h]) => w > 0 && h > 0))
  const actual = await illustrations(frame)
  assert.equal(actual.length, expected.length)
  expected.forEach((item, index) => assert.deepEqual(actual[index], item, `Illustration ${index}`))
  console.log('PASS 200 illustrations, first and last boxes', expected[0].slice(0,4), expected.at(-1).slice(0,4))
  if (process.env.REDESIGN_EVIDENCE !== '18-gallery' || process.env.GENERATION !== 'edit-gallery') return
  for (const [view, page, label] of [[frame, galleryTab, 'widget'], [tab, tab, 'preview']]) {
    await view.locator('main h2').first().evaluate(el => el.scrollIntoView({ block: 'start' }))
    const clip = label === 'widget' ? await page.locator('[data-html-widgets-view]').boundingBox() : undefined
    await page.screenshot({path:`../evidence/18/gallery-${label}-${width}.png`, clip, animations:'disabled'})
  }
}

export async function compare({ page, frame, paths, heading = 'River Week', galleryTab }) {
  await page.getByRole('button', { name: 'Preview session draft', exact: true }).click()
  const link = page.getByRole('link', { name: 'Open session draft in new tab', exact: true })
  await link.waitFor({ timeout: 60000 })
  const [tab] = await Promise.all([page.context().waitForEvent('page'), link.click()])
  await tab.getByRole('heading', { name: heading }).waitFor()
  for (const path of paths) {
    if (path !== '/') await tab.getByRole('link', { name: 'Agenda', exact: true }).click()
    await frame.getByLabel('Route').selectOption(path)
    await tab
      .locator('h1')
      .filter({ hasText: path === '/' ? heading : 'Agenda' })
      .waitFor()
    // The SSR heading can paint before Vite attaches the generated stylesheet.
    // Wait for the reset before measuring, never retry a geometry mismatch.
    await tab.waitForFunction(() => getComputedStyle(document.body).margin === '0px', null, {timeout:10000})
    for (const width of ['Fit', '390', '768']) {
      await frame.getByRole('button', { name: width }).click()
      const w = await frame.locator('main').evaluate((el) => el.offsetWidth)
      await tab.setViewportSize({ width: w, height: 900 })
      assert.deepEqual(await geometry(frame), await geometry(tab))
      if (galleryTab) {
        assert.ok(width === 'Fit' ? w > 864 : w === Number(width))
        await compareGallery(frame, tab, galleryTab, width)
      }
      if (process.env.REDESIGN_EVIDENCE === '24' && process.env.PUBLISH_FLOW === 'disabled' && width === '390' && path === '/')
        await tab.screenshot({ path: '../evidence/24/preview.png', animations: 'disabled' })
      console.log('PASS Preview geometry', path, width, w)
    }
  }
  await tab.close()
}

export async function limits({
  call,
  session,
  worker,
  river,
  widgetURL,
  page,
  editorPage,
  urlFor,
  workerAccess,
  current,
}) {
  const invoke = (method, input) => call(session, method, input, worker(session))
  const edit = (checkpoint) => invoke('editSession', { checkpoint })
  const sections = Array.from({ length: 20 }, (_, i) => ({
    id: 'row' + i,
    heading: 'Landscape',
    kind: 'cards',
    items: Array.from({ length: 20 }, (_, j) => ({ id: 'photo' + j, title: 'Plate', text: '&'.repeat(320) })),
  }))
  const pages = ['one', 'two', 'three'].map((slug) => ({ slug, title: slug, sections }))
  await invoke('generateSession', { ...river, home: sections, pages })
  const result = await edit()
  assert.equal(result.widget, undefined)
  assert.equal(result.retryEdit, true)
  assert.match(result.problem, /too large.*retry.*preview/i)
  console.log('PASS 1600 illustrations and escaped copy refused')
  for (const device of [editorPage,page]) {
    await device.goto(urlFor(session))
    await device.getByRole('textbox').waitFor()
    await checkDisclosure(device)
    const rail = await options(device)
    assert.equal(await rail.getByRole('button',{name:'Show Edit'}).count(),0)
    await rail.getByText(/Edit (?:snapshot|scene) too large.*Retry Edit/i).waitFor()
    await rail.getByText(/Ask Pi to Retry Edit for this saved Checkpoint/).waitFor()
    const share = rail.getByRole('button',{name:'Share first draft'})
    let confirmation
    device.once('dialog',async dialog=>{confirmation=dialog.message(); await dialog.dismiss()})
    await (device.viewportSize().width < 500 ? share.tap() : share.click())
    assert.match(confirmation,/checkpoint.*project.*not deploy/i)
    if (process.env.REDESIGN_EVIDENCE === '30')
      await device.screenshot({path:`../evidence/30/fallback-${device.viewportSize().width}.png`,animations:'disabled'})
    if (process.env.REDESIGN_EVIDENCE === '28') await device.screenshot({path:`../evidence/28/fallback-${device.viewportSize().width}.png`,animations:'disabled'})
    await rail.getByRole('button',{name:'Preview session draft'}).click()
    const [preview] = await Promise.all([device.context().waitForEvent('page',{timeout:60000}),
      rail.getByRole('link',{name:'Open session draft in new tab'}).click({timeout:60000})])
    await preview.getByRole('heading',{name:river.heading}).waitFor()
    await preview.close()
    console.log('PASS authenticated Preview after failed Edit',device.viewportSize().width)
  }
  const { id, checkpoint } = await current()
  const revise = async (base, heading) =>
    invoke('reviseSession', { id, base, request: heading, summary: 'Heading', input: { ...river, heading } })
  const first = await revise(checkpoint, 'Current')
  const [a, b] = await Promise.all([edit(first.checkpoint), edit(first.checkpoint)])
  assert.ok(a.widget && a.pane)
  assert.equal(a.pane,b.pane)
  assert.equal(a.widget, b.widget)
  await editorPage.getByRole('button',{name:'Show Edit'}).click()
  const pane = editorPage.getByRole('region',{name:'Website Edit'})
  await pane.getByRole('heading',{name:'Current',exact:true}).waitFor()
  await page.goto(widgetURL(session, a.widget))
  await page.locator('[data-html-widgets-view="1"]').waitFor()
  const frame = page.frameLocator('[data-html-widgets-view] iframe')
  await frame.getByText('Current').waitFor()
  await workerAccess(session, false)
  await assert.rejects(edit(first.checkpoint))
  await workerAccess(session, true)
  const middle = await revise(first.checkpoint, 'Intermediate')
  // Submit a second normal edit first. Its source lock covers validation;
  // the intermediate render starts before commit and must lose at commit.
  const update = revise(middle.checkpoint, 'Winner')
  await new Promise((resolve) => setTimeout(resolve, 800))
  const [winner, stale] = await Promise.allSettled([update, edit(middle.checkpoint)])
  assert.equal(winner.status, 'fulfilled')
  assert.equal(stale.status, 'rejected')
  await frame.getByText('Current').waitFor()
  await assert.rejects(edit(first.checkpoint))
  assert.equal((await edit(winner.value.checkpoint)).widget, a.widget)
  await frame.getByText('Winner').waitFor()
  await page.locator('[data-html-widgets-view="2"]').waitFor()
  console.log('PASS concurrent retry coalesced, revocation denied, superseded render discarded')
  const last = await revise(winner.value.checkpoint, 'Beyond limit')
  const capped = await edit(last.checkpoint)
  assert.match(capped.problem, /limit.*preview/i)
  assert.equal(capped.retryEdit, false)
  const guidance = pane.getByText(/Edit history limit reached.*Preview/i)
  await guidance.waitFor()
  await pane.locator('[data-html-widgets-view="2"] iframe').waitFor()
  assert.match(await guidance.innerText(), /Preview/)
  assert.doesNotMatch(await guidance.innerText(), /retry/i)
  assert.equal(await pane.getByRole('textbox').count(),0)
  assert.equal(await (await options(editorPage)).getByRole('button',{name:'Preview session draft'}).isEnabled(),true)
  await frame.getByText('Winner').waitFor()
  console.log('PASS retained limit leaves last snapshot and checkpoint saved')
}

// A disposable upstream adds unrelated copy, then unexpected styling. Neither
// belongs to the saved composition. No URLs or executable probes are used.
export async function boundary({
  call,
  start,
  session,
  worker,
  river,
  server,
  ctx,
  widgetURL,
  page,
  maker,
}) {
  const { cpSync, mkdtempSync, writeFileSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const root = process.env.PI_DOABLE_STARTER
  const dir = mkdtempSync(join(tmpdir(), 'edit-data-'))
  const invoke = (where, method, input) => call(where, method, input, worker(where))
  const show = () => invoke(session, 'editSession', {})
  const requests = []
  page.on('request', (r) => {
    if (!r.isNavigationRequest() && r.frame().parentFrame()) requests.push(r.resourceType())
  })
  await invoke(session, 'generateSession', river)
  try {
    cpSync(root, dir, { recursive: true, filter: (path) => !path.endsWith('/node_modules') })
    process.env.PI_DOABLE_STARTER = dir
    for (const rewrite of [
      "req.url.endsWith('?direct') ? body + ' '.repeat(524288) : body",
      "body.replace('</main>','<p>Unrelated fixture note</p></main>')",
      "req.url.endsWith('?direct') ? body + 'p { line-height: 3 }' : body",
    ]) {
      const relay = readFileSync(join(root, 'relay.mjs'), 'utf8').replace(
        '.pipe(res)',
        `;let body = ''; reply.setEncoding('utf8'); reply.on('data',chunk=>body+=chunk); reply.on('end',()=>res.end(${rewrite}))`,
      )
      writeFileSync(join(dir, 'relay.mjs'), relay)
      const result = await show()
      assert.equal(result.widget, undefined)
      assert.match(result.problem, /(unsupported|too large).*retry.*preview/i)
      assert.equal(result.retryEdit, true)
    }
  } finally {
    process.env.PI_DOABLE_STARTER = root
    rmSync(dir, { recursive: true, force: true })
  }
  const { widget } = await show()
  assert.ok(widget)
  await page.goto(widgetURL(session, widget))
  await page.locator('[data-html-widgets-view="1"]').waitFor()
  await page.frameLocator('iframe').getByRole('heading', { name: 'River Assembly' }).waitFor()
  assert.deepEqual(requests, [])
  console.log('PASS unsupported SSR text and unexpected CSS rejected before v1; retry succeeds')
  const other = await start()
  await call(other, 'generate', { ...river, heading: 'Separate notebook' })
  await assert.rejects(invoke(other, 'editSession', {}))
  await assert.rejects(call(session, 'editSession', {}, worker(other)))
  const { WidgetKind } = await contract('html-widgets')
  await server().host.root(
    async (c) => {
      const ref = await c.get(WidgetKind.contract, { workspace: session, thing: widget })
      await ref.writeVersion({ html: '<p>Independent version</p>' }, c)
    },
    ctx,
    { principal: maker },
  )
  const stopped = await show()
  assert.equal(stopped.widget, undefined)
  assert.match(stopped.problem, /replaced.*preview/i)
  assert.doesNotMatch(stopped.problem, /retry/i)
  assert.equal(stopped.retryEdit, false)
  await page.frameLocator('iframe').getByText('Independent version').waitFor()
  console.log('PASS Personal and foreign sessions denied; native replacement stops refresh')
}

// Measure complete public requests, including isolation, validation and Widget
// persistence. A round starts both requests before waiting for either result.
export async function cost({call,start,session,worker,river,server,ctx,page,editorPage,widgetURL}) {
  const { WidgetKind } = await contract('html-widgets')
  const drafts = []
  for (const [where, tab, name] of [[session, page, 'East'], [await start(), editorPage, 'West']]) {
    const invoke = (method, input) => call(where, method, input, worker(where))
    const input = {...river, heading: name}
    await invoke('generateSession', input)
    const {id, checkpoint} = await invoke('sessionInfo')
    const {widget} = await invoke('editSession', {checkpoint})
    assert.ok(widget)
    const size = version => server().host.root(async c => {
      const ref = await c.get(WidgetKind.contract, {workspace:where,thing:widget})
      return Buffer.byteLength((await ref.readVersion({version}, c)).html)
    }, ctx, {principal:worker(where)})
    await tab.setViewportSize({ width: 1440, height: 900 })
    await tab.goto(widgetURL(where, widget))
    drafts.push({tab, widget, invoke, input, id, base:checkpoint, name, size, retained:await size(1)})
  }
  assert.notEqual(drafts[0].widget, drafts[1].widget)
  for (const [i, kind] of ['copy','layout','copy','layout'].entries()) {
    const version = i + 2
    await Promise.all(drafts.map(async draft => {
      const {tab,widget,invoke,input,id,base,name,size} = draft
      if (kind === 'copy') input.heading = `${name} ${version}`
      else input.composition = input.composition === 'split' ? 'stack' : 'split'
      const started = Date.now()
      const {checkpoint} = await invoke('reviseSession', {id,base,input,request:`change-${i}`,summary:kind})
      const result = await invoke('editSession', {checkpoint})
      assert.equal(result.widget, widget, result.problem)
      const elapsed = Date.now() - started
      const view = tab.frameLocator(`[data-html-widgets-view="${version}"] iframe`)
      await view.getByRole('heading',{name:input.heading}).waitFor()
      await view.getByText(checkpoint.slice(0, 10), { exact: false }).waitFor()
      const display = await view.locator('main header').evaluate(el => getComputedStyle(el).display)
      assert.equal(display, input.composition === 'split' ? 'grid' : 'block')
      const bytes = await size(version)
      draft.retained += bytes
      draft.base = checkpoint
      console.log('PASS concurrent session, version, kind, ms, bytes, retained',name,version,kind,elapsed,bytes,draft.retained)
    }))
  }
}

export async function sharedOpen(fixture, widget, shared) {
  const {call,session,worker,current,workerAccess,maker,workspace,editorPage} = fixture
  const {id} = shared
  const open = where => call(where, 'editSession', {}, worker(where))
  await workerAccess(session, false)
  await assert.rejects(open(session))
  await workerAccess(session, true)
  assert.equal((await open(session)).widget, widget)
  await widgetVersions({...fixture,widget}, 3)
  await assert.rejects(call(session,'editScene',{pane:(await open(session)).pane,widget,version:3,checkpoint:shared.sharedBase}))
  assert.deepEqual(await current(), shared)
  const other = await call(workspace, 'startSession', {id}, maker)
  const {version,copy} = await call(other, 'draft', {id})
  await call(other, 'saveDraft', {id,version,copy:{...copy,heading:'Personal notebook'}})
  const fresh = await open(other)
  assert.ok(fresh.created && fresh.widget && fresh.widget !== widget)
  const tab = await editorPage.context().newPage()
  await tab.goto(fixture.widgetURL(other, fresh.widget))
  const frame = tab.frameLocator('iframe')
  const heading = frame.getByRole('heading',{name:'River Assembly'})
  await heading.waitFor()
  await frame.getByText(/Shared revision · read-only/).waitFor()
  assert.equal(await frame.getByRole('textbox').count(),0)
  await assert.rejects(call(other,'editScene',{pane:fresh.pane,widget:fresh.widget,version:1,checkpoint:shared.sharedBase}))
  assert.ok(await editorPage.getByText(/Read-only snapshot/).isVisible(), 'Missing clarification for reused version')
  const pane = editorPage.getByRole('region',{name:'Website Edit'})
  assert.equal(await pane.getByRole('textbox').count(),0)
  await tab.close()
  assert.equal((await call(other,'draft',{id})).copy.heading,'Personal notebook')
  assert.deepEqual(await current(), shared)
  console.log('PASS explicit shared open reuses v3; revoked and stale review denied; fresh Widget excludes Personal')

  // Deliberately advance shared source in another session, then request Edit
  // again. No revision in the original session should be necessary.
  const scope = {id,sessionDraft:false}
  const {candidate} = await call(other,'planApply',scope)
  await call(other,'confirmApply',{...scope,candidate})
  assert.equal((await open(session)).widget, widget)
  await editorPage.locator('[data-html-widgets-view="4"]').waitFor()
  await editorPage.frameLocator('[data-html-widgets-view] iframe').getByRole('heading',{name:'Personal notebook'}).waitFor()
  const after = await current()
  assert.equal(after.sharedBase,candidate)
  assert.equal(after.checkpoint,undefined)
  const view = editorPage.frameLocator('[data-html-widgets-view] iframe')
  assert.equal(await view.getByRole('textbox').count(),0)
  assert.equal(await view.getByRole('button',{name:/review|correct text/i}).count(),0)
  console.log('PASS changed Shared revision refreshes original Widget without a Session checkpoint')

  const base = after.sharedBase
  const { input } = await call(session, 'resumeSession', { id, base }, worker(session))
  input.heading = 'Session notebook'
  const { checkpoint } = await call(session, 'reviseSession', {
    id, base, input, request:'notebook', summary:'Rename the heading',
  }, worker(session))
  assert.equal((await call(session, 'editSession', { checkpoint }, worker(session))).widget, widget)
  await pane.getByRole('heading',{name:input.heading,exact:true}).getByText(input.heading,{exact:true}).click({position:{x:10,y:16}})
  const text = pane.getByRole('textbox',{name:'Edit Hero · Heading',exact:true})
  assert.equal(await text.inputValue(),input.heading)
  await text.press('Escape')
  assert.equal(await editorPage.getByText('Read-only snapshot',{exact:true}).count(),0)
  console.log('PASS shared-only snapshot transitions to current contextual Edit on the same Widget')
}

export async function gallery(fixture) {
  const {call, session, worker, river, widgetURL, editorPage, urlFor} = fixture
  const home = Array.from({ length: 10 }, (_, i) => ({
    kind: 'cards', id: 'basin' + i, heading: `Basin ${i + 1}`,
    items: Array.from({ length: 20 }, (_, j) => ({
      id: 'plate' + j, title: `Field plate ${i * 20 + j + 1}`, text: 'Mountain watershed survey.',
    })),
  }))
  await call(session, 'generateSession', { ...river, home }, worker(session))
  const started = Date.now()
  const {widget,problem} = await call(session, 'editSession', {}, worker(session))
  assert.ok(widget,problem)
  console.log('Gallery Edit ms', Date.now() - started)
  await widgetVersions({...fixture,widget}, 1)
  const tab = await editorPage.context().newPage()
  await tab.goto(widgetURL(session,widget))
  const frame = tab.frameLocator('[data-html-widgets-view] iframe')
  await frame.getByRole('heading',{name:'River Assembly'}).waitFor()
  assert.equal(await frame.locator('main svg').count(), 200)
  await editorPage.goto(urlFor(session))
  await options(editorPage)
  await compare({page:editorPage,frame,paths:['/'],heading:'River Assembly',galleryTab:tab})
  await tab.close()
}
