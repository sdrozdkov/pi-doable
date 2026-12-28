import { createServer } from 'node:http'
import { once } from 'node:events'
import { WebSocket, WebSocketServer } from 'ws'
import { test, expect, type TestContext } from 'vitest'
import { startPreview } from '../plugins/pi-doable/gateway.ts'

const relayKey = 'a'.repeat(64)
const origin = 'https://draft.example.test'
const piOrigin = 'https://pi.example.org'

async function fixture(
  site: ReturnType<typeof createServer> | WebSocketServer,
  onTestFinished: TestContext['onTestFinished'],
) {
  await once(site, 'listening')
  const address = site.address()
  if (!address || typeof address === 'string') throw Error('no address')
  const gateway = startPreview({
    port: 0,
    relayKey,
    origin,
    piOrigin,
    upstream: `http://127.0.0.1:${address.port}`,
  })
  onTestFinished(() => {
    gateway.close()
    site.close()
  })
  const host = `127.0.0.1:${await gateway.ready}`
  const url = `http://${host}`
  let allowed = true
  const code = gateway.issue(() => allowed)
  const launch = (from: string) =>
    fetch(`${url}/_preview/open`, {
      method: 'POST',
      redirect: 'manual',
      headers: { origin: from },
      body: new URLSearchParams({ code }),
    })
  async function exchange() {
    const response = await launch(origin)
    expect(response.status).toBe(303)
    const header = response.headers.get('set-cookie')!
    expect(header).toContain('Max-Age=900')
    return header.split(';')[0]
  }
  return {
    host,
    url,
    launch,
    exchange,
    revoke: () => {
      allowed = false
    },
  }
}

test('only the project launch can open a preview, with live permission checks', async ({
  onTestFinished,
}) => {
  const site = createServer((req, res) =>
    req.url === '/live'
      ? res.write('first')
      : res.end(
          req.headers.authorization === `Bearer ${relayKey}` && !req.headers.cookie
            ? 'Welcome'
            : 'Denied',
        ),
  )
  site.listen(0, '127.0.0.1')
  const { url, launch, exchange, revoke } = await fixture(site, onTestFinished)
  expect((await fetch(url)).status).toBe(403)
  expect((await launch(piOrigin)).status).toBe(403)
  expect((await fetch(url + '/_preview/launch')).status).toBe(200)
  const cookie = await exchange()
  expect((await launch(origin)).status).toBe(403)
  const read = () => fetch(url, { headers: { cookie, accept: 'text/html' } })
  expect(await (await read()).text()).toBe('Welcome')
  const live = await fetch(url + '/live', { headers: { cookie } })
  const reader = live.body!.getReader()
  expect((await reader.read()).done).toBe(false)
  revoke()
  const ended = await read()
  expect(ended.status).toBe(403)
  expect(await ended.text()).toContain('Reopen this page from Pi Roam')
  await expect(reader.read()).rejects.toThrow()
})

test('only same-origin authorized Vite sockets stay connected, including after revocation', async ({
  onTestFinished,
}) => {
  const site = new WebSocketServer({ host: '127.0.0.1', port: 0 })
  const { host, exchange, revoke } = await fixture(site, onTestFinished)
  const cookie = await exchange()
  function connect(from: string, value: string) {
    return new WebSocket(`ws://${host}/?token=test`, 'vite-hmr', {
      origin: from,
      headers: { cookie: value },
    })
  }
  for (const denied of [connect(origin, ''), connect('https://other.test', cookie)]) {
    expect(String((await once(denied, 'error'))[0])).toContain('403')
  }
  site.on('connection', (ws, req) =>
    ws.send(
      req.headers.authorization === `Bearer ${relayKey}` && !req.headers.cookie
        ? 'connected'
        : 'denied',
    ),
  )
  const socket = connect(origin, cookie)
  expect(String((await once(socket, 'message'))[0])).toBe('connected')
  revoke()
  await once(socket, 'close')
})

test('Preview differentiates rendering and host failures without sharing diagnostics', async ({ onTestFinished }) => {
  const site = createServer((req, res) => {
    if (req.url !== '/unavailable') res.setHeader('X-Preview-Source', 'app')
    res.writeHead(req.url === '/' ? 500 : 502).end('raw diagnostic')
  }).listen(0, '127.0.0.1')
  const { url, exchange } = await fixture(site, onTestFinished)
  const headers = { cookie: await exchange(), accept: 'text/html' }
  const app = await (await fetch(url, { headers })).text()
  expect(app).toContain('Website failed to render')
  expect(app).toContain('Retry')
  expect(app).not.toMatch(/raw diagnostic|Ask Pi to fix/)
  const details = await fetch(url + '/details', { headers })
  expect(details.status).toBe(502)
  expect(await details.text()).toContain('Website failed to render')
  const host = await (await fetch(url + '/unavailable', { headers })).text()
  expect(host).toContain('Preview host unavailable')
  expect(host).toContain('Retry')
  expect(host).not.toMatch(/raw diagnostic|Ask Pi to fix/)
})
