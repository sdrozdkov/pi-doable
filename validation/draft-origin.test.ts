import { createServer } from 'node:http'
import { once } from 'node:events'
import { test, expect } from 'vitest'
import { startPreview } from '../plugins/pi-doable/gateway.ts'

test.for(['personal', 'session', 'shared'] as const)('%s Preview scopes launch, cookie and render recovery', async (source, {
  onTestFinished,
}) => {
  let broken = false
  const relay = createServer((_, res) => res.writeHead(broken ? 503 : 200, { 'X-Preview-Source': 'app', 'Content-Type':'text/html' }).end('draft copy')).listen(0, '127.0.0.1')
  await once(relay, 'listening')
  const address = relay.address()
  if (!address || typeof address === 'string') throw Error()
  const target = new URL('http://127.0.0.1:' + address.port)
  const gateway = startPreview({
    origin: 'https://shared.test',
    piOrigin: 'https://pi.test',
    port: 0,
    draftOrigin: 'https://drafts.test',
  })
  onTestFinished(() => {
    gateway.close()
    relay.close()
  })
  const port = await gateway.ready
  const first = 'https://a.drafts.test',
    other = 'https://b.drafts.test'
  const issue = () => gateway.issue(() => true, {
    target, authorization: 'Bearer test',
    ...(source === 'shared'
      ? { shared: { site: 'studio', revision: '123456789abcdef', canRepair: async () => true } }
      : { source }),
  }, first)
  const send = async (origin: string, code?: string, cookie?: string, iframe = false) => {
    const { request } = await import('node:http')
    const req = request({
      hostname: '127.0.0.1',
      port,
      path: code ? iframe ? '/_preview/frame' : '/_preview/open' : '/',
      method: code ? 'POST' : 'GET',
      headers: {
        accept: 'text/html',
        'sec-fetch-dest': iframe ? 'iframe' : 'document',
        Host: new URL(origin).host,
        origin,
        cookie: cookie ?? '',
        'content-type': 'application/x-www-form-urlencoded',
      },
    })
    const reply = once(req, 'response')
    req.end(code ? 'code=' + code : '')
    return (await reply)[0]
  }
  expect((await send(other, issue())).statusCode).toBe(403)
  const opened = await send(first, issue())
  expect(opened.statusCode).toBe(303)
  const cookie = opened.headers['set-cookie'][0].split(';')[0]
  expect((await send(first, undefined, cookie)).statusCode).toBe(200)
  expect((await send(other, undefined, cookie)).statusCode).toBe(403)
  expect((await send(first, undefined, cookie,true)).statusCode).toBe(403)
  const code = issue()
  const frame = await send(first,code,undefined,true)
  expect(frame.statusCode).toBe(source === 'session' ? 303 : 403)
  if (source === 'session') {
    expect((await send(first,code,undefined,true)).statusCode).toBe(403)
    const set = frame.headers['set-cookie'][0]
    expect(set).toContain('SameSite=None; Partitioned')
    const key = set.split(';')[0]
    expect((await send(other,undefined,key,true)).statusCode).toBe(403)
    const live = await send(first,undefined,key,true)
    expect(live.headers['content-security-policy']).toContain('frame-ancestors https://pi.test;')
    let html = ''
    for await (const chunk of live) html += chunk
    expect(html).toContain('doable.pick')
    expect((await send(first,undefined,cookie)).headers['content-security-policy']).toContain("frame-ancestors 'none'")
  }
  broken = true
  const response = await send(first, undefined, cookie)
  let page = ''
  for await (const chunk of response) page += chunk
  if (source !== 'personal') {
    expect(page).toContain('Ask Pi to fix')
    expect(page).toContain('Session draft')
    if (source === 'shared') {
      expect(page).toContain('Shared revision 123456789abc of studio')
      expect(page).toContain('cannot inspect my Personal draft')
    } else expect(page).not.toContain('Personal draft')
    return
  }
  expect(page).toContain('Personal draft')
  expect(page).toContain('Edit personal draft')
  expect(page).not.toMatch(/Ask Pi to fix|session draft/i)
})
