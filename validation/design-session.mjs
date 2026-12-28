import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const cove = JSON.parse(readFileSync('fixtures/cove.json', 'utf8'))
const night = {
  brand: cove.brand, pin: 'cove@2.0.0',
  tokens: { paper: '#102330', ink: '#fffbee', accent: '#87f6b2', font: 'monospace' },
  components: { button: { css: 'border-radius: 24px; padding-inline: 23px; letter-spacing: 1px;' } },
  assets: { mark: 'M0 12L12 0L24 12L12 24Z' },
  guidance: 'Stack the heading over the action. Illustrate cards with orbits.',
  originals: { 'night.txt': 'Night edition: mint diamonds over midnight; monospaced display.' },
}
const capture = async (page, file) => {
  if (process.env.REDESIGN_EVIDENCE === '27')
    await page.screenshot({ path: `../evidence/27/${file}.png`, animations: 'disabled' })
}

async function compare(page, name, heading, design) {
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
    for (const width of [1280, 390]) {
      await preview.setViewportSize({ width, height: 844 })
      await preview.waitForLoadState('networkidle')
      assert(await preview.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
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
          assert.equal(await css('.brand-action', 'paddingInlineStart'), '23px')
          assert.equal(await css('.brand-action', 'letterSpacing'), '1px')
          assert.ok(await preview.locator('article ellipse').count())
        }
      }
      await capture(preview, `${name}-${route}-${width}`)
      console.log('PASS authenticated Preview', name, route, width)
    }
  }
  await preview.close()
}

export async function designSession({ call, workspace, maker, session, start, worker, river, editorPage: page, urlFor }) {
  const publish = design => call(workspace, 'publishDesign', { source: JSON.stringify(design), reviewedRights: true }, maker)
  await publish(cove)
  await call(session, 'generateSession', { ...river, designSystem: cove.pin }, worker(session))
  await page.goto(urlFor(session))
  await compare(page, 'print', river.heading, cove)
  const second = await start()
  await publish(night)
  await call(second, 'generateSession', { ...river, composition: 'stack', illustration: 'orbit', designSystem: night.pin }, worker(second))
  await page.goto(urlFor(second))
  await compare(page, 'night', river.heading, night)
}
