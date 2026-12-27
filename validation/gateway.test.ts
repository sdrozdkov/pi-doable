import { createServer } from 'node:http'
import { once } from 'node:events'
import { test, expect } from 'vitest'
import { startPreview } from '../plugins/pi-doable/gateway.ts'

const relayKey = 'a'.repeat(64)
const origin = 'https://draft.example.test'
const piOrigin = 'https://pi.example.org'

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
  const url = `http://127.0.0.1:${await gateway.ready}`
  expect((await fetch(url)).status).toBe(403)
  let viewer = true
  const code = gateway.issue(async () => viewer)
  const launch = (from: string) =>
    fetch(`${url}/_preview/open`, {
      method: 'POST',
      redirect: 'manual',
      headers: { origin: from },
      body: new URLSearchParams({ code }),
    })
  expect((await launch('https://other.test')).status).toBe(403)
  const session = await launch(piOrigin)
  expect(session.status).toBe(303)
  expect((await launch(piOrigin)).status).toBe(403)
  const cookie = session.headers.get('set-cookie')!.split(';')[0]
  const read = () => fetch(url, { headers: { cookie } })
  expect(await (await read()).text()).toBe('Welcome')
  const live = await fetch(url + '/live', { headers: { cookie } })
  const reader = live.body!.getReader()
  expect((await reader.read()).done).toBe(false)
  viewer = false
  expect((await read()).status).toBe(403)
  await expect(reader.read()).rejects.toThrow()
})

import { WebSocket, WebSocketServer } from 'ws'

test('only same-origin authorized Vite sockets stay connected, including after revocation', async ({
  onTestFinished,
}) => {
  let allowed = true
  const site = new WebSocketServer({ host: '127.0.0.1', port: 0 })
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
  const code = gateway.issue(() => allowed)
  const response = await fetch(`http://${host}/_preview/open`, {
    method: 'POST',
    redirect: 'manual',
    headers: { origin: piOrigin },
    body: new URLSearchParams({ code }),
  })
  const cookie = response.headers.get('set-cookie')!.split(';')[0]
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
  allowed = false
  await once(socket, 'close')
})
