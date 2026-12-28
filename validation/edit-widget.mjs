// Disposable browser host only; see evidence/14 for the isolated screenshot replay.
import { sampleAssets } from './edit-assets.mjs'
import { chromium } from 'playwright'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
const api = (file) =>
  import(pathToFileURL(join(process.env.ROAM_ROOT, 'dist/src/api/v1', file + '.js')))
const { TEST_MODEL_PROVIDER, testModelProvider, callAnswer, testServer, thingsStore, owner, targetPath } =
  await api('testing')
const { BACKGROUND_CONTEXT: ctx, Workspace, sessionOf } = await api('index')
const { WidgetKind } = await import(
  pathToFileURL(join(process.env.ROAM_ROOT, 'dist/plugins/html-widgets/contract.js'))
)
// Only the synthetic Widget toolbar and fixture; exclude session and browser chrome.
async function capture(page, version, name) {
  if (process.env.REDESIGN_EVIDENCE !== '14' || process.env.EDIT_WIDGET !== '1') return
  const view = page.locator(`[data-html-widgets-view="${version}"]`)
  await view.waitFor()
  const box = await view.boundingBox()
  assert(box)
  await page.screenshot({
    path: join('../evidence/14', `${name}.png`),
    clip: { ...box, width: Math.min(box.width, 640), height: Math.min(box.height, 210) },
    animations: 'disabled',
  })
}

let server, browser
try {
  server = await testServer({ plugins: [TEST_MODEL_PROVIDER] }, ctx)
  const pi = `http://127.0.0.1:${server.port}`
  const store = await thingsStore(server.host, ctx),
    by = { kind: 'person', person: (await owner(server, ctx)).person }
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
  browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN,
    args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  })
  async function invite(role, name = role) {
    const width = role === 'editor' ? 375 : 1280
    const { link } = await store.createInvite({ workspace, role, by, caller: by }, ctx)
    const context = await browser.newContext({
      viewport: { width, height: 812 },
      isMobile: width < 500,
      hasTouch: width < 500,
    })
    context.setDefaultTimeout(7000)
    const page = await context.newPage()
    await page.goto(pi + '/_pi-roam/invite/#' + link)
    await page.locator('#name').fill(name)
    await page.locator('#join button').click()
    await page.waitForURL((url) => !url.pathname.includes('invite'))
    const member = (await store.persons(ctx)).find((p) => p.name === name)
    assert(member)
    assert(
      (await store.rolesOf({ kind: 'person', person: member.person }, ctx)).some(
        (r) => r.at === workspace && r.role === role,
      ),
    )
    return { page, principal: { kind: 'person', person: member.person } }
  }
  const author = await invite('participant')
  const { session, thing } = await server.host.root(
    async (c) => {
      const session = await store.makeWorkspace(
        {
          workspace,
          by: author.principal,
          kind: 'pi.sessions.session',
          name: 'Exercise',
          input: { shared: true },
        },
        ctx,
      )
      const destination = await c.get(Workspace, { workspace: session })
      const { thing } = await destination.makeThing(
        { kind: 'pi.html-widgets.widget', name: 'Sample', input: { html: '<h1>Sample one</h1>' } },
        c,
      )
      console.log('Participant made widget via Workspace')
      return { session, thing }
    },
    ctx,
    { principal: author.principal },
  )
  const path = targetPath([store.pi, workspace, session], {
    kind: 'thing',
    thing,
    workspace: session,
  })
  // The deliberate synthetic send below gets a scripted reply from Pi's test
  // provider. Exercise the real workspace Open tool, not just a target URL.
  const code = `return tools.pi__things__workspace__open(${JSON.stringify({ thing })})`
  await testModelProvider(
    server,
    { workspace, by, script: [callAnswer('codemode', { code }), 'Shown.'] },
    ctx,
  )
  const viewer = await invite('viewer')
  await viewer.page.goto(pi + path)
  await viewer.page
    .frameLocator('[data-html-widgets-view] iframe')
    .getByText('Sample one')
    .waitFor()
  console.log('viewer opened synthetic marker')
  const peer = await invite('participant', 'peer')
  const target = { workspace: session, thing }
  const as = (principal, fn) =>
    server.host.root(async (c) => fn(await c.get(WidgetKind.contract, target), c), ctx, {
      principal,
    })
  const frame = (page) => page.frameLocator('[data-html-widgets-view] iframe')
  await peer.page.goto(pi + path)
  await frame(peer.page).getByText('Sample one').waitFor()
  await as(peer.principal, async (widget, c) => {
    assert.equal(await widget.writeVersion({ html: '<h1>Sample two</h1>' }, c), 2)
  })
  await frame(viewer.page).getByText('Sample two').waitFor()
  await as({ kind: 'worker', session: sessionOf(session) }, async (widget, c) => {
    assert.equal((await widget.readVersion({ version: 1 }, c)).html, '<h1>Sample one</h1>')
    console.log('session agent read v1')
  })
  await store.setRole(
    { workspace, party: peer.principal, role: 'viewer', source: { kind: 'manual' }, by },
    ctx,
  )
  await as(peer.principal, async (widget) => assert.equal(widget.writeVersion, undefined))
  await peer.page.locator('[data-html-widgets-older]').click()
  await frame(peer.page).getByText('Sample one').waitFor()
  await store.unsetRole({ workspace, party: peer.principal, caller: by }, ctx)
  await peer.page.locator('[data-html-widgets-view] iframe').waitFor({ state: 'detached' })
  console.log('downgraded peer opened pinned v1; revocation removed frame')
  await viewer.page.locator('[data-html-widgets-older]').click()
  await frame(viewer.page).getByText('Sample one').waitFor()
  // Handwritten trusted controls only. No site content or application scripts.
  const shell = `${await sampleAssets(browser)}<style>button {padding:12px}</style><button id="pick">Select heading</button>
    <button hidden id="post">Send selection to Pi: Hero / Heading</button>
    <button id="edit">Edit sample</button><input hidden aria-label="Sample text" value="Sample">
    <script>
      const editButton = document.getElementById('edit')
      const input = document.querySelector('input')
      editButton.onclick = () => {
        input.hidden = false
        input.focus()
      }
      input.onkeydown = (event) => {
        if (event.key !== 'Escape') return
        input.value = input.defaultValue
        input.hidden = true
        editButton.focus()
      }
      const postButton = document.getElementById('post')
      document.getElementById('pick').onclick = () => postButton.hidden = false
      postButton.onclick = async () => {
        await pi.send({section:'Hero',role:'Heading'})
        postButton.textContent = 'Sent'
      }
    </script>`
  const { AgentConversation, ROOT_MAIN } = await import(
    pathToFileURL(join(process.env.ROAM_ROOT, 'dist/plugins/sessions/contract.js'))
  )
  const transcript = () =>
    server.host.root(
      async (c) => {
        const conversation = await c.get(AgentConversation, {
          session: sessionOf(session),
          conversation: ROOT_MAIN,
        })
        return JSON.stringify(await conversation.entries({ limit: 100 }, c))
      },
      ctx,
      { principal: author.principal },
    )
  const page = author.page
  const resources = []
  page.on('request', (r) => {
    if (!r.isNavigationRequest() && r.frame().parentFrame()) resources.push(r.resourceType())
  })
  await page.goto(pi + path)
  await frame(page).getByText('Sample two').waitFor()
  await as(author.principal, (widget, c) => widget.writeVersion({ html: shell }, c))
  const pick = frame(page).getByText('Select heading')
  await frame(page).getByText('Image unavailable').waitFor()
  assert.deepEqual(await frame(page).locator('#sample').evaluate(async (sample) => {
    await sample.querySelector('img').decode()
    const fonts = await document.fonts.load('16px Dot', 'i')
    return [getComputedStyle(sample).color, sample.querySelector('img').naturalWidth, fonts.length]
  }), ['rgb(53, 36, 49)', 24, 1])
  const edit = frame(page).getByRole('button', { name: 'Edit sample' })
  const literal = frame(page).getByLabel('Sample text')
  await edit.press('Enter', { timeout: 2000 })
  await literal.fill('Temporary')
  await literal.press('Escape')
  assert(await edit.evaluate((node) => document.activeElement === node))
  await edit.click()
  assert.equal(await literal.inputValue(), 'Sample')
  await literal.press('Escape')
  console.log('local Escape discarded input and restored focus')
  await pick.click()
  const disclosure = frame(page).getByText('Send selection to Pi: Hero / Heading')
  await disclosure.waitFor()
  await capture(page, 3, 'selection')
  await frame(viewer.page).getByText('Sample one').waitFor()
  await as(author.principal, async (widget, c) => {
    await assert.rejects(widget.writeVersion({ html: 'é'.repeat(1048577) }, c))
    assert.equal(await widget.writeVersion({ html: shell + '<p>Refresh</p>' }, c), 4)
  })
  await frame(page).getByText('Refresh').waitFor()
  await frame(viewer.page).getByText('Sample one').waitFor()
  assert(await disclosure.isHidden())
  await capture(page, 4, 'refresh')
  console.log('refresh reset selection')
  console.log('oversize refused; pinned v1 held across update')
  console.log(
    'visible fullscreen buttons',
    await page.getByRole('button', { name: /full.?screen/i }).count(),
  )
  const sessionPage = await page.context().newPage()
  await sessionPage.goto(
    pi + targetPath([store.pi, workspace, session], { kind: 'workspace', workspace: session }),
  )
  const model = sessionPage.getByRole('combobox', { name: 'Model', exact: true })
  await model.click()
  await sessionPage.getByRole('option', { name: 'faux-1 Faux' }).click()
  await model.filter({ hasText: 'faux-1' }).waitFor()
  await pick.focus()
  await page.keyboard.press('Enter')
  await disclosure.waitFor()
  assert(!(await transcript()).includes('pi.html-widgets.send'))
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await frame(page).getByText('Sent').waitFor()
  const entries = await transcript()
  assert(
    entries.includes('Hero') &&
      entries.includes('Heading') &&
      entries.includes('pi.html-widgets.send'),
  )
  assert.deepEqual(resources, [])
  console.log('fixture assets decoded; refusal and failure stayed local')
  console.log('only explicit send posted selection')
  const actions = page.getByRole('button', { name: 'Actions for Exercise' })
  await actions.press('Enter')
  await page.getByRole('menuitem').first().waitFor()
  console.log('menu', await page.getByRole('menuitem').allTextContents())
  await page.keyboard.press('Escape')
  await page.getByRole('menuitem').first().waitFor({ state: 'hidden' })
  console.log('menu Escape focus', await actions.evaluate((el) => document.activeElement === el))
  const { Things } = await api('server')
  const { callerKeyOf } = await api('index')
  const capabilities = (principal) =>
    server.host.root(async (c) => {
      const things = await c.get(Things, {})
      const answer = await things.answerOf({ ...target, callerKey: callerKeyOf(principal) }, ctx)
      return answer?.ticks.slice().sort().join(',') || 'none'
    }, ctx)
  const parallel = await store.makeWorkspace(
    { workspace, by, kind: 'pi.sessions.session', name: 'Parallel', input: { shared: true } },
    ctx,
  )
  for (const role of ['editor', 'admin']) {
    const invited = await invite(role)
    await invited.page.goto(pi + path)
    await frame(invited.page).getByText('Select heading').waitFor()
    const control = frame(invited.page).getByText('Select heading')
    if (role === 'editor') await control.tap()
    else await control.click()
    await frame(invited.page).getByText('Send selection to Pi: Hero / Heading').waitFor()
    console.log(role, await capabilities(invited.principal))
  }
  const sideTab = sessionPage.getByRole('tab', { name: 'Sample' })
  const reference = sessionPage.getByRole('button', { name: 'Open Sample' })
  await reference.waitFor()
  await sideTab.waitFor()
  await frame(sessionPage).getByText('Refresh').waitFor()
  await sessionPage.getByRole('button', { name: 'Close Sample' }).click()
  await sideTab.waitFor({ state: 'detached' })
  const sideFrame = sessionPage.locator('[data-html-widgets-view] iframe')
  await sideFrame.waitFor({ state: 'detached' })
  // Hold an older synthetic render while a later one finishes first.
  const retained = () => as({ kind: 'worker', session: sessionOf(session) }, async (widget, c) => {
    const { version, html } = await widget.readVersion({}, c)
    let bytes = 0
    for (let i = 1; i <= version; i++)
      bytes += Buffer.byteLength((await widget.readVersion({ version: i }, c)).html)
    console.log('readable history', version, bytes)
    return { version, html, bytes }
  })
  const before = await retained()
  assert.equal(before.version, 4)
  const update = async (marker, ready) => {
    await ready
    return as(author.principal, (widget, c) => widget.writeVersion({ html: `<p>${marker}</p>` }, c))
  }
  const gate = Promise.withResolvers()
  const older = update('Earlier', gate.promise)
  const concurrent = server.host.root(async (c) => {
    const destination = await c.get(Workspace, { workspace: parallel })
    const { thing } = await destination.makeThing(
      { kind: 'pi.html-widgets.widget', name: 'Other', input: { html: '<p>Other</p>' } }, c,
    )
    const other = await c.get(WidgetKind.contract, { workspace: parallel, thing })
    return other.writeVersion({ html: '<p>Independent</p>' }, c)
  }, ctx, { principal: by })
  assert.deepEqual(await Promise.all([update('Later', Promise.resolve()), concurrent]), [5, 2])
  console.log('independent parallel update')
  await frame(page).getByText('Later').waitFor()
  const later = await retained()
  assert.equal(later.bytes - before.bytes, Buffer.byteLength('<p>Later</p>'))
  assert.equal(await sideTab.count(), 0)
  assert.equal(await sideFrame.count(), 0)
  await reference.click()
  await sideTab.waitFor()
  await frame(sessionPage).getByText('Later').waitFor()
  console.log('closed through v5; native reference reopened newest v5')
  await capture(sessionPage, 5, 'reopened')
  gate.resolve()
  assert.equal(await older, 6)
  await frame(page).getByText('Earlier').waitFor()
  await frame(sessionPage).getByText('Earlier').waitFor()
  const final = await retained()
  assert.equal(final.bytes - later.bytes, Buffer.byteLength('<p>Earlier</p>'))
  assert.equal(final.html, '<p>Earlier</p>')
  await frame(viewer.page).getByText('Sample one').waitFor()
  console.log('older completion replaced newer')
  await capture(sessionPage, 6, 'stale')
  await capture(viewer.page, 1, 'pinned')
  for (const [name, place] of [
    ['same', session],
    ['parallel', parallel],
  ])
    console.log(name, 'agent', await capabilities({ kind: 'agent', session: sessionOf(place) }))
  await store.setRole(
    { workspace, party: author.principal, role: 'viewer', source: { kind: 'manual' }, by },
    ctx,
  )
  console.log('creator after project downgrade', await capabilities(author.principal))
  await store.unsetRole({ workspace, party: author.principal, caller: by }, ctx)
  assert.deepEqual(await retained(), final)
  console.log('creator after project removal', await capabilities(author.principal))
} finally {
  await browser?.close()
  await server?.close(ctx)
}
