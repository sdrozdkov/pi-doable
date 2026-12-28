// Owner-installed process. No Pi state, network fetch, shared browser or Preview credentials.
import { chromium } from 'playwright-core'
import { readFile } from 'node:fs/promises'

const { html, css } = JSON.parse(await readFile('snapshot.json', 'utf8'))
const browser = await chromium.launch({
  executablePath: process.env.PI_DOABLE_CHROME,
  chromiumSandbox: true, timeout: 5000,
  args: ['--host-resolver-rules=MAP * ~NOTFOUND', '--disable-background-networking'],
})
const watchdog = setTimeout(() => void browser.close(), 10000)
try {
  const page = await browser.newPage({
    serviceWorkers: 'block', javaScriptEnabled: false, offline: true,
    viewport: { width: 1024, height: 640 }, deviceScaleFactor: 0.5,
  })
  page.setDefaultTimeout(5000)

  const policy = "default-src 'none'; style-src 'unsafe-inline' data:; img-src data:; font-src data:; base-uri 'none'; form-action 'none'"
  const url = 'https://snapshot.invalid/'
  await page.route('**/*', route => route.request().url() === url ? route.fulfill({
    contentType: 'text/html', headers: { 'Content-Security-Policy': policy },
    body: `<!doctype html><link rel="stylesheet" href="data:text/css;base64,${Buffer.from(css).toString('base64')}">${html}`,
  }) : route.abort())
  await page.goto(url)
  const image = await page.screenshot()
  // Prefer an embedded favicon. The starter instead supplies its brand mark.
  const link = await page.locator('link[rel~="icon"]').first().getAttribute('href', { timeout: 300 }).catch(() => '')
  const icon = await page.evaluate(href => {
    const mark = document.querySelector('.brand-mark')
    const embedded = /^data:image\/(png|webp);base64,[a-z0-9+/]+=*$/i.test(href)
    if (!embedded && !mark) return false
    const element = embedded ? document.createElement('img') : mark
    if (embedded) element.src = href
    document.body.replaceChildren(element)
    element.style.cssText = 'position:fixed;inset:0;width:48px;height:48px;display:block'
    return true
  }, link)
  console.log(image.toString('base64'))
  if (icon) console.log((await page.screenshot({ clip: { x: 0, y: 0, width: 48, height: 48 } })).toString('base64'))
} finally {
  clearTimeout(watchdog)
  await browser.close()
}
