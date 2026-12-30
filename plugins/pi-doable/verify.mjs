// Owner-installed verifier. Only this process talks to the private relay. Chromium
// sees an offline, disposable origin and never receives a relay URL or credential.
import { get } from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright-core'

const origin = 'https://candidate.invalid'
const policy = [
  "default-src 'none'", "script-src 'self' 'unsafe-inline'", "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:", "font-src 'self' data:", "media-src 'self' blob:",
  "sandbox allow-scripts allow-same-origin", "base-uri 'none'", "form-action 'none'", "connect-src 'self' wss://candidate.invalid",
].join('; ')
const viewports = [{ width: 1440, height: 900 }, { width: 390, height: 844 }]
const report = { passed: false, issues: [], captures: [] }

function staticAsset(type, path, search) {
  // Vite imports the URL module as script, then the viewer fetches the file.
  if (/^\/src\/models\/[a-zA-Z0-9_-]+\.glb$/.test(path)) {
    if (type === 'fetch') return !search
    const query = new URLSearchParams(search)
    return type === 'script' && query.has('url') && [...query.keys()].every(key =>
      ['import', 'url', 'no-inline', 't', 'v'].includes(key))
  }
  if (path.startsWith('/_preview/')) return false
  switch (type) {
    case 'script': return /\.(?:[cm]?[jt]sx?|css|json|svg)$/.test(path) ||
      /^\/(?:@vite\/client|@react-refresh|@id\/.+)$/.test(path)
    case 'stylesheet': return path.endsWith('.css')
    case 'image': return /\.(?:avif|gif|ico|jpe?g|png|svg|webp)$/i.test(path)
    case 'media': return /\.(?:mp[34]|ogg|wav|webm)$/i.test(path)
    case 'font': return /\.(?:woff2?|ttf|otf)$/i.test(path)
    default: return false
  }
}

// No route.continue(), redirect following, browser-supplied headers, cookies,
// response scripts in headers, proxy environment or body forwarding.
function readRelay(target, authorization, path, type) {
  // Vite distinguishes direct CSS loads from JS imports by the Accept header.
  const accept = type === 'document' ? 'text/html' : type === 'stylesheet' ? 'text/css' : '*/*'
  return new Promise((resolve, reject) => {
    const request = get(target, {
      path, agent: false, signal: AbortSignal.timeout(12000),
      headers: { authorization, accept },
    }, response => {
      const chunks = []
      let bytes = 0
      response.on('data', chunk => {
        if ((bytes += chunk.length) > 8 * 1024 * 1024) response.destroy(Error())
        else chunks.push(chunk)
      })
      response.on('error', reject)
      response.on('end', () => {
        const contentType = response.headers['content-type'] ?? 'application/octet-stream'
        if (response.statusCode !== 200 || (accept !== '*/*' && contentType.split(';')[0].trim().toLowerCase() !== accept)) reject(Error())
        else resolve({ contentType, body: Buffer.concat(chunks) })
      })
    })
    request.on('error', reject)
  })
}

async function isolate(context, page, { paths, target, authorization }, issue) {
  // Playwright mocks the handshake (including Vite HMR); never connectToServer.
  await context.routeWebSocket(/.*/, () => {})
  let requests = 0
  await context.route(/.*/, async route => {
    const request = route.request()
    const url = new URL(request.url())
    const document = request.resourceType() === 'document'
    const allowed = url.origin === origin && url.protocol === 'https:' && !url.username && !url.password &&
      request.method() === 'GET' && !url.pathname.startsWith('//') &&
      !/%(?:2f|5c|2e|25|00)/i.test(url.pathname) &&
      (document ? paths.includes(url.pathname) && !url.search && request.frame() === page.mainFrame()
        : staticAsset(request.resourceType(), url.pathname, url.search))
    if (!allowed || ++requests > 400) {
      issue('Blocked non-static or out-of-scope request')
      return route.abort()
    }
    try {
      const response = await readRelay(target, authorization, url.pathname + url.search, request.resourceType())
      await route.fulfill({ ...response, headers: { 'Content-Security-Policy': policy } })
    } catch {
      issue(document ? 'Page load failed' : 'Asset load failed')
      await route.abort().catch(() => {})
    }
  })
  context.on('page', popup => {
    issue('Unexpected popup')
    void popup.close().catch(() => {})
  })
  page.on('framenavigated', frame => {
    const url = new URL(frame.url())
    if (frame !== page.mainFrame() || url.origin !== origin || url.protocol !== 'https:' ||
      !paths.includes(url.pathname) || url.search) issue('Unexpected navigation')
  })
  page.on('pageerror', () => issue('Uncaught JavaScript error'))
  page.on('console', message => { if (message.type() === 'error') issue('Console error') })
  page.on('dialog', dialog => { issue('Unexpected dialog'); void dialog.dismiss().catch(() => {}) })
}

// Resize and check actual pixels outside the candidate context. No candidate
// script can write to the evidence canvas or return text instead of JPEG bytes.
async function photograph(page, studio, budget, issue, clip) {
  const png = await page.screenshot({ clip })
  const { blank, image } = await studio.evaluate(async ({ data, budget }) => {
    const photo = new Image()
    photo.src = 'data:image/png;base64,' + data
    await photo.decode()
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    canvas.width = photo.width
    canvas.height = photo.height
    ctx.drawImage(photo, 0, 0)
    const pixels = ctx.getImageData(0, 0, photo.width, photo.height).data
    const blank = !pixels.some((value, i) => Math.abs(value - pixels[i % 4]) > 20)
    if (!budget) return { blank }
    for (const [scale, quality] of [[1, .84], [1, .62], [.8, .55], [.65, .45], [.5, .35]]) {
      canvas.width = photo.width * scale
      canvas.height = photo.height * scale
      ctx.drawImage(photo, 0, 0, canvas.width, canvas.height)
      const image = canvas.toDataURL('image/jpeg', quality).split(',')[1]
      if (image.length <= budget) return { blank, image }
    }
    throw Error()
  }, { data: png.toString('base64'), budget })
  if (blank) issue(clip ? 'Blank WebGL canvas' : 'Blank viewport')
  return image
}

// Observe existing contexts only: probing every canvas with getContext would
// claim unused canvases and break later 2D rendering. No host bindings or data.
function watchWebGL() {
  const contexts = new WeakMap()
  const original = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (...args) {
    const context = original.apply(this, args)
    if (['webgl', 'webgl2', 'experimental-webgl'].includes(args[0]) && (context || !contexts.has(this))) {
      contexts.set(this, context)
    }
    return context
  }
  window.__viewerGL = canvas => {
    const context = contexts.get(canvas)
    return context === undefined ? null : !!context && !context.isContextLost()
  }
}

async function models(page, studio, checks, issue) {
  let failed = false
  const fail = reason => { failed = true; issue(reason) }
  const viewers = page.locator('[data-model-state]')
  if (await viewers.count()) {
    await page.waitForFunction(() => !document.querySelector('[data-model-state="loading"]')).catch(() => {})
    if (await viewers.evaluateAll(nodes => nodes.some(node => node.dataset.modelState !== 'ready' ||
      !window.__viewerGL(node.querySelector('canvas'))))) fail('WebGL model failed to load')
  }
  const canvases = page.locator('canvas')
  const indices = await canvases.evaluateAll(nodes => nodes.flatMap((node, index) =>
    window.__viewerGL(node) === null ? [] : [index]).slice(0, 9))
  if (!Array.isArray(indices) || indices.length > 8) return fail('Too many WebGL canvases to verify')
  for (const index of indices) {
    const canvas = canvases.nth(index)
    if (!await canvas.evaluate(node => window.__viewerGL(node))) { fail('WebGL context unavailable'); continue }
    if (!await canvas.evaluate(node => node.checkVisibility({ opacityProperty: true, visibilityProperty: true }))) {
      fail('Hidden WebGL canvas')
      continue
    }
    await canvas.scrollIntoViewIfNeeded()
    const box = await canvas.boundingBox()
    const { width, height } = page.viewportSize()
    const x = Math.max(0, box.x), y = Math.max(0, box.y)
    const w = Math.min(width, box.x + box.width) - x, h = Math.min(height, box.y + box.height) - y
    if (w < 2 || h < 2) { fail('WebGL canvas outside viewport'); continue }
    await photograph(page, studio, 0, fail, { x, y, width: w, height: h })
  }
  if (indices.length) {
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
    if (!failed) checks.push('WebGL model rendered')
  }
}

async function layout(page, issue) {
  const state = await page.evaluate(width => ({
    overflow: document.documentElement.scrollWidth > width + 1,
    missingStyles: [...document.querySelectorAll('link[rel~=stylesheet]')].some(link =>
      !link.disabled && matchMedia(link.media || 'all').matches && !link.sheet),
    broken: [...document.images].some(img => img.currentSrc && img.complete && !img.naturalWidth),
    scrollable: document.documentElement.scrollHeight > innerHeight + 1,
  }), page.viewportSize().width)
  if (state.overflow) issue('Horizontal overflow')
  if (state.missingStyles) issue('Stylesheet unavailable')
  if (state.broken) issue('Broken image')
  return state.scrollable
}

async function motion(page, checks, issue) {
  const progress = await page.evaluate(async () => {
    const running = document.getAnimations().filter(a => a.playState === 'running' && a.playbackRate)
    if (!running.length) return 'none'
    const times = running.map(a => a.currentTime)
    await new Promise(resolve => setTimeout(resolve, 150))
    return running.some((a, i) => a.currentTime !== times[i] || a.playState === 'finished') ? 'moving' : 'still'
  })
  if (progress === 'still') issue('Running animation did not advance')
  if (progress === 'moving' && !checks.includes('Animation advanced')) checks.push('Animation advanced')
}

async function exercise(page, paths, route, mobile, checks, issue) {
  const activate = async control => {
    if (mobile) return control.tap()
    await control.hover()
    await motion(page, checks, issue)
    await control.click()
  }
  const links = page.locator('a[href]:visible')
  const linkIndex = () => links.evaluateAll((nodes, paths) => nodes.findIndex(link =>
    !link.closest('form') && link.origin === location.origin && paths.includes(link.pathname) &&
    !link.search && link.href !== location.href && !link.hasAttribute('download') &&
    !link.target && !link.matches('[aria-disabled=true]')), paths)
  const hasLink = (await linkIndex()) >= 0
  await page.keyboard.press('Tab')
  if (await page.evaluate(() => document.activeElement !== document.body)) checks.push('Tab moved focus')
  const controls = page.locator('summary:visible, button:visible:enabled, [role=button]:visible, input[type=checkbox]:visible:enabled')
  const action = await controls.evaluateAll(nodes => nodes.findIndex(node =>
    !node.closest('form,a') && !node.form && !node.matches('[disabled],[aria-disabled=true]')))
  if (Number.isSafeInteger(action) && action >= 0) {
    const control = controls.nth(action)
    await control.scrollIntoViewIfNeeded()
    const state = () => page.evaluate(() => [location.href, document.body.innerHTML.slice(0, 500000),
      document.querySelectorAll(':checked').length, scrollY].join('\n'))
    const before = await state()
    await activate(control)
    await delay(80)
    await motion(page, checks, issue)
    await delay(250)
    if (before === await state()) issue('Click produced no observed change')
    else checks.push(mobile ? 'Tap changed page state' : 'Click changed page state')
    await layout(page, issue)
    // Test pre-existing navigation on the pristine route, not through a modal.
    // Otherwise check for a link newly revealed by e.g. a menu toggle.
    if (hasLink) {
      await page.goto(origin + route, { timeout: 12000 })
      await delay(350)
    }
  }
  const index = await linkIndex()
  if (!Number.isSafeInteger(index) || index < 0) {
    checks.push(action < 0 ? 'No eligible local click target' : 'No eligible local link')
    return
  }
  const link = links.nth(index)
  const expected = await link.evaluate(node => node.href)
  await activate(link)
  await delay(350)
  if (page.url() !== expected) issue('Link did not reach its destination')
  else if (await page.evaluate(() => location.hash && !document.querySelector(':target') && location.hash !== '#top')) {
    issue('Link target missing')
  } else checks.push(mobile ? 'Tapped link reached its destination' : 'Clicked link reached its destination')
  await layout(page, issue)
}

async function inspect(browser, studio, input, route, viewport) {
  const { width } = viewport
  const checks = [], images = []
  const issue = text => {
    const message = `${route} (${width}px): ${text}`
    if (report.issues.length < 128 && !report.issues.includes(message)) report.issues.push(message)
  }
  const mobile = width === 390
  const context = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile,
    serviceWorkers: 'block', acceptDownloads: false, offline: true })
  try {
    const page = await context.newPage()
    page.setDefaultTimeout(3000)
    await page.addInitScript(watchWebGL)
    await isolate(context, page, input, issue)
    await page.goto(origin + route, { timeout: 16000 })
    if (page.url() !== origin + route) issue('Unexpected navigation')
    await motion(page, checks, issue)
    await delay(350)
    await models(page, studio, checks, issue)
    const scrollable = await layout(page, issue)
    const budget = Math.floor(1300000 / (input.paths.length * 2 * (scrollable ? 2 : 1)))
    images.push(await photograph(page, studio, budget, issue))
    if (scrollable) {
      for (const fraction of [.5, 1]) {
        await page.evaluate(f => window.scrollTo({ top: document.documentElement.scrollHeight * f, behavior: 'instant' }), fraction)
        await delay(180)
        await motion(page, checks, issue)
        await layout(page, issue)
      }
      if (await page.evaluate(() => scrollY > 0)) checks.push('Scrolled to lower content')
      else issue('Page did not scroll')
      images.push(await photograph(page, studio, budget, issue))
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
    } else checks.push('Single viewport')
    await exercise(page, input.paths, route, mobile, checks, issue)
    if (!checks.includes('Animation advanced')) checks.push('No advancing animation sampled')
  } catch {
    issue('Browser verification incomplete')
  } finally {
    await context.close()
    report.captures.push({ route, width, images, checks })
  }
}

async function verify(input) {
  const { paths, target, authorization } = input
  if (!Array.isArray(paths) || paths.length < 1 || paths.length > 7 ||
    paths.some(path => typeof path !== 'string' || path.length > 81 || !/^\/[a-z0-9-]*$/.test(path)) ||
    typeof target !== 'string' || !/^http:\/\/127\.0\.0\.1:\d{1,5}\/?$/.test(target) ||
    typeof authorization !== 'string' || !authorization) throw Error()
  const browser = await chromium.launch({
    executablePath: process.env.PI_DOABLE_CHROME, chromiumSandbox: true, headless: true, timeout: 8000,
    args: ['--host-resolver-rules=MAP * ~NOTFOUND', '--disable-background-networking',
      '--proxy-server=http://unreachable.invalid:1', '--proxy-bypass-list=<-loopback>',
      '--force-webrtc-ip-handling-policy=disable_non_proxied_udp'],
  })
  const watchdog = setTimeout(() => void browser.close(), 65000)
  try {
    const studio = await browser.newPage({ offline: true })
    for (const route of paths) {
      for (const viewport of viewports) await inspect(browser, studio, input, route, viewport)
    }
    report.passed = !report.issues.length
  } finally {
    clearTimeout(watchdog)
    await browser.close()
  }
}

try {
  let json = ''
  for await (const chunk of process.stdin) json += chunk
  await verify(JSON.parse(json))
  const output = JSON.stringify(report)
  if (Buffer.byteLength(output) > 1400000) throw Error()
  process.stdout.write(output)
} catch {
  process.stdout.write(JSON.stringify({ passed: false, issues: ['Isolated browser verification unavailable'], captures: [] }))
}
