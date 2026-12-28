import { checkExpiredMiddleClick, checkPreviewExpiry, expectForbidden, openWebsite } from './navigation.mjs'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { routeFailures, interruptCheckpoint } from './generation-failures.mjs'
import { Catalog } from '../plugins/pi-doable/contract.ts'

export async function generateFlow({ editor, editorPage, page, catalogUrl, urlFor, script, relocate, workerAccess, changeRole, server, workspace, thing, ctx, sessionOf, member, restart }) {
  const iteration = ['iterate', 'stress', 'reconnect'].includes(process.env.GENERATION)
  const call = (where, method, input, principal = { kind: 'person', ...member }) =>
    server().host.root(async c => {
      const ref = await c.get(Catalog.contract, { workspace: where, thing })
      return input === undefined ? ref[method](c) : ref[method](input, c)
    }, ctx, { principal })
  const maker = { kind: 'person', ...editor }
  const start = () => call(workspace, 'startSession', {}, maker)
  await assert.rejects(call(workspace, 'startSession', {}))
  const session = await start()
  await server().host.root(async c => {
    const ref = await c.get(Catalog.contract, { workspace: session, thing })
    assert.equal(typeof ref.generate, 'undefined')
  }, ctx, { principal: { kind: 'worker', session: sessionOf(session) } })
  const conference = {
    heading: 'River Assembly', description: 'A gathering of watershed researchers',
    cta: 'Explore the agenda', assumptions: 'Times are placeholders.',
    pages: [{ slug: 'agenda', title: 'Agenda', sections: [
      { id: 'morning', kind: 'schedule', heading: 'Morning talks', items: [
        { id: 'keynote', title: '10:00', text: 'Restoring the delta' },
      ] },
    ] }],
  }
  const generate = (where, input) => call(where, 'generate', input)
  const river = { ...conference, accent: '#273e7f', typography: 'sans', composition: 'split', illustration: 'mountains', home: [
    { kind: 'cards', id: 'tracks', heading: 'Field tracks', items: [
      { id: 'estuaries', title: 'Estuaries', text: 'Compare coastal habitats.' },
      { id: 'sources', title: 'Headwaters', text: 'Trace seasonal snowmelt.' },
    ] },
  ] }
  const worker = where => ({ kind: 'worker', session: sessionOf(where) })
  const current = () => call(session, 'sessionInfo', undefined, worker(session))
  const unbound = await current()
  assert.equal(unbound.creating, true)
  async function checkRevoked(expected) {
    await workerAccess(session, false)
    await assert.rejects(current(), 'Worker read while catalog access revoked')
    await assert.rejects(call(session, 'generateSession', river, worker(session)))
    assert.deepEqual(await call(session, 'sessionInfo'), expected)
    await workerAccess(session, true)
    assert.deepEqual(await current(), expected)
    console.log('PASS native worker access revoked and restored', expected.creating ? 'before binding' : 'at checkpoint')
  }
  await checkRevoked(unbound)
  await script(river)
  await editorPage.goto(urlFor(session))
  await editorPage.getByText('This draft is visible in this session, not in the shared catalog', { exact: false }).waitFor()
  await editorPage.getByText(/Current and future session readers and agents/).waitFor()
  const capture = async (tab, file) => {
    if (process.env.REDESIGN_EVIDENCE === '16') await tab.screenshot({ path: `../evidence/16/${file}.png` })
  }
  const model = editorPage.getByRole('combobox', { name: 'Model', exact: true })
  await model.click()
  await editorPage.getByRole('option', { name: 'faux-1 Faux' }).click()
  await model.filter({ hasText: 'faux-1' }).waitFor()
  const attach = editorPage.getByRole('button', { name: 'Attach files' })
  const prompt = editorPage.getByRole('textbox')
  await prompt.fill('Create a River Assembly watershed conference site with field tracks, a blue accent and an agenda for morning talks.')
  if (process.env.GENERATION === 'attachments') {
    await attach.waitFor()
    const image = await editorPage.evaluate(() => {
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#273e7f'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      return canvas.toDataURL().split(',')[1]
    })
    const chooser = editorPage.waitForEvent('filechooser')
    await attach.click()
    await (await chooser).setFiles({ name: 'swatch.png', mimeType: 'image/png', buffer: Buffer.from(image, 'base64') })
    await editorPage.getByText('swatch.png', { exact: false }).first().waitFor()
    console.log('PASS native image attached')
  } else console.log('SKIP native attachment unavailable with inherited device disabled')
  await capture(editorPage, 'prompt')
  await editorPage.getByRole('button', { name: 'Send', exact: true }).click()
  await editorPage.getByText('Conference draft checked.').waitFor({ timeout: 60000 })
  if (process.env.GENERATION === 'attachments') await editorPage.getByText('swatch.png', { exact: false }).first().waitFor()
  await page.goto(urlFor(session))
  await page.getByText('Conference draft checked.').waitFor()
  await page.getByText('Session draft by Pi: River Assembly', { exact: false }).waitFor()
  assert(await page.getByText(/Current and future session readers and agents/).isVisible(),
    'Missing Session draft disclosure for second sender on resume')
  await editorPage.getByText('Session draft by Pi: River Assembly', { exact: false }).waitFor()
  await capture(editorPage, 'generated')
  await editorPage.goto('about:blank')
  const original = await current()
  assert(original.checkpoint)
  if (process.env.GENERATION === 'bindings') {
    const { id, checkpoint } = original
    const binding = { id, connection: 'mock-analytics', enabled: true }
    await call(session, 'bindPreview', binding)
    await call(session, 'shareFirst', { id, checkpoint })
    const personal = await call(session, 'bindPreview', binding)
    await page.getByRole('button', { name: `Website: River Assembly · ${id}` }).click()
    await (await import('./session-bindings.mjs')).removeSessionBinding(page)
    assert.deepEqual((await call(session, 'connections', { id, sessionDraft: true })).bound, [])
    assert.deepEqual(await call(session, 'connections', { id }), personal)
    console.log('PASS Participant removes Session binding immediately after sharing; Personal untouched')
    return
  }
  await checkRevoked(original)
  if (iteration) {
    await page.goto('about:blank')
    await relocate(session, async () => {
      const scope = { id: original.id, base: original.checkpoint }
      await assert.rejects(call(session, 'resumeSession', scope, worker(session)), 'must validate current project placement')
    })
    assert.deepEqual(await current(), original)
    await page.goto(urlFor(session))
    await page.getByText(/Session draft by Pi:/).waitFor()
    console.log('PASS moved session and catalog denied under unrelated project')
    const invalid = request => call(session, 'reviseSession', {
      id: original.id, base: original.checkpoint, request, summary: 'Change agenda', input: { ...river, pages: [] },
    }, worker(session))
    await assert.rejects(invalid('agenda-a'), /repairs remaining/i)
    await assert.rejects(invalid('agenda-b'), /repairs remaining/i)
    await assert.rejects(invalid('agenda-a'), /repair limit/i)
    console.log('PASS interleaved requests cannot reset each other’s repair budget')
  }
  const chat = page.getByRole('button', { name: 'Chat mode', exact: true })
  if (await chat.getAttribute('aria-pressed') === 'true') await chat.click()
  await page.getByRole('textbox').fill('Retry creating that same website without sharing it.')
  await page.getByRole('button', { name: 'Send', exact: true }).click()
  await page.getByText('Retry checked.').waitFor({ timeout: 60000 })
  await page.getByRole('button', { name: /Ran a script.*1 step/ }).last().click()
  const step = page.getByRole('button', { name: /Ran a script/, expanded: false }).last()
  await step.click()
  await page.getByText(`Retried checkpoint: ${original.checkpoint}`, { exact: true }).waitFor()
  await page.keyboard.press('Escape')
  assert.deepEqual(await call(session, 'sessionInfo'), original)
  console.log('PASS second sender retries in native chat without duplicate')
  const info = await call(session, 'sessionInfo')
  assert.equal(info.id, 'river-assembly')
  assert.equal(info.assumptions, 'Times are placeholders.')
  assert.equal(info.sessionDraft, true)
  assert.equal(execFileSync('git', ['show', '-s', '--format=%an <%ae>', info.checkpoint],
    { cwd: process.env.PI_DOABLE_REPO, encoding: 'utf8' }).trim(), `Pi session agent ${session} <agent@pi-roam.invalid>`)
  console.log('PASS native generation; agent checkpoint visible to both members')
  const draft = await call(session, 'draft', { id: info.id })
  assert.equal(draft.copy.heading, 'River Assembly')
  assert.equal(draft.copy.description, river.description)
  assert(draft.copy.audience.length <= 240)
  assert.equal(draft.base, info.checkpoint)
  assert.match(info.checkpoint, /^[a-f0-9]{40}$/)
  assert.deepEqual(await call(workspace, 'find', { query: '' }), [])
  console.log('PASS session checkpoint; empty catalog')
  const preview = async (button, label) => {
    const prepare = page.getByRole('button', { name: label, exact: true })
    const link = page.getByRole('link', { name: 'Open draft in new tab' })
    if (iteration) {
      await prepare.click()
      await link.waitFor({ timeout: 90000 })
      const [tab] = await Promise.all([page.context().waitForEvent('page'), link.click()])
      return tab
    }
    await checkPreviewExpiry(prepare, link, 'transit')
    const resume = page.getByRole('button', { name: 'Resume preview' })
    await checkExpiredMiddleClick(resume, link)
    await checkPreviewExpiry(resume, link, 'sleep')
    await resume.click()
    await link.waitFor({ timeout: 90000 })
    const origin = new URL(await link.getAttribute('href')).origin
    const probe = await page.context().newPage()
    await expectForbidden(probe, origin + '/', () => probe.goto(origin))
    await probe.close()
    const [tab] = await Promise.all([page.context().waitForEvent('page'), link.click({ button })])
    return tab
  }
  const tab = await preview('middle', 'Preview session draft')
  await tab.waitForLoadState('networkidle')
  await tab.getByRole('heading', { name: 'River Assembly' }).waitFor()
  assert.equal(await tab.getByRole('article').count(), 2)
  await tab.getByText('Compare coastal habitats.').waitFor()
  assert.match(await tab.locator('h1').evaluate(el => getComputedStyle(el).fontFamily), /system-ui/)
  assert.equal(await tab.locator('header').evaluate(el => getComputedStyle(el).display), 'block')
  await tab.setViewportSize({ width: 1280, height: 900 })
  assert.equal(await tab.locator('header').evaluate(el => getComputedStyle(el).display), 'grid')
  assert.equal(await tab.locator('article svg polygon').count(), 2)
  const cta = tab.getByRole('link', { name: 'Explore the agenda' })
  assert.equal(await cta.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(39, 62, 127)')
  await capture(tab, 'conference')
  if (iteration) return (await import('./iteration.mjs')).iterate({
    session, call, current, worker, workerAccess, changeRole, original, river, page, tab, info, start, workspace, maker, restart, editorPage, urlFor,
  })
  await cta.click()
  await tab.waitForURL('**/agenda')
  await tab.getByText('Restoring the delta').waitFor()
  assert.match(await (await tab.reload()).text(), /Morning talks/)
  assert.equal(await tab.title(), 'Agenda · River Assembly')
  console.log('PASS private Preview and SSR agenda, anonymous denial')
  await assert.rejects(call(session, 'checkRelease', { id: info.id, target: 'staging' }))
  await changeRole('viewer')
  await assert.rejects(call(session, 'shareFirst', { id: info.id, checkpoint: info.checkpoint }))
  await assert.rejects(call(session, 'previewDraft', { id: info.id }))
  await expectForbidden(tab, tab.url(), () => tab.reload())
  await tab.close()
  await changeRole('participant')
  console.log('PASS session Preview revoked, Viewer share denied and no release before sharing')
  const other = await start()
  const third = await start()
  await assert.rejects(call(other, 'generateSession', conference, worker(session)))
  await assert.rejects(call(session, 'generateSession', conference, worker(other)))
  await assert.rejects(generate(session, conference))
  await assert.rejects(generate(other, conference), /capacity.*try again later/i)
  assert.equal((await call(other, 'sessionInfo')).creating, true)
  await page.goto('about:blank')
  await restart()
  await assert.rejects(generate(other, { ...conference, pages: [] }), /page data/i)
  assert.equal((await call(other, 'sessionInfo')).creating, true)
  await Promise.all([generate(other, { ...conference, description: 'x'.repeat(320) }), generate(third, conference)])
  const ids = await Promise.all([other, third].map(async s => (await call(s, 'sessionInfo')).id))
  assert.deepEqual(ids.sort(), ['river-assembly-2', 'river-assembly-3'])
  await assert.rejects(call(workspace, 'create', { name: conference.heading, goal: conference.description }))
  await page.goto('about:blank')
  await restart()
  await call(session, 'generateSession', conference, { kind: 'worker', session: sessionOf(session) })
  assert.deepEqual(await call(session, 'sessionInfo'), info)
  const recovered = await call(other, 'sessionInfo')
  const reopened = await call(other, 'draft', { id: recovered.id })
  assert.equal(reopened.base, recovered.checkpoint)
  assert.equal(reopened.copy.heading, 'River Assembly')
  assert.equal(reopened.copy.description.length, 320)
  assert(reopened.copy.audience.length <= 240)
  console.log('PASS materialize saved checkpoint after restart before first draft read')
  assert.deepEqual(await call(workspace, 'find', { query: '' }), [])
  assert.deepEqual(await call(workspace, 'websiteSessions'), [])
  console.log('PASS failed and concurrent same-name retries; legacy collision and restart')
  await assert.rejects(call(session, 'shareFirst', { id: info.id, checkpoint: 'outdated' }))
  await page.goto(urlFor(session))
  const share = page.getByRole('button', { name: 'Share first draft' })
  page.once('dialog', d => d.dismiss())
  await share.click()
  assert.deepEqual(await call(workspace, 'find', { query: '' }), [])
  page.once('dialog', d => d.accept())
  await share.click()
  await page.getByRole('button', { name: 'Website: River Assembly · river-assembly' }).waitFor()
  const cards = await call(workspace, 'find', { query: '' })
  assert.equal(cards.length, 1)
  assert.equal(cards[0].designSystem, 'Independent')
  await page.goto(catalogUrl)
  await openWebsite(page, cards[0].name)
  await page.getByRole('button', { name: 'Prepare preview' }).click()
  const open = page.getByRole('link', { name: 'Open preview in new tab' })
  await open.waitFor({ timeout: 90000 })
  const [sharedTab] = await Promise.all([page.context().waitForEvent('page'), open.click()])
  const agenda = sharedTab.getByRole('navigation').getByRole('link', { name: 'Agenda', exact: true })
  await agenda.click()
  await sharedTab.waitForURL('**/agenda')
  await sharedTab.getByText('Restoring the delta').waitFor()
  assert.equal(await sharedTab.title(), 'Agenda · River Assembly')
  await sharedTab.close()
  console.log('PASS shared Preview Agenda link, destination and title')
  const shared = await call(workspace, 'review', { id: info.id })
  assert.equal(shared.history[0].actor, member.person)
  assert.equal((await call(session, 'draft', { id: info.id })).copy.heading, 'River Assembly')
  await assert.rejects(call(session, 'shareFirst', { id: info.id, checkpoint: info.checkpoint }))
  assert.equal((await call(workspace, 'review', { id: info.id })).revision, shared.revision)
  console.log('PASS stale denial, Cancel, explicit initial sharing and replay denial')
  await page.goto('about:blank')
  await restart()
  const checks = await start()
  const historySize = () => Number(execFileSync('git', ['rev-list', '--count', '--all'],
    { cwd: process.env.PI_DOABLE_REPO, encoding: 'utf8' }))
  const interrupted = await start()
  const contender = await start()
  const estuary = { ...conference, name: 'Estuary' }
  const before = historySize()
  const retry = () => call(interrupted, 'generateSession', estuary, worker(interrupted))
  await interruptCheckpoint(retry)
  assert.equal(historySize(), before + 1)
  assert.equal((await call(interrupted, 'sessionInfo')).creating, true)
  await restart()
  await call(contender, 'generateSession', estuary, worker(contender))
  await retry()
  assert.equal((await call(contender, 'sessionInfo')).id, 'estuary')
  assert.equal((await call(interrupted, 'sessionInfo')).id, 'estuary-2')
  assert.equal(historySize(), before + 2, 'one reachable checkpoint per session after retry')
  assert.deepEqual(await call(workspace, 'find', { query: '' }), cards)
  console.log('PASS interrupted checkpoint retry after collision and restart')
  await assert.rejects(generate(checks, { ...river, cta: '   ' }), 'blank CTA must not bind')
  assert.equal((await call(checks, 'sessionInfo')).creating, true)
  console.log('PASS blank CTA rejected before binding')
  await routeFailures(input => generate(checks, input), conference)
  const cove = JSON.parse((await import('node:fs')).readFileSync('fixtures/cove.json', 'utf8'))
  const pin = 'faint@1.0.0'
  cove.brand = 'Faint Press'
  cove.pin = pin
  cove.tokens.accent = cove.tokens.paper
  await call(workspace, 'publishDesign', { source: JSON.stringify(cove) }, maker)
  await assert.rejects(generate(checks, { ...conference, designSystem: pin }), /contrast/i)
  assert.equal((await call(checks, 'sessionInfo')).creating, true)
  console.log('PASS unreadable pin does not bind')
  const waitlist = await start()
  const product = {
    name: 'Paper Atlas', heading: 'Keep every map in reach', description: 'Build your pocket library.',
    cta: 'Join the waitlist', assumptions: 'Local demonstration only.', designSystem: 'cove@1.0.0',
    illustration: 'orbit', home: [{ kind: 'cards', id: 'library', heading: 'Your maps', items: [
      { id: 'offline', title: 'Travel light', text: 'Keep the essentials together.' },
    ] }],
    signup: { label: 'Email address', confirmation: 'Test complete. No address saved.' },
    pages: [{ slug: 'questions', title: 'Questions', sections: [
      { kind: 'faq', id: 'access', heading: 'Access', items: [
        { id: 'when', title: 'When can I try it?', text: 'Dates to be announced.' },
      ] },
    ] }],
  }
  await assert.rejects(generate(waitlist, product), /design pin/i)
  const source = (await import('node:fs')).readFileSync('fixtures/cove.json', 'utf8')
  await call(workspace, 'publishDesign', { source }, maker)
  assert.equal((await call(waitlist, 'creationGuidance', { pin: product.designSystem })).untrustedGuidance, JSON.parse(source).guidance)
  assert.equal((await call(waitlist, 'creationGuidance', { pin: product.designSystem }, worker(waitlist))).untrustedGuidance, JSON.parse(source).guidance)
  const personal = await start()
  await generate(personal, { ...product, name: 'Personal sample' })
  await assert.rejects(call(personal, 'generateSession', conference, worker(personal)))
  assert.deepEqual(await call(personal, 'sessionInfo', undefined, worker(personal)), { project: workspace, creating: false })
  assert.deepEqual(await call(personal, 'sessionInfo', undefined, maker), { project: workspace, creating: false })
  await assert.rejects(call(personal, 'draft', { id: 'personal-sample' }, maker))
  await assert.rejects(call(personal, 'previewDraft', { id: 'personal-sample' }, maker))
  console.log('PASS personal draft isolated from worker and session maker')
  await script(product, 'Pinned')
  await editorPage.goto(urlFor(waitlist))
  await editorPage.getByText(/Current and future session readers and agents/).waitFor()
  await model.click()
  await editorPage.getByRole('option', { name: 'faux-1 Pinned' }).click()
  await editorPage.getByRole('textbox').fill('Build a Paper Atlas waitlist with an interactive FAQ. Use cove@1.0.0. Test only, do not store addresses.')
  await editorPage.getByRole('button', { name: 'Send', exact: true }).click()
  await editorPage.getByText('Waitlist draft checked.').waitFor({ timeout: 60000 })
  await editorPage.getByText('Session draft by Pi: Paper Atlas', { exact: false }).waitFor()
  await editorPage.close()
  await page.goto(urlFor(waitlist))
  const productTab = await preview('left', 'Preview session draft')
  await productTab.setViewportSize({ width: 375, height: 812 })
  await productTab.waitForLoadState('networkidle')
  assert.equal(await productTab.locator('article svg ellipse').count(), 1)
  assert.match(await productTab.locator('h1').evaluate(el => getComputedStyle(el).fontFamily), /serif/)
  await productTab.getByLabel('Email address').fill('tester@example.org')
  await productTab.getByRole('button', { name: product.cta }).click()
  await productTab.getByText(product.signup.confirmation).waitFor()
  assert(await productTab.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  assert.equal(await productTab.locator('main').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(244, 234, 219)')
  await capture(productTab, 'waitlist')
  await productTab.getByRole('link', { name: 'Questions' }).click()
  await productTab.getByText('When can I try it?').click()
  await productTab.getByText('Dates to be announced.').waitFor()
  assert.deepEqual(await call(workspace, 'find', { query: '' }), cards)
  console.log('PASS pinned mobile waitlist and interactive FAQ in populated project')
  const candidate = await call(waitlist, 'sessionInfo')
  await assert.rejects(call(waitlist, 'checkRelease', { id: candidate.id, target: 'staging' }),
    'no release candidate before explicit sharing')
  console.log('PASS private release checks unavailable')
  const pending = await start()
  await changeRole('viewer')
  await assert.rejects(generate(pending, conference))
  await assert.rejects(call(waitlist, 'shareFirst', { id: candidate.id, checkpoint: candidate.checkpoint }))
  await assert.rejects(call(waitlist, 'draft', { id: candidate.id }))
  await assert.rejects(call(waitlist, 'previewDraft', { id: candidate.id }))
  await expectForbidden(productTab, productTab.url(), () => productTab.reload())
  assert.deepEqual(await call(workspace, 'find', { query: '' }), cards)
  await page.getByText(/Session draft by Pi:/).waitFor({ state: 'hidden' })
  console.log('PASS Viewer denial including private generation and existing preview')
  await page.goto('about:blank')
  await restart()
  await changeRole('participant')
  await call(pending, 'generateSession', { ...conference, brand: 'Cove Press' }, worker(pending))
  const match = await call(pending, 'sessionInfo')
  assert.equal(match.id, 'river-assembly-4')
  assert.equal(match.designSystem, 'Independent')
  assert.deepEqual(match.suggestedPins, ['cove@1.0.0'])
  console.log('PASS recognized brand is a suggestion, not an implicit pin')
  console.log('PASS worker generation in populated project')
}
