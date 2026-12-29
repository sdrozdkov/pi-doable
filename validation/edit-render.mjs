// Only the checked-in starter and fixed synthetic inputs.
import { geometry } from './edit-geometry.mjs'
import { randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const root = mkdtempSync(join(process.cwd(), '.doable-edit-'))
const cwd = join(root, 'starter')
mkdirSync(cwd)
const key = randomBytes(32).toString('hex')
writeFileSync(join(root, 'key'), key, { mode: 0o600 })
const compose = (...args) =>
  execFileSync('docker', ['compose', '-p', `edit14-${process.pid}`, '--profile', 'gateway', ...args], {
    cwd,
    env: { ...process.env, PI_DOABLE_RELAY_KEY: key },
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
    'relay.mjs',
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
    fitting = 0
  const starterLayout = 'gap-10'
  for (const { fixture, heading, layout } of [
    { fixture: 'starter', heading: copy.heading, layout: starterLayout },
    { fixture: 'branded', heading: 'branded', layout: 'gap-12' },
    { fixture: 'asset-heavy', heading: 'asset-heavy', layout: 'gap-8' },
  ]) {
    const t = performance.now()
    if (fixture !== 'starter') {
      writeFileSync(
        join(cwd, 'src/design.css'),
        `@font-face{font-family:Dot;src:url(data:font/woff2;base64,${font})} .brand-surface{background:${brand.tokens.ink};color:${brand.tokens.paper};font-family:${brand.tokens.font}} .brand-mark{font-family:Dot}.brand-action{border-radius:0}`,
      )
      writeFileSync(
        source,
        original
          .replace(starterLayout, layout)
          .replace(
            '<Art />',
            fixture === 'branded' ? '<Art />' : `<img alt="Sample" src="${image}" />`,
          ),
      )
      writeFileSync(hero, JSON.stringify({ ...copy, heading, brand: brand.brand }))
    }
    const { result, css, current, cpu } = JSON.parse(
      compose('exec', '-T', 'site', 'node', '--input-type=module', '-e', sample, heading, layout),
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
    if (fixture === 'starter') compose('up', '-d', 'relay')
    execFileSync('sh', ['live.sh', root], {
      env: {
        PATH: process.env.PATH,
        PI_ROAM_ROOT: process.env.PI_ROAM_ROOT,
        CHROME_BIN: process.env.CHROME_BIN,
        EDIT_BASELINE: '1',
      },
      stdio: 'inherit',
    })
    const preview = JSON.parse(readFileSync(join(root, 'baseline.json'), 'utf8'))
    for (const { html, ...row } of result) {
      // Fixed fixture only: compiled CSS stays offline, never in a Widget.
      const head = `<!doctype html><html lang="en"><style>${css}</style><body>`
      const baseline = preview[row.path]
      const main = await page.evaluate(({ html, image }) => {
        const doc = new DOMParser().parseFromString(html, 'text/html')
        const main = doc.querySelector('main')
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
      }, { html, image })
      const candidate = head + main + '</body></html>'
      await page.setContent(candidate)
      assert.deepEqual(await geometry(page), baseline)
      assert.deepEqual(requests, [])
      comparisons += baseline.length
      const bytes = Buffer.byteLength(candidate)
      const fitsBudget = bytes <= 2097152
      if (fitsBudget) fitting += bytes
      console.log(fixture, row.path, fitsBudget ? 'within budget' : 'over budget', bytes)
      console.log(
        JSON.stringify({ ...row, bytes: Buffer.byteLength(html) }, (_, v) =>
          typeof v === 'number' ? +v.toFixed(3) : v,
        ),
      )
    }
  }
  console.log(comparisons, 'authenticated Preview comparisons; fitting bytes', fitting)
} finally {
  try {
    compose('down', '-t', '1', '--rmi', 'local')
  } finally {
    rmSync(root, { recursive: true, force: true })
    await browser?.close()
  }
}
