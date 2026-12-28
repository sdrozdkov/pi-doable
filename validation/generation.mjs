import { checkPreviewExpiry, expectForbidden } from './navigation.mjs'
import assert from 'node:assert/strict'
import { Catalog } from '../plugins/pi-doable/contract.ts'

export async function generateFlow({ page, urlFor, script, changeRole, server, workspace, thing, ctx, sessionOf, member, restart }) {
  const call = (where, method, input, principal = { kind: 'person', ...member }) =>
    server().host.root(async c => {
      const ref = await c.get(Catalog.contract, { workspace: where, thing })
      return input === undefined ? ref[method](c) : ref[method](input, c)
    }, ctx, { principal })
  const session = await call(workspace, 'startSession', {})
  const conference = {
    heading: 'River Assembly', description: 'A gathering of watershed researchers',
    cta: 'Explore the agenda', assumptions: 'Times are placeholders.',
    pages: [{ slug: 'agenda', title: 'Agenda', sections: [
      { id: 'morning', kind: 'schedule', heading: 'Morning talks', items: [
        { id: 'keynote', title: '10:00', text: 'Restoring the delta' },
      ] },
    ] }],
  }
  const generate = (where, input) => call(where, 'generate', input,
    { kind: 'worker', session: sessionOf(where) })
  await script({ ...conference, accent: '#273e7f', home: [
    { kind: 'cards', id: 'tracks', heading: 'Field tracks', items: [
      { id: 'estuaries', title: 'Estuaries', text: 'Compare coastal habitats.' },
      { id: 'sources', title: 'Headwaters', text: 'Trace seasonal snowmelt.' },
    ] },
  ] })
  await page.goto(urlFor(session))
  await page.getByText('Describe your website', { exact: false }).waitFor()
  const model = page.getByRole('combobox', { name: 'Model', exact: true })
  await model.click()
  await page.getByRole('option', { name: 'faux-1 Faux' }).click()
  await model.filter({ hasText: 'faux-1' }).waitFor()
  const attach = page.getByRole('button', { name: 'Attach files' })
  const prompt = page.getByRole('textbox')
  if (process.env.GENERATION === 'attachments') {
    await attach.waitFor()
    const image = await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#273e7f'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      return canvas.toDataURL().split(',')[1]
    })
    const chooser = page.waitForEvent('filechooser')
    await attach.click()
    await (await chooser).setFiles({ name: 'swatch.png', mimeType: 'image/png', buffer: Buffer.from(image, 'base64') })
    await page.getByText('swatch.png', { exact: false }).first().waitFor()
    console.log('PASS native image attached')
  } else console.log('SKIP native attachment unavailable with inherited device disabled')
  await prompt.fill('Make a River Assembly conference site with an agenda, using the blue reference (#273e7f).')
  await page.keyboard.press('Enter')
  await page.getByText('Generation request finished.').waitFor({ timeout: 30000 })
  const info = await call(session, 'sessionInfo')
  assert.equal(info.id, 'river-assembly')
  assert.equal(info.assumptions, 'Times are placeholders.')
  const draft = await call(session, 'draft', { id: info.id })
  assert.equal(draft.copy.heading, 'River Assembly')
  assert.equal(draft.base, info.checkpoint)
  assert.match(info.checkpoint, /^[a-f0-9]{40}$/)
  assert.deepEqual(await call(workspace, 'find', { query: '' }), [])
  console.log('PASS private checkpoint; empty catalog')
  const preview = async () => {
    const prepare = page.getByRole('button', { name: 'Preview my session draft' })
    const link = page.getByRole('link', { name: 'Open draft in new tab' })
    await checkPreviewExpiry(prepare, link, 'transit')
    const resume = page.getByRole('button', { name: 'Resume preview' })
    await checkPreviewExpiry(resume, link, 'sleep')
    await resume.click()
    await link.waitFor({ timeout: 90000 })
    const origin = new URL(await link.getAttribute('href')).origin
    const probe = await page.context().newPage()
    await expectForbidden(probe, origin + '/', () => probe.goto(origin))
    await probe.close()
    const [tab] = await Promise.all([page.context().waitForEvent('page'), link.click()])
    return tab
  }
  const tab = await preview()
  await tab.waitForLoadState('networkidle')
  await tab.getByRole('heading', { name: 'River Assembly' }).waitFor()
  assert.equal(await tab.getByRole('article').count(), 2)
  await tab.getByText('Compare coastal habitats.').waitFor()
  const cta = tab.getByRole('link', { name: 'Explore the agenda' })
  assert.equal(await cta.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(39, 62, 127)')
  await cta.click()
  await tab.waitForURL('**/agenda')
  await tab.getByText('Restoring the delta').waitFor()
  assert.match(await (await tab.reload()).text(), /Morning talks/)
  console.log('PASS private Preview and SSR agenda, anonymous denial')
  await tab.close()
  const other = await call(workspace, 'startSession', {})
  const third = await call(workspace, 'startSession', {})
  await assert.rejects(generate(other, conference), 'must validate before binding even when at Preview capacity')
  assert.equal((await call(other, 'sessionInfo')).creating, true)
  await page.goto('about:blank')
  await restart()
  await assert.rejects(generate(other, { ...conference, pages: [] }))
  assert.equal((await call(other, 'sessionInfo')).creating, true)
  await Promise.all([generate(other, conference), generate(third, conference)])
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
  const shared = await call(workspace, 'review', { id: info.id })
  assert.equal((await call(session, 'draft', { id: info.id })).copy.heading, 'River Assembly')
  await assert.rejects(call(session, 'shareFirst', { id: info.id, checkpoint: info.checkpoint }))
  assert.equal((await call(workspace, 'review', { id: info.id })).revision, shared.revision)
  console.log('PASS stale denial, Cancel, explicit initial sharing and replay denial')
  const waitlist = await call(workspace, 'startSession', {})
  const product = {
    name: 'Paper Atlas', heading: 'Keep every map in reach', description: 'Build your pocket library.',
    cta: 'Join the waitlist', assumptions: 'Local demonstration only.', designSystem: 'cove@1.0.0',
    signup: { label: 'Email address', confirmation: 'Test complete. No address saved.' },
    pages: [{ slug: 'questions', title: 'Questions', sections: [
      { kind: 'faq', id: 'access', heading: 'Access', items: [
        { id: 'when', title: 'When can I try it?', text: 'Dates to be announced.' },
      ] },
    ] }],
  }
  await assert.rejects(generate(waitlist, product), 'unknown pin must not silently fall back')
  const source = (await import('node:fs')).readFileSync('fixtures/cove.json', 'utf8')
  await call(workspace, 'publishDesign', { source })
  await generate(waitlist, product)
  await page.goto(urlFor(waitlist))
  const productTab = await preview()
  await productTab.setViewportSize({ width: 375, height: 812 })
  await productTab.waitForLoadState('networkidle')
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
  const pending = await call(workspace, 'startSession', {})
  await changeRole('viewer')
  await assert.rejects(generate(pending, conference))
  await assert.rejects(call(waitlist, 'shareFirst', { id: candidate.id, checkpoint: candidate.checkpoint }))
  await assert.rejects(call(waitlist, 'draft', { id: candidate.id }))
  await assert.rejects(call(waitlist, 'previewDraft', { id: candidate.id }))
  await expectForbidden(productTab, productTab.url(), () => productTab.reload())
  assert.deepEqual(await call(workspace, 'find', { query: '' }), cards)
  await page.getByText(/Private draft:/).waitFor({ state: 'hidden' })
  console.log('PASS Viewer denial including agent and existing preview')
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
