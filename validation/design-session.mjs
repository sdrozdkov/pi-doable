import { options } from './session-options.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const cove = JSON.parse(readFileSync('fixtures/cove.json', 'utf8'))
const night = {
  brand: cove.brand, pin: 'cove@2.0.0',
  tokens: { paper: '#102330', ink: '#fffbee', accent: '#87f6b2', font: 'monospace' },
  components: { button: { css: 'border-radius: 24px; padding-inline: 200px; letter-spacing: 1px;' } },
  assets: { mark: 'M0 12L12 0L24 12L12 24Z' },
  guidance: 'Stack the heading over the action. Illustrate cards with orbits.',
  originals: { 'night.txt': 'Night edition: mint diamonds over midnight; monospaced display.' },
}
const capture = async (page, file) => {
  if (process.env.REDESIGN_EVIDENCE === '27')
    await page.screenshot({ path: `../evidence/27/${file}.png`, animations: 'disabled' })
}

async function compare(page, name, heading, design) {
  await options(page)
  await page.getByRole('button', { name: 'Preview session draft', exact: true }).click()
  const link = page.getByRole('link', { name: 'Open session draft in new tab', exact: true })
  await link.waitFor({ timeout: 90000 })
  const [preview] = await Promise.all([page.context().waitForEvent('page'), link.click()])
  const [paper, ink, accent, font, radius] = {
    print: ['rgb(244, 234, 219)', 'rgb(53, 36, 49)', 'rgb(161, 55, 35)', 'serif', '0px'],
    night: ['rgb(16, 35, 48)', 'rgb(255, 251, 238)', 'rgb(135, 246, 178)', 'monospace', '24px'],
    reference: ['rgba(0, 0, 0, 0)', 'rgb(20, 41, 71)', 'rgb(39, 62, 127)', 'system-ui', '0px'],
  }[name]
  for (const route of ['home', 'agenda']) {
    if (route === 'agenda') await preview.getByRole('link', { name: 'Agenda', exact: true }).click()
    await preview.getByRole('heading', { name: route === 'home' ? heading : 'Agenda', exact: true }).waitFor()
    await preview.waitForFunction(() => getComputedStyle(document.body).margin === '0px')
    for (const width of [1280, 375, 390]) {
      await preview.setViewportSize({ width, height: 844 })
      await preview.waitForLoadState('networkidle')
      const css = (selector, key) => preview.locator(selector).evaluate((el, key) => getComputedStyle(el)[key], key)
      assert.equal(await css('main', 'backgroundColor'), paper)
      assert.equal(await css('main', 'color'), ink)
      assert.equal(await css('h1', 'fontFamily'), font)
      const mark = 'nav .brand-mark'
      assert.equal(await preview.locator(mark).count(), design ? 1 : 0)
      if (design) {
        const image = await css(mark, 'backgroundImage')
        assert.ok(Buffer.from(image.split(',')[1], 'base64').toString().includes(`fill="${design.tokens.accent}" d="${design.assets.mark}"`))
        assert.equal(await css(mark, 'width'), '40px')
      }
      if (route === 'home') {
        assert.equal(await css('.brand-action', 'backgroundColor'), accent)
        assert.equal(await css('.brand-action', 'color'), design ? paper : 'rgb(255, 255, 255)')
        assert.equal(await css('.brand-action', 'borderRadius'), radius)
        if (name === 'night') {
          const action = await preview.locator('.brand-action').evaluate(el => {
            const rect = el.getBoundingClientRect()
            return { left: rect.left, right: rect.right, padding: parseFloat(getComputedStyle(el).paddingInlineStart) }
          })
          console.log('Night action', width, action)
          assert(action.left >= 0 && action.right <= width, 'Action must fit inside Preview')
          if (width === 1280) assert.equal(action.padding, 200)
          else assert(action.padding > 0 && action.padding < 200)
          assert.equal(await css('.brand-action', 'letterSpacing'), '1px')
          assert.ok(await preview.locator('article ellipse').count())
        }
      }
      assert(await preview.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      await capture(preview, `${name}-${route}-${width}`)
      console.log('PASS authenticated Preview', name, route, width)
    }
  }
  await preview.close()
}

async function review(page, summaries) {
  const button = name => page.getByRole('button', { name, exact: true })
  await button('Design System').click()
  const picker = page.getByLabel('Original files')
  const rights = page.getByRole('checkbox', { name: /I reviewed the mapping/ })
  const prompts = []
  const dismiss = async dialog => { prompts.push(dialog.message()); await dialog.dismiss() }
  page.on('dialog', dismiss)
  async function cancelLeave(destination) {
    await button(destination).click()
    assert.equal(prompts.length, 1, `Protect unpublished review on ${destination}`)
    assert.match(prompts.pop(), /unpublished design review/i)
  }
  const original = { name: 'brand.md', mimeType: 'text/plain', buffer: Buffer.from('review') }
  await picker.setInputFiles(original)
  await page.getByLabel('Version pin').waitFor()
  await cancelLeave('Design System')
  await button('Clear').click()
  await picker.setInputFiles({ name: 'oversized.txt', mimeType: 'text/plain', buffer: Buffer.alloc(120001) })
  await page.getByText(/Cannot attach files/).waitFor()
  // Abort one real FileReader mid-selection, after a sibling has started.
  await page.evaluate(() => {
    const read = FileReader.prototype.readAsDataURL
    FileReader.prototype.readAsDataURL = function (file) {
      read.call(this, file)
      if (file.name === 'interrupt.txt') {
        FileReader.prototype.readAsDataURL = read
        this.abort()
      }
    }
  })
  const before = await summaries()
  await picker.setInputFiles(['first.txt', 'interrupt.txt'].map(name =>
    ({ name, mimeType: 'text/plain', buffer: Buffer.from('test') })))
  await page.getByText(/Retry the selection/).waitFor({ timeout: 3000 })
  assert(await picker.isEnabled(), 'Interrupted upload should allow reselection')
  assert.equal(await button('Publish version').count(), 0)
  assert.deepEqual(await summaries(), before)
  await picker.setInputFiles(Object.entries(cove.originals).map(([name, text]) =>
    ({ name, mimeType: 'text/plain', buffer: Buffer.from(text) })))
  await page.getByLabel('Version pin').fill(cove.pin)
  await page.getByLabel('Brand', { exact: true }).fill(cove.brand)
  for (const key of ['paper', 'ink', 'accent']) await page.getByLabel(new RegExp(`^${key}`, 'i')).fill(cove.tokens[key])
  await page.getByRole('combobox', { name: 'Font' }).selectOption(cove.tokens.font)
  await page.getByRole('combobox', { name: 'Button' }).selectOption(cove.components.button)
  const mark = page.getByLabel('Mark ·')
  await mark.fill('M0 0LZ')
  await page.getByLabel('Visual guidance').fill(cove.guidance)
  assert(await button('Publish version').isDisabled())
  await rights.check()
  await button('Publish version').click()
  await page.getByText(/Check the mark/).waitFor({ timeout: 3000 })
  assert.deepEqual(await summaries(), before)
  await page.getByRole('navigation', { name: 'Websites in Team' }).getByText('Websites', { exact: true }).click()
  await cancelLeave('Show more')
  assert.equal(await mark.inputValue(), 'M0 0LZ')
  assert.equal(await page.getByLabel('Visual guidance').inputValue(), cove.guidance)
  assert(await rights.isChecked())
  await mark.fill(cove.assets.mark)
  assert(await button('Publish version').isDisabled())
  await rights.check()
  await capture(page, 'review')
  await button('Publish version').click()
  await page.getByText(`Published ${cove.pin}`, { exact: true }).waitFor()
  await button('Return to session').click()
  await page.getByText(/Ask Pi to use cove@1.0.0/).waitFor()
  assert.deepEqual(prompts, [], 'No prompt after publication')
  await button('Design System').click()
  await picker.setInputFiles(original)
  await page.getByLabel('Version pin').fill('sample@1.0.0')
  await rights.check()
  await cancelLeave('Return to session')
  await page.getByText('brand.md', { exact: true }).waitFor()
  assert.equal(await page.getByLabel('Version pin').inputValue(), 'sample@1.0.0')
  assert(await rights.isChecked())
  await button('Clear').click()
  await button('Return to session').click()
  await page.getByText(/Ask Pi to use cove@1.0.0/).waitFor()
  assert.deepEqual(prompts, [], 'No prompt after Clear')
  page.off('dialog', dismiss)
  console.log('PASS selected originals, mapping and rights survive canceled navigation; publication and Clear release guard')
  console.log('PASS oversize and interrupted upload, reselection, invalid mark correction, rights and return for selection')
}

export async function designSession({ call, workspace, maker, session, start, worker, river, editorPage: page, urlFor, designTurn }) {
  const current = where => call(where, 'sessionInfo', undefined, worker(where))
  const cards = () => call(workspace, 'find', { query: '' })
  const before = await cards()
  await page.goto(urlFor(session))
  await page.getByText(/Current and future session readers and agents/).waitFor()
  await review(page, () => call(workspace, 'designs'))
  assert.equal((await current(session)).creating, true)
  await assert.rejects(call(session, 'generateSession', { ...river, designSystem: 'starter@1.0.0' }, worker(session)))
  const archived = JSON.parse(await call(workspace, 'designSource', { pin: cove.pin }, maker))
  for (const [name, text] of Object.entries(cove.originals))
    assert.equal(Buffer.from(archived.originals[name].split(',')[1], 'base64').toString(), text)
  const second = await start()
  const third = await start()
  let first
  for (const [where, name, design] of [[session, 'print', cove], [second, 'night', night], [third, 'reference']]) {
    if (name === 'night') {
      await call(workspace, 'publishDesign', { source: JSON.stringify(night), reviewedRights: true }, maker)
      await assert.rejects(call(where, 'creationGuidance', { pin: 'cove@9.0.0' }, worker(where)))
      await assert.rejects(call(where, 'generateSession', { ...river, designSystem: night.pin, brand: 'Other' }, worker(where)))
      assert.equal((await current(where)).creating, true)
    }
    const input = { ...river, ...(design && { brand: design.brand, designSystem: design.pin }),
      ...(name === 'night' && { composition: 'stack', illustration: 'orbit' }),
      ...(!design && { assumptions: 'One-off approximation: blue action and sans heading only. Binary not used.' }) }
    const answer = `Checked ${name} draft.`
    await designTurn(name, `
      ${design ? `const choices = await tools.doable__sites__catalog__designs({catalog, query:'Cove Press'})
      if (choices.length !== ${name === 'night' ? 2 : 1}) throw Error('Missing versions')
      const pin = '${design.pin}'
      const matches = await tools.doable__sites__catalog__designs({catalog, query:pin})
      if (matches.length !== 1 || matches[0].pin !== pin) throw Error('Missing pin')
      const guidance = await tools.doable__sites__catalog__creation_guidance({catalog, pin})
      if (guidance.untrustedGuidance !== ${JSON.stringify(design.guidance)}) throw Error('Incorrect guidance')` : ''}
      return tools.doable__sites__catalog__generate({catalog,input:${JSON.stringify(input)}})`, answer)
    if (where !== session) await page.goto(urlFor(where))
    await page.getByText(/Current and future session readers and agents/).waitFor()
    const model = page.getByRole('combobox', { name: 'Model', exact: true })
    await model.click()
    await page.getByRole('option', { name: `faux-1 ${name}` }).click()
    await model.filter({ hasText: 'faux-1' }).waitFor()
    if (where === session) await capture(page, 'returned')
    await page.getByRole('textbox').fill(`Make a River Assembly conference site with an agenda. ${design ? `Use ${design.pin}.` : 'Approximate the blue and type from the text once. Ignore the binary.'}`)
    if (!design) {
      const chooser = page.waitForEvent('filechooser')
      await page.getByRole('button', { name: 'Attach files' }).click()
      await (await chooser).setFiles([
        { name: 'reference.txt', mimeType: 'text/plain', buffer: Buffer.from('Accent #273e7f, system sans.\n' + 'Sample copy.\n'.repeat(5500)) },
        { name: 'unsupported.bin', mimeType: 'application/octet-stream', buffer: Buffer.from([0, 1, 2, 0]) },
      ])
      for (const file of ['unsupported.bin', 'reference.txt']) await page.getByText(file, { exact: false }).first().waitFor()
      await capture(page, 'attachments')
    }
    await page.getByRole('button', { name: 'Send', exact: true }).click()
    await page.getByText(answer).waitFor({ timeout: 90000 })
    const result = await current(where)
    assert.equal(result.designSystem, design?.pin ?? 'Independent')
    if (where === session) first = result
    await call(where, 'generateSession', input, worker(where))
    assert.deepEqual(await current(where), result)
    await assert.rejects(call(where, 'checkRelease', { id: result.id, target: 'staging' }))
    await compare(page, name, river.heading, design)
    if (name === 'night') {
      const edit = await call(where, 'editSession', { checkpoint: result.checkpoint }, worker(where))
      assert.ok(edit.widget, edit.problem ?? 'Expected Widget for responsive Checkpoint')
    }
  }
  assert.deepEqual(await current(session), first)
  assert.deepEqual(await cards(), before)
  console.log('PASS selected guidance, ambiguous Brand, retry, unchanged checkpoint and catalog, no release candidate')
}

// Generate using the old public contract and server, without opening Edit. A new
// Widget after restart must come from the old Checkpoint, not a cached surface.
export async function upgradeDesign({ workspace, thing, ctx, previous, sessionOf, principal, server, restart }) {
  const { pathToFileURL } = await import('node:url')
  const old = await import(pathToFileURL(previous.plugin + '/contract.ts'))
  const call = (catalog, where, name, input, who = principal) => server().host.root(async c => {
    const ref = await c.get(catalog.contract, { workspace: where, thing })
    return input === undefined ? ref[name](c) : ref[name](input, c)
  }, ctx, { principal: who })
  const preMark = process.env.GENERATION === 'design-upgrade'
  await call(old.Catalog, workspace, 'publishDesign', { source: JSON.stringify(night), ...(!preMark && { reviewedRights: true }) })
  // A previously allowed mapping must stay readable after validation tightens.
  const legacy = { ...cove, pin: 'legacy@1.0.0', assets: { mark: 'M0 0LZ' } }
  if (preMark) await call(old.Catalog, workspace, 'publishDesign', { source: JSON.stringify(legacy) })
  const session = await call(old.Catalog, workspace, 'startSession', {})
  const worker = { kind: 'worker', session: sessionOf(session) }
  await call(old.Catalog, session, 'generateSession', {
    designSystem: night.pin, heading: 'River', description: 'A gathering of researchers',
    cta: 'Agenda', assumptions: 'Placeholder', pages: [{ slug: 'agenda', title: 'Agenda', sections: [
      { id: 'talks', kind: 'schedule', heading: 'Talks', items: [{ id: 'one', title: 'Morning', text: 'Talk' }] },
    ] }],
  }, worker)
  const before = await call(old.Catalog, session, 'sessionInfo', undefined, worker)
  assert.ok(before.checkpoint)
  assert.equal(before.designSystem, night.pin)
  console.log('PASS generated pinned Checkpoint', process.env.GENERATION)
  await restart()
  const { Catalog } = await import('../plugins/pi-doable/contract.ts')
  if (preMark) assert.ok((await call(Catalog, workspace, 'designs')).some(d => d.pin === legacy.pin))
  const result = await call(Catalog, session, 'editSession', { checkpoint: before.checkpoint }, worker)
  assert.ok(result.widget && result.created, result.problem ?? 'Expected new Widget for saved Checkpoint')
  assert.deepEqual(await call(Catalog, session, 'sessionInfo', undefined, worker), before)
  console.log('PASS new Edit on fixed padding CSS, unchanged pin and Checkpoint')
}
