// Only the checked-in starter and fixed synthetic inputs. Never start the relay.
import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const cwd = mkdtempSync(join(process.cwd(), '.edit-'))
const compose = (...args) =>
  execFileSync('docker', ['compose', '-p', `edit14-${process.pid}`, ...args], {
    cwd,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  })
// Time from inside the restricted site container, excluding docker exec startup.
const sample = readFileSync(new URL('./edit-sample.mjs', import.meta.url), 'utf8')
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.CHROME_BIN })
  for (const file of [
    'src',
    'compose.yaml',
    'Dockerfile',
    '.dockerignore',
    'vite.config.ts',
    'tsconfig.json',
    'package.json',
    'pnpm-lock.yaml',
  ])
    cpSync('../starter/' + file, join(cwd, file), { recursive: true })
  const start = performance.now()
  compose('up', '-d', '--build', 'site')
  console.log('compose ms', Math.round(performance.now() - start))
  const hero = join(cwd, 'src/hero.en.json')
  const copy = JSON.parse(readFileSync(hero, 'utf8'))
  const source = join(cwd, 'src/routes/index.tsx')
  const original = readFileSync(source, 'utf8')
  const brand = JSON.parse(readFileSync('fixtures/cove.json', 'utf8'))
  const font = readFileSync('fixtures/dot.woff2').toString('base64')
  const page = await browser.newPage({ javaScriptEnabled: false, offline: true })
  const image = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 800
    const context = canvas.getContext('2d')
    const data = context.createImageData(800, 800)
    let seed = 14
    for (let i = 0; i < data.data.length; i++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
      data.data[i] = i % 4 === 3 ? 255 : seed >>> 24
    }
    context.putImageData(data, 0, 0)
    return canvas.toDataURL()
  })
  const requests = []
  page.on('request', (request) => requests.push(request.resourceType()))
  let comparisons = 0,
    retained = 0
  async function geometry() {
    const rows = []
    for (const width of [390, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 })
      rows.push(
        await page.evaluate(async () => {
          await document.fonts.ready
          return [...document.querySelectorAll('main,main h1,main a,main p,main img,main svg')].map(
            (el) => {
              const { x, y, width, height } = el.getBoundingClientRect()
              return [el.localName, x, y, width, height, getComputedStyle(el).color, el.textContent]
            },
          )
        }),
      )
    }
    return rows
  }
  for (const fixture of ['starter', 'branded', 'asset-heavy']) {
    const heading = fixture === 'starter' ? copy.heading : fixture
    const t = performance.now()
    if (fixture !== 'starter') {
      writeFileSync(
        join(cwd, 'src/design.css'),
        `@font-face{font-family:Dot;src:url(data:font/woff2;base64,${font})} .brand-surface{background:${brand.tokens.ink};color:${brand.tokens.paper};font-family:${brand.tokens.font}} .brand-mark{font-family:Dot}.brand-action{border-radius:0}`,
      )
      writeFileSync(
        source,
        original
          .replace('gap-10', fixture === 'branded' ? 'gap-12' : 'gap-8')
          .replace(
            '<Art />',
            fixture === 'branded' ? '<Art />' : `<img alt="Sample" src="${image}" />`,
          ),
      )
      writeFileSync(hero, JSON.stringify({ ...copy, heading, brand: brand.brand }))
    }
    const { result, css, current, cpu } = JSON.parse(
      compose('exec', '-T', 'site', 'node', '--input-type=module', '-e', sample, heading),
    )
    console.log(
      heading,
      'batch ms',
      Math.round(performance.now() - t),
      'current bytes',
      current,
      cpu,
      'CSS',
      Buffer.byteLength(css),
    )
    assert(result[0].html.includes(heading))
    assert(result[1].html.includes('Who it’s for'))
    if (fixture !== 'starter') assert(css.includes(font) && css.includes(brand.tokens.ink))
    if (fixture === 'asset-heavy') assert(result[0].html.includes(image))
    for (const { html, ...row } of result) {
      // Fixture-only comparison: full SSR body vs an inert main, not a sanitizer.
      const body = await page.evaluate((html) => {
        const doc = new DOMParser().parseFromString(html, 'text/html')
        doc.querySelectorAll('script,link').forEach((el) => el.remove())
        return doc.body.innerHTML
      }, html)
      const head = `<!doctype html><html lang="en"><style>${css}</style><body>`
      await page.setContent(head + body)
      const baseline = await geometry()
      const main = await page.evaluate((image) => {
        const main = document.querySelector('main')
        for (const node of main.querySelectorAll('*')) {
          if (
            ![
              'div',
              'span',
              'h1',
              'p',
              'a',
              'img',
              'svg',
              'defs',
              'clipPath',
              'path',
              'g',
              'circle',
            ].includes(node.localName)
          )
            throw Error(node.localName)
          if (node.localName === 'img' && node.src !== image) throw Error('unexpected image')
          node.removeAttribute('href')
          for (const attr of node.getAttributeNames())
            if (
              ![
                'class',
                'aria-hidden',
                'alt',
                'src',
                'viewBox',
                'id',
                'd',
                'clip-path',
                'fill',
                'cx',
                'cy',
                'r',
              ].includes(attr)
            )
              node.removeAttribute(attr)
        }
        return main.outerHTML
      }, image)
      const candidate = head + main + '</body></html>'
      await page.setContent(candidate)
      assert.deepEqual(await geometry(), baseline)
      assert.deepEqual(requests, [])
      comparisons += 3
      const bytes = Buffer.byteLength(candidate)
      if (bytes <= 2097152) retained += bytes
      console.log(fixture, row.path, bytes > 2097152 ? 'over budget' : 'within budget', bytes)
      console.log(
        JSON.stringify({ ...row, bytes: Buffer.byteLength(html) }, (_, v) =>
          typeof v === 'number' ? +v.toFixed(3) : v,
        ),
      )
    }
  }
  console.log(comparisons, 'static layout comparisons; fitting bytes', retained)
} finally {
  try {
    compose('down', '-t', '1', '--rmi', 'local')
  } finally {
    rmSync(cwd, { recursive: true, force: true })
    await browser?.close()
  }
}
