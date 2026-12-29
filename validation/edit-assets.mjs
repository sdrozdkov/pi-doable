// Fixed synthetic input only. Never forward raw stylesheet text into Pi.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

export async function sampleAssets(browser) {
  const page = await browser.newPage({ offline: true, javaScriptEnabled: false })
  const { tokens } = JSON.parse(readFileSync('fixtures/cove.json', 'utf8'))
  const parse = (source) => page.evaluate((source) => {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(source)
    const [rule] = sheet.cssRules
    if (sheet.cssRules.length !== 1 || rule.selectorText !== '.sample' ||
        rule.style?.length !== 1 || rule.style[0] !== 'color' ||
        !/^rgb\(\d+, \d+, \d+\)$/.test(rule.style.color)) return null
    return rule.style.color
  }, source)
  assert.equal(await parse('.sample { padding: 8px }'), null)
  const color = await parse(`.sample { color: ${tokens.ink} }`)
  assert.equal(color, 'rgb(53, 36, 49)')
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 24
    const context = canvas.getContext('2d')
    context.fillStyle = '#352431'
    context.fillRect(0, 0, 24, 24)
    return canvas.toDataURL()
  })
  await page.close()
  const font = readFileSync('fixtures/dot.woff2').toString('base64')
  const assets = new Map([['dot', `data:font/woff2;base64,${font}`], ['tile', png]])
  const asset = (id) => {
    if (!assets.has(id)) throw Error('Unknown asset')
    return assets.get(id)
  }
  assert.throws(() => asset('unavailable'), /Unknown asset/)
  // One deliberate local decode failure, separate from the accepted asset.
  return `<style>@font-face{font-family:Dot;src:url(${asset('dot')})}
    #sample{color:${color};font-family:Dot}</style>
    <p id="sample">i<img alt="Tile" src="${asset('tile')}"></p>
    <img id="broken" alt="Missing" src="data:image/png;base64,AA==">
    <script>document.getElementById('broken').decode().catch(() => {
      document.getElementById('broken').replaceWith('Image unavailable')
    })</script>`
}
