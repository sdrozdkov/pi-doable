import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
const contract = (name) =>
  import(pathToFileURL(join(process.env.ROAM_ROOT, 'dist/plugins', name, 'contract.js')))

export async function history({ session, widget, worker, server, ctx, maker }) {
  const { WidgetKind } = await contract('html-widgets')
  await server().host.root(
    async (c) => {
      const ref = await c.get(WidgetKind.contract, { workspace: session, thing: widget })
      let bytes = 0
      for (const version of [1, 2, 3]) {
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
  const { AgentConversation, ROOT_MAIN } = await contract('sessions')
  await server().host.root(
    async (c) => {
      const ref = await c.get(AgentConversation, {
        session: worker(session).session,
        conversation: ROOT_MAIN,
      })
      assert.ok(!JSON.stringify(await ref.entries({ limit: 100 }, c)).includes('pi.html-widgets.send'))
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
  server,
  ctx,
  widgetURL,
  page,
  editorPage,
  urlFor,
}) {
  const design = JSON.parse(readFileSync('fixtures/cove.json', 'utf8'))
  design.tokens.font = { woff2: 'dot', fallback: 'serif' }
  design.originals.dot = 'data:font/woff2;base64,' + readFileSync('fixtures/dot.woff2').toString('base64')
  await call(workspace, 'publishDesign', { source: JSON.stringify(design) }, maker)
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
  await editorPage.getByRole('button', { name: 'Preview session draft' }).waitFor()
  await compare({ page: editorPage, frame, paths: ['/'], heading: 'River Assembly' })
  console.log('PASS branded touch signup without form or navigation')
}

export async function capture(page, name) {
  if (process.env.REDESIGN_EVIDENCE !== '18') return
  const clip = await page.locator('[data-html-widgets-view]').boundingBox()
  assert.ok(clip)
  await page.screenshot({ path: `../evidence/18/${name}.png`, clip, animations: 'disabled' })
}

async function geometry(view) {
  return view.locator('main').evaluate(async (main) => {
    await document.fonts.ready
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
        style.fontFamily,
        style.color,
        style.backgroundColor,
      ]
    })
  })
}

export async function compare({ page, frame, paths, heading = 'River Week' }) {
  await page.getByRole('button', { name: 'Preview session draft' }).click()
  const link = page.getByRole('link', { name: 'Open draft in new tab' })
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
    for (const width of ['Fit', '390', '768']) {
      await frame.getByRole('button', { name: width }).click()
      const w = await frame.locator('main').evaluate((el) => el.offsetWidth)
      await tab.setViewportSize({ width: w, height: 900 })
      assert.deepEqual(await geometry(frame), await geometry(tab))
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
  server,
  ctx,
  widgetURL,
  page,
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
  assert.match(result.problem, /too large.*retry.*preview/i)
  console.log('PASS 1600 illustrations and escaped copy refused')
  const { id, checkpoint } = await current()
  const revise = async (base, heading) =>
    invoke('reviseSession', { id, base, request: heading, summary: 'Heading', input: { ...river, heading } })
  const first = await revise(checkpoint, 'Current')
  const [a, b] = await Promise.all([edit(first.checkpoint), edit(first.checkpoint)])
  assert.ok(a.widget)
  assert.equal(a.widget, b.widget)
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
  assert.match((await edit(last.checkpoint)).problem, /limit.*preview/i)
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
  current,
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
  await assert.rejects(show())
  await page.frameLocator('iframe').getByText('Independent version').waitFor()
  console.log('PASS Personal and foreign sessions denied; native replacement stops refresh')
}
