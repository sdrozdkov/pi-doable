import { test, expect } from 'vitest'
import { chromium } from 'playwright'
import { createServer } from 'node:tls'
import { connect } from 'node:net'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdtempSync, cpSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { startPreview } from '../plugins/pi-doable/gateway.ts'

// The Pi page is simulated; this covers the actual secure-cookie handoff,
// Docker networking, SSR, Vite upgrade and reload, not Pi sign-in itself.
test.skipIf(process.env.COMPOSE_SMOKE !== '1')(
  'desktop and phone preview the running starter and see edits',
  async ({ onTestFinished }) => {
    const dir = mkdtempSync(join(process.cwd(), '.doable-'))
    const relayKey = randomBytes(32).toString('hex')
    const run = (cmd: string, ...args: string[]) =>
      execFileSync(cmd, args, { cwd: dir, env: { ...process.env, PI_DOABLE_RELAY_KEY: relayKey } })
    const compose = (...args: string[]) =>
      run('docker', 'compose', '-p', `doable-test-${process.pid}`, '--profile', 'gateway', ...args)
    onTestFinished(() => {
      try {
        compose('down', '-t', '1')
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })
    cpSync(new URL('../starter/', import.meta.url), dir, {
      recursive: true,
      filter: (p) => !/(node_modules|dist|\.tanstack)$/.test(p),
    })
    compose('up', '-d', '--build', 'relay')

    const upstream = 'http://127.0.0.1:5174'
    await expect
      .poll(
        async () =>
          fetch(upstream)
            .then((r) => r.status)
            .catch(() => 0),
        { timeout: 15000 },
      )
      .toBe(401)
    await expect
      .poll(
        async () =>
          fetch(upstream, { headers: { authorization: `Bearer ${relayKey}` } })
            .then((r) => r.status)
            .catch(() => 0),
        { timeout: 15000 },
      )
      .toBe(200)
    run(
      'openssl',
      'req',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-x509',
      '-days',
      '1',
      '-subj',
      '/CN=127.0.0.1',
      '-keyout',
      'key.pem',
      '-out',
      'cert.pem',
    )
    let port: number
    const ingress = createServer(
      { key: readFileSync(join(dir, 'key.pem')), cert: readFileSync(join(dir, 'cert.pem')) },
      (socket) => {
        const proxy = connect(port, '127.0.0.1')
        proxy.on('error', () => socket.destroy())
        socket.on('error', () => proxy.destroy())
        socket.pipe(proxy).pipe(socket)
      },
    )
    ingress.listen(0, '127.0.0.1')
    await once(ingress, 'listening')
    const address = ingress.address()
    if (!address || typeof address === 'string') throw Error('no address')
    const origin = `https://127.0.0.1:${address.port}`
    const piOrigin = 'https://pi.example.test'
    const gateway = startPreview({ origin, piOrigin, upstream, port: 0, relayKey })
    port = await gateway.ready
    onTestFinished(() => {
      gateway.close()
      ingress.close()
    })
    const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN })
    onTestFinished(() => browser.close())
    let allowed = true
    const errors: string[] = []
    const pages: import('playwright').Page[] = []
    for (const width of [1280, 375]) {
      const context = await browser.newContext({
        ignoreHTTPSErrors: true,
        viewport: { width, height: 812 },
      })
      const tab = await context.newPage()
      expect((await tab.goto(origin))?.status()).toBe(403)
      const code = gateway.issue(() => allowed)
      await tab.route(piOrigin + '/', (route) =>
        route.fulfill({
          contentType: 'text/html',
          body: `<form target="_blank" rel="noopener" method="post" action="${origin}/_preview/open"><input hidden name="code" value="${code}"><button>Open preview</button></form>`,
        }),
      )
      await tab.goto(piOrigin)
      const opened = context.waitForEvent('page')
      await tab.getByRole('button').click()
      const preview = await opened
      preview.on('pageerror', (err) => errors.push(err.message))
      const hmr = preview.waitForEvent('websocket', { timeout: 10000 })
      await preview.getByRole('heading', { name: 'A new beginning' }).waitFor({ timeout: 15000 })
      expect((await hmr).url()).toContain(`wss://127.0.0.1:${address.port}/`)
      await preview.waitForLoadState('networkidle')
      pages.push(preview)
    }
    const hero = join(dir, 'src/hero.en.json')
    writeFileSync(hero, JSON.stringify({ heading: 'Updated preview', description: 'Hot reload' }))
    for (const page of pages)
      await page.getByRole('heading', { name: 'Updated preview' }).waitFor({ timeout: 10000 })
    expect(errors).toEqual([])
    allowed = false
    for (const page of pages) expect((await page.reload())?.status()).toBe(403)
  },
  120000,
)
