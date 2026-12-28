import { checkExpiredMiddleClick, checkPreviewExpiry, expectForbidden, openWebsite } from './navigation.mjs'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { routeFailures, interruptCheckpoint } from './generation-failures.mjs'
import { Catalog } from '../plugins/pi-doable/contract.ts'

export async function generateFlow({ editor, editorPage, page, catalogUrl, urlFor, script, changeRole, server, workspace, thing, ctx, sessionOf, member, restart }) {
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
  const historySize = () => Number(execFileSync('git', ['rev-list', '--count', '--all'],
    { cwd: process.env.PI_DOABLE_REPO, encoding: 'utf8' }))
  const interrupted = await start()
  const contender = await start()
  const estuary = { ...conference, name: 'Estuary' }
  const before = historySize()
  const retry = () => generate(interrupted, estuary)
  await interruptCheckpoint(retry)
  assert.equal(historySize(), before + 1)
  assert.equal((await call(interrupted, 'sessionInfo')).creating, true)
  await restart()
  await generate(contender, estuary)
  await retry()
  assert.equal((await call(contender, 'sessionInfo')).id, 'estuary')
  assert.equal((await call(interrupted, 'sessionInfo')).id, 'estuary-2')
  assert.equal(historySize(), before + 2, 'one reachable checkpoint per session after retry')
  assert.deepEqual(await call(workspace, 'find', { query: '' }), [])
  console.log('PASS interrupted checkpoint retry after collision and restart')
  await routeFailures(input => generate(session, input), conference)
  const cove = JSON.parse((await import('node:fs')).readFileSync('fixtures/cove.json', 'utf8'))
  const pin = 'faint@1.0.0'
  cove.brand = 'Faint Press'
  cove.pin = pin
  cove.tokens.accent = cove.tokens.paper
  await call(workspace, 'publishDesign', { source: JSON.stringify(cove) }, maker)
  await assert.rejects(generate(session, { ...conference, designSystem: pin }), /contrast/i)
  assert.equal((await call(session, 'sessionInfo')).creating, true)
  console.log('PASS unreadable pin does not bind')
  await script()
  await editorPage.goto(urlFor(session))
  await editorPage.getByText('Private generation is unavailable in chat', { exact: false }).waitFor()
  const model = editorPage.getByRole('combobox', { name: 'Model', exact: true })
  await model.click()
  await editorPage.getByRole('option', { name: 'faux-1 Faux' }).click()
  await model.filter({ hasText: 'faux-1' }).waitFor()
  const attach = editorPage.getByRole('button', { name: 'Attach files' })
  const prompt = editorPage.getByRole('textbox')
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
  await prompt.fill('Can I generate in this chat?')
  await editorPage.keyboard.press('Enter')
  await editorPage.getByText('Private generation unavailable in chat.').waitFor({ timeout: 30000 })
  await page.goto(urlFor(session))
  await page.getByText('Private generation unavailable in chat.').waitFor()
  assert.equal((await call(session, 'sessionInfo')).creating, true)
  await assert.rejects(generate(session, { ...river, cta: '   ' }), 'blank CTA must not bind')
  assert.equal((await call(session, 'sessionInfo')).creating, true)
  console.log('PASS blank CTA rejected before binding')
  await generate(session, { ...river, description: 'a'.repeat(241) })
  assert.deepEqual(await call(session, 'sessionInfo', undefined, maker), { project: workspace, creating: false })
  await assert.rejects(call(session, 'generate', conference, maker))
  await assert.rejects(call(session, 'draft', { id: 'river-assembly' }, maker))
  await assert.rejects(call(session, 'previewDraft', { id: 'river-assembly' }, maker))
  await editorPage.reload()
  await editorPage.getByText('Private generation unavailable in chat.').waitFor()
  assert.doesNotMatch(await editorPage.locator('body').innerText(), /River Assembly|Estuaries|Times are placeholders/)
  await editorPage.close()
  console.log('PASS chat gated; Participant owns draft, not Editor who made session')
  const info = await call(session, 'sessionInfo')
  assert.equal(info.id, 'river-assembly')
  assert.equal(info.assumptions, 'Times are placeholders.')
  const draft = await call(session, 'draft', { id: info.id })
  assert.equal(draft.copy.heading, 'River Assembly')
  assert.equal(draft.copy.description.length, 241)
  assert(draft.copy.audience.length <= 240)
  assert.equal(draft.base, info.checkpoint)
  assert.match(info.checkpoint, /^[a-f0-9]{40}$/)
  assert.deepEqual(await call(workspace, 'find', { query: '' }), [])
  console.log('PASS private checkpoint; empty catalog')
  const preview = async (button) => {
    const prepare = page.getByRole('button', { name: 'Preview my session draft' })
    const link = page.getByRole('link', { name: 'Open draft in new tab' })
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
  const tab = await preview('middle')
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
  await cta.click()
  await tab.waitForURL('**/agenda')
  await tab.getByText('Restoring the delta').waitFor()
  assert.match(await (await tab.reload()).text(), /Morning talks/)
  assert.equal(await tab.title(), 'Agenda · River Assembly')
  console.log('PASS private Preview and SSR agenda, anonymous denial')
  await tab.close()
  const other = await start()
  const third = await start()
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
  await generate(session, conference)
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
  assert.equal((await call(session, 'draft', { id: info.id })).copy.heading, 'River Assembly')
  await assert.rejects(call(session, 'shareFirst', { id: info.id, checkpoint: info.checkpoint }))
  assert.equal((await call(workspace, 'review', { id: info.id })).revision, shared.revision)
  console.log('PASS stale denial, Cancel, explicit initial sharing and replay denial')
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
  await generate(waitlist, product)
  await page.goto(urlFor(waitlist))
  const productTab = await preview('left')
  await productTab.setViewportSize({ width: 375, height: 812 })
  await productTab.waitForLoadState('networkidle')
  assert.equal(await productTab.locator('article svg ellipse').count(), 1)
  assert.match(await productTab.locator('h1').evaluate(el => getComputedStyle(el).fontFamily), /serif/)
  await productTab.getByLabel('Email address').fill('tester@example.org')
  await productTab.getByRole('button', { name: product.cta }).click()
  await productTab.getByText(product.signup.confirmation).waitFor()
  assert(await productTab.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  assert.equal(await productTab.locator('main').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(244, 234, 219)')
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
  await page.getByText(/Private draft:/).waitFor({ state: 'hidden' })
  console.log('PASS Viewer denial including private generation and existing preview')
  await page.goto('about:blank')
  await restart()
  await changeRole('participant')
  await generate(pending, { ...conference, brand: 'Cove Press' })
  const match = await call(pending, 'sessionInfo')
  assert.equal(match.id, 'river-assembly-4')
  assert.equal(match.designSystem, 'Independent')
  assert.deepEqual(match.suggestedPins, ['cove@1.0.0'])
  console.log('PASS recognized brand is a suggestion, not an implicit pin')
  console.log('PASS Participant generation in authorized earlier session')
}
