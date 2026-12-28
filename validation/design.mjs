import { openWebsite, existingWebsite } from './navigation.mjs'
import assert from 'node:assert/strict'
import { readFileSync, mkdirSync } from 'node:fs'
export async function catalogFlow({ page, context, width, pi, path, role, origin }) {
  page.setDefaultTimeout(12000)
  const shot = async (tab, name) => {
    if (!process.env.EVIDENCE) return
    mkdirSync('../evidence/5', { recursive: true })
    await tab.screenshot({ path: `../evidence/5/${name}-${width}.png` })
  }
  await page.goto(pi + path)
  const button = (name, scope = page) => scope.getByRole('button', { name, exact: true })
  const card = (name) =>
    page.getByRole('article').filter({ has: page.getByRole('heading', { name }) })
  const systems = button('Design System')
  async function preview(name, next = false) {
    await button('Prepare preview', card(name)).click()
    const open = card(name).getByRole('link', { name: 'Open preview in new tab' })
    await open.waitFor({ timeout: 95000 })
    const [tab] = await Promise.all([context.waitForEvent('page'), open.click()])
    await tab.getByRole('heading', { name }).waitFor()
    await tab.waitForLoadState('networkidle')
    assert(new URL(tab.url()).host.endsWith('.' + new URL(origin).host))
    const action = tab.getByRole('link', { name: 'Find out more' })
    assert.equal(
      await action.evaluate((el) => getComputedStyle(el).backgroundColor),
      next ? 'rgb(42, 69, 240)' : 'rgb(161, 55, 35)',
    )
    assert.equal(
      await action.evaluate((el) => getComputedStyle(el).borderTopLeftRadius),
      next ? '999px' : '6px',
    )
    if (!next) {
      assert.equal(await action.evaluate((el) => getComputedStyle(el).letterSpacing), '2px')
      assert.equal(
        await tab.evaluate(async () => (await document.fonts.load('16px BrandFont', 'i')).length),
        1,
      )
      assert.match(await action.evaluate((el) => getComputedStyle(el).fontFamily), /BrandFont/)
    }
    assert.match(
      await tab
        .locator('main span')
        .first()
        .evaluate((el) => getComputedStyle(el).backgroundImage),
      /data:image\/svg/,
    )
    assert(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await shot(tab, next ? 'updated' : 'pinned')
    return tab
  }
  let last
  if (role === 'editor') {
    const source = readFileSync('fixtures/cove.json', 'utf8')
    const publish = async (input, pin) => {
      await systems.click()
      await page.getByRole('heading', {name:'Design System', exact:true}).waitFor()
      await page.getByText('Loading versions…').waitFor({ state:'hidden' })
      const legacy = page.getByText('Design systems', { exact:true })
      if (await legacy.isVisible()) await legacy.click()
      const json = page.getByLabel('Adaptation JSON')
      const { originals, ...reviewed } = JSON.parse(input)
      if (pin === 'cove@1.0.0') {
        reviewed.tokens.font = { woff2: 'dot.woff2', fallback: 'serif' }
        const css = 'border-radius: 6px; letter-spacing: 2px;'
        originals['theme.css'] += `\n.cta { ${css} }`
        reviewed.components.button = { css }
      }
      await page.getByLabel('Original files').setInputFiles([
        { name: 'dot.woff2', mimeType: 'font/woff2', buffer: readFileSync('fixtures/dot.woff2') },
        ...Object.entries(originals).map(([name, text]) => ({
          name,
          mimeType: 'text/plain',
          buffer: Buffer.from(text),
        })),
      ])
      await page.getByText('5 files attached. Review the adaptation before publishing.').waitFor()
      if (await button('Edit JSON').isVisible()) {
        await button('Edit JSON').click()
        await json.fill(JSON.stringify(reviewed))
        await page.getByRole('checkbox', { name: /I reviewed the mapping/ }).check()
      } else {
        const attached = JSON.parse(await json.inputValue()).originals
        assert.equal(Buffer.from(attached['button.jsx'].split(',')[1], 'base64').toString(), originals['button.jsx'])
        await json.fill(JSON.stringify({ ...reviewed, originals: attached }))
      }
      await button('Publish version').click()
      await page.getByText(`Published ${pin}`, { exact: true }).waitFor()
      await shot(page, 'library')
      await page.goto(pi + path)
    }
    await publish(source, 'cove@1.0.0')
    for (const [name, goal] of [
      ['First Editions', 'Discover rare works from our independent bookshop.'],
      ['Print Club', 'A weekend of ink and paper with local artists.'],
    ]) {
      await existingWebsite(page, name, goal, 'cove@1.0.0')
      await card(name).getByText(/Cove Press .*cove@1\.0\.0/).waitFor()
    }
    await publish(
      source
        .replace('1.0.0', '2.0.0')
        .replace('#a13723', '#2a45f0')
        .replace('square', 'pill')
        .replace('serif', 'system-ui'),
      'cove@2.0.0',
    )
    await openWebsite(page, 'First Editions')
    await preview('First Editions')
    await card('First Editions').getByText('Change version').click()
    await button('Apply to shared website', card('First Editions')).click()
    await card('First Editions').getByText('Cove Press · first-editions · cove@2.0.0').waitFor()
    await openWebsite(page, 'Print Club')
    await card('Print Club').getByText('Cove Press · print-club · cove@1.0.0').waitFor()
    await shot(page, 'adoption')
    await openWebsite(page, 'First Editions')
    last = await preview('First Editions', true)
  } else {
    await openWebsite(page, 'Print Club')
    await card('Print Club').getByText('Cove Press · print-club · cove@1.0.0').waitFor()
    assert.equal(await button('Publish version').count(), 0)
    last = await preview('Print Club')
  }
  console.log('PASS design previews', role)
  return last
}
