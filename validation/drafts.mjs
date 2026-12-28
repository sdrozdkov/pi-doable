import assert from 'node:assert/strict'
import { cpSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { Catalog } from '../plugins/pi-doable/contract.ts'
import { createWebsite, expectForbidden, openWebsite } from './navigation.mjs'

export async function draftFlow({
  fixtureRoot,
  previews: [a, b, v],
  server,
  store,
  by,
  workspace,
  thing,
  pi,
  ctx,
  targetPath,
  sessionOf,
  restart,
}) {
  const refs = () =>
    execFileSync('git', ['show-ref'], { cwd: process.env.PI_DOABLE_REPO, encoding: 'utf8' })
  const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim()
  const projects = () => readdirSync(process.env.PI_DOABLE_REPO + '.runners')
  const containers = (project) =>
    docker('ps', '-q', '--filter', 'label=com.docker.compose.project=' + project)
  const shot = async (tab, name) => {
    if (!process.env.EVIDENCE) return
    mkdirSync('../evidence/3', { recursive: true })
    await tab.screenshot({ path: `../evidence/3/${name}.png` })
  }
  const previewShot = async (target, name) => {
    if (process.env.REDESIGN_EVIDENCE !== '20') return
    mkdirSync('../evidence/20', { recursive: true })
    await target.screenshot({ path: `../evidence/20/${name}.png` })
  }
  for (const p of [a, b, v]) {
    p.page.setDefaultTimeout(12000)
    p.workspace = await store.makeWorkspace(
      { workspace, kind: 'pi.sessions.session', name: 'Studio notes', input: { shared: true }, by },
      ctx,
    )
    p.path =
      pi +
      targetPath([store.pi, workspace, p.workspace], {
        kind: 'thing',
        thing,
        workspace: p.workspace,
      })
  }
  const button = (p, name) => p.page.getByRole('button', { name, exact: true })
  // Hold one real Review response in the browser, not the Catalog list.
  // Pass every other frame through unchanged, including the next Refresh.
  let holdReview
  await b.page.routeWebSocket('**', (socket) => {
    const upstream = socket.connectToServer()
    upstream.onMessage((data) => {
      if (holdReview && data.includes('history') && data.includes('revision')) {
        holdReview(() => socket.send(data))
        holdReview = undefined
      } else socket.send(data)
    })
  })
  await a.page.goto(a.path)
  await createWebsite(
    a.page,
    'Open Studio',
    'A Saturday workshop in paper, ink and hand-bound books.',
  )
  const focused = (locator) => locator.evaluate((node) => node === document.activeElement)
  const search = a.page.getByLabel('Search websites')
  await button(a, 'All websites').click()
  await button(a, 'Open Open Studio · open-studio').press('Enter')
  const selected = await focused(search)
  await a.page.keyboard.press('Tab')
  const next = await focused(button(a, 'Refresh'))
  await button(a, 'All websites').press('Enter')
  const restored = await focused(button(a, 'Open Open Studio · open-studio'))
  await a.page.keyboard.press('Tab')
  const onward = await focused(button(a, 'Actions for Open Studio · open-studio'))
  console.log({ selected, next, restored, onward })
  assert(selected && next && restored && onward)
  await button(a, 'Open Open Studio · open-studio').press('Space')
  await search.press('Escape')
  assert.equal(await search.inputValue(), '')
  await search.fill('summer')
  await button(a, 'Clear search').press('Enter')
  assert(await focused(search), 'Clearing a manual search should return focus to Search')
  const base = refs()
  console.log('Website created')
  await server.host.root(
    async (c) => {
      const ref = await c.get(Catalog.contract, { workspace: a.workspace, thing })
      assert.equal(ref.saveDraft, undefined)
      assert.equal(ref.draft, undefined)
      await ref.suggestEdit({ id: 'open-studio', copy: { heading: 'Ink on paper' } }, c)
    },
    ctx,
    { principal: { kind: 'worker', session: sessionOf(a.workspace) } },
  )
  for (const p of [v, b]) {
    await p.page.goto(p.path)
    await openWebsite(p.page, 'Open Studio')
    await p.page.getByRole('heading', { name: 'Open Studio' }).waitFor()
  }
  assert.equal(await button(v, 'Edit personal draft').count(), 0)
  const heading = (p) => p.page.getByLabel('Headline', { exact: true })
  const launch = async (p, name) => {
    await openWebsite(p.page, 'Open Studio')
    await button(p, 'Edit personal draft').click()
    const link = p.page.getByRole('link', { name: 'Open personal draft in new tab', exact: true })
    await Promise.race([
      link.waitFor({ timeout: 90000 }),
      p.page
        .getByText(/Preview unavailable/)
        .waitFor({ timeout: 90000 })
        .then(() => {
          throw Error('Draft denied')
        }),
    ])
    assert.equal(await heading(p).inputValue(), name)
    const [tab] = await Promise.all([p.context.waitForEvent('page'), link.click()])
    p.ws = await tab.waitForEvent('websocket', { timeout: 15000 })
    await tab.getByRole('heading', { name }).waitFor()
    await tab.waitForLoadState('networkidle')
    p.tab = tab
  }
  // Skew only this editor's wall clock; timers and the preview tab run normally.
  const skewEditor = (offset) => a.page.evaluate((ms) => {
    Date.now = () => new Date().getTime() + ms
  }, offset)
  await skewEditor(20_000)
  await Promise.all([launch(a, 'Open Studio'), launch(b, 'Open Studio')])
  await skewEditor(-10_000)
  assert.notEqual(a.tab.url(), b.tab.url())
  await expectForbidden(v.page, a.tab.url(), () => v.page.goto(a.tab.url()))
  const initial = projects()
  assert.equal(initial.length, 2)
  for (const project of initial) {
    const ids = containers(project).split('\n')
    assert.equal(ids.length, 2)
    for (const id of ids) {
      assert.equal(
        docker(
          'inspect',
          '--format',
          '{{.HostConfig.NanoCpus}} {{.HostConfig.Memory}} {{.HostConfig.ReadonlyRootfs}} {{.Config.User}}',
          id,
        ),
        '1000000000 1073741824 true 1000:1000',
      )
    }
  }
  await server.host.root(
    async (c) => {
      const ref = await c.get(Catalog.contract, { workspace: b.workspace, thing })
      await assert.rejects(ref.previewDraft({ id: 'open-studio' }, c), { code: 'forbidden' })
    },
    ctx,
    { principal: { kind: 'person', person: a.person } },
  )
  console.log('Concurrent launches, capacity, resource limits and anonymous denial')
  await button(a, 'Review suggestion').click()
  assert.equal(await heading(a).inputValue(), 'Ink on paper')
  await heading(b).fill('Bookbinding by hand')
  await b.page.getByLabel('Search websites').fill('unmatched')
  await b.page.getByText('No matching websites.').waitFor()
  await button(b, 'Clear search').click()
  await button(b, 'Open Open Studio · open-studio').click()
  assert.equal(await heading(b).inputValue(), 'Bookbinding by hand')
  await button(b, 'Create from brief').press('Enter')
  await button(b, 'Cancel').press('Enter')
  assert(await heading(b).isVisible(), 'Cancel should return to the open Personal draft')
  assert.equal(await heading(b).inputValue(), 'Bookbinding by hand')
  for (const p of [a, b]) {
    await p.page.getByRole('combobox', { name: 'Target', exact: true }).selectOption('staging')
    assert.ok(await button(p, 'Check release').isDisabled())
  }
  await Promise.all([a, b].map((p) => button(p, 'Save draft').click()))
  for (const [p, name] of [
    [a, 'Ink on paper'],
    [b, 'Bookbinding by hand'],
  ]) {
    await p.tab.getByRole('heading', { name }).waitFor()
    await p.page.getByText('Draft saved.', { exact: true }).waitFor()
    await shot(p.page, `saved-${p.width}`)
    await shot(p.tab, `live-${p.width}`)
    if (p === b) await previewShot(p.tab, 'live-1280')
    assert(!p.ws.isClosed())
  }
  assert.equal(refs(), base)
  console.log('Isolated live edits; shared refs unchanged')
  await a.page.getByRole('link', { name: 'Open personal draft in new tab', exact: true }).waitFor()
  const deep = await a.context.newPage()
  await deep.setViewportSize({ width: 375, height: 240 })
  const detailsUrl = new URL('/details', a.tab.url()).href
  await deep.goto(detailsUrl)
  await deep.waitForLoadState('networkidle')
  const scroll = await deep.evaluate(() => {
    scrollTo(0, 40)
    return scrollY
  })
  assert(scroll > 0)
  await heading(b).fill('Still editing')
  await b.page.getByLabel('Search websites').fill('unmatched')
  await b.page.getByText('No matching websites.').waitFor()
  const held = Promise.withResolvers()
  holdReview = held.resolve
  await button(b, 'Refresh').click()
  const release = await Promise.race([
    held.promise,
    delay(3000).then(() => assert.fail('No Shared revision response to delay')),
  ])
  const previous = refs().slice(0, 8)
  const other = await a.context.newPage()
  await other.goto(a.path)
  await createWebsite(other, 'Summer Studio', 'A summer school')
  await other.close()
  const current = refs().slice(0, 8)
  assert.notEqual(previous, current)
  await button(b, 'Refresh').click()
  await button(b, 'Clear search').click()
  await button(b, 'Open Summer Studio · summer-studio').waitFor()
  await button(b, 'Open Open Studio · open-studio').click()
  release()
  const expected = `Based on ${previous} · Shared now ${current}`
  const revision = b.page.getByText(/^Based on .*Shared now/)
  await revision.waitFor({ timeout: 3000 }).catch(() => {
    console.log('Expected after overlapping Refresh:', expected)
    throw Error('Missing newer Shared revision')
  })
  assert.equal(await revision.innerText(), expected)
  assert.equal(await heading(b).inputValue(), 'Still editing')
  console.log('Overlapping refreshes updated Shared revision without replacing dirty copy')
  await createWebsite(b.page, 'Winter Studio', 'A winter school')
  await openWebsite(b.page, 'Open Studio')
  const latest = refs().slice(0, 8)
  assert.notEqual(latest, current)
  const afterSameTab = `Based on ${previous} · Shared now ${latest}`
  await b.page.getByText(afterSameTab, { exact: true }).waitFor({ timeout: 3000 }).catch(async () => {
    console.log('Expected after same-tab creation:', afterSameTab, 'got:', await revision.innerText())
    throw Error('Missing newer Shared revision after creation')
  })
  assert.equal(await heading(b).inputValue(), 'Still editing')
  const afterCreate = refs()
  const closed = b.ws.waitForEvent('close', { timeout: 5000 })
  await store.unsetRole({ workspace, party: { kind: 'person', person: b.person }, caller: by }, ctx)
  await closed
  await expectForbidden(b.tab, b.tab.url(), () => b.tab.reload())
  await a.ws.waitForEvent('close', { timeout: 25000 })
  await button(a, 'Resume personal draft preview').waitFor({ timeout: 2000 })
  for (let i = 0; i < 30 && projects().length; i++) await delay(500)
  for (const project of initial) assert.equal(containers(project), '')
  const savedUrl = a.tab.url()
  await expectForbidden(a.tab, a.tab.url(), () => a.tab.reload())
  console.log('Revocation and idle expiry')
  const expired = a.page.getByText('Preview link expired. Resume to prepare a fresh link.', { exact: true })
  assert(await expired.isVisible(), 'Explain grant expiry before resume')
  if (process.env.REDESIGN_EVIDENCE === '20') {
    await a.page.locator('form').filter({ has: heading(a) }).evaluate((form) => form.scrollIntoView())
    await previewShot(a.page, 'expired-375')
  }
  const tabs = a.context.pages().length
  await button(a, 'Resume personal draft preview').click()
  const renewed = a.page.getByRole('link', { name: 'Open personal draft in new tab', exact: true })
  await renewed.waitFor({ timeout: 90000 })
  await previewShot(a.page, 'renewed-375')
  assert.equal(a.context.pages().length, tabs)
  const [resumed] = await Promise.all([a.context.waitForEvent('page'), renewed.click()])
  await resumed.getByRole('heading', { name: 'Ink on paper' }).waitFor()
  assert.equal(resumed.url(), savedUrl)
  await previewShot(resumed, 'resumed-375')
  await deep.reload()
  await deep.getByRole('heading', { name: 'Who it’s for' }).waitFor()
  await deep.waitForLoadState('networkidle')
  assert.equal(deep.url(), detailsUrl)
  const restoredScroll = await deep.evaluate(() => scrollY)
  console.log('Existing /details scroll across idle and manual reload', scroll, restoredScroll)
  assert.equal(restoredScroll, scroll)
  await deep.close()
  await resumed.getByRole('link', { name: 'Find out more' }).click()
  await resumed.waitForURL('**/details')
  await resumed.getByRole('heading', { name: 'Who it’s for' }).waitFor()
  await previewShot(resumed, 'details-375')
  await resumed.getByRole('link', { name: 'Back to home' }).click()
  await resumed.getByRole('heading', { name: 'Ink on paper' }).waitFor()
  await button(a, 'Staging releases').click()
  await a.page.getByText('No releases recorded.').waitFor()
  console.log('PASS native renewal after idle, separate gesture and route navigation')
  await restart()
  await a.page.goto(a.path)
  await launch(a, 'Ink on paper')
  assert.equal(refs(), afterCreate)
  const parallel = { page: await a.context.newPage(), context: a.context }
  await parallel.page.goto(b.path)
  await launch(parallel, 'Open Studio')
  assert.notEqual(parallel.tab.url(), a.tab.url())
  await a.tab.reload()
  await a.tab.getByRole('heading', { name: 'Ink on paper' }).waitFor()
  await parallel.tab.getByRole('heading', { name: 'Open Studio' }).waitFor()
  console.log(
    'PASS: edits preserved on idle resume and Pi restart; concurrent sessions in one profile',
  )

  // A synthetic starter with a render failure on cold start. Only change the
  // disposable test host's template; creation and launch use native actions.
  const broken = join(fixtureRoot, 'broken-starter')
  cpSync(process.env.PI_DOABLE_STARTER, broken, {
    recursive: true,
    filter: (path) => !/(node_modules|dist|\.tanstack|\.env.*)$/.test(path),
  })
  writeFileSync(join(broken, 'src/router.tsx'), `
    export function getRouter() { throw Error('Synthetic rendering failure') }
  `)
  process.env.PI_DOABLE_STARTER = broken
  await restart()
  await a.page.goto(a.path)
  await createWebsite(a.page, 'Broken page', 'Synthetic rendering example')
  await button(a, 'Preview personal draft').click()
  await Promise.race([
    renewed.waitFor({ timeout: 90000 }),
    button(a, 'Retry personal draft preview').waitFor({ timeout: 90000 }).then(() => {
      console.log('Render failure reported as host unavailable')
      assert.fail('Expected application error in Preview')
    }),
  ])
  const [failed] = await Promise.all([a.context.waitForEvent('page'), renewed.click()])
  await failed.getByRole('heading', { name: 'Website failed to render' }).waitFor()
  await failed.getByText(/Personal draft.*Edit personal draft/).waitFor()
  assert.equal(await failed.getByText(/Ask Pi to fix|session draft/i).count(), 0)
  await failed.getByRole('link', { name: 'Retry' }).click()
  await failed.getByRole('heading', { name: 'Website failed to render' }).waitFor()
  await button(a, 'Staging releases').click()
  await a.page.getByText('No releases recorded.').waitFor()
  console.log('PASS cold Personal draft application error, local recovery and no release')

  const revisionId = refs().slice(0, 8)
  for (const p of [v, a]) {
    await p.page.goto(p.path)
    await openWebsite(p.page, 'Broken page')
    await button(p, 'Prepare preview').click()
    const open = p.page.getByRole('link', { name: 'Open preview in new tab' })
    await open.waitFor({ timeout: 90000 })
    await p.page.getByText(`Preview shared revision · ${revisionId}`).waitFor()
    if (p === v) await previewShot(p.page.locator('section').filter({ has: open }).last(), 'shared-1280')
    const [tab] = await Promise.all([p.context.waitForEvent('page'), open.click()])
    await tab.getByRole('heading', { name: 'Website failed to render' }).waitFor()
    await tab.getByRole('link', { name: 'Retry' }).waitFor()
    const repair = tab.getByText('Ask Pi to fix')
    assert.equal(await repair.count(), p === a ? 1 : 0, 'Shared repair only for a draft editor')
    if (p === a) {
      await repair.click()
      await previewShot(tab, 'repair-375')
      const prompt = await tab.locator('blockquote').innerText()
      assert(prompt.includes(revisionId) && prompt.includes('broken-page') && prompt.includes('Session draft') && prompt.includes('cannot inspect my Personal draft'))
    }
    await tab.close()
  }
  console.log('PASS same failing Shared revision: Viewer retry, Participant manual repair')
}
