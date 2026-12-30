import { pickerScript } from './live-picker.ts'
import { randomBytes } from 'node:crypto'
import { createServer, request, type IncomingMessage } from 'node:http'

type Route = {
  source?: 'personal' | 'session' | 'release'
  shared?: { site: string; revision: string; canRepair: () => Promise<boolean> }
  integration?: (body: unknown) => Promise<unknown>
  touch?: () => void
  target: URL
  authorization: string
}
type Grant = Route & { framed?: boolean; origin: string; expires: number; canRead: () => boolean | Promise<boolean> }
type Config = {
  origin: string
  draftOrigin?: string
  sharedHosts?: boolean
  piOrigin: string
  port: number
  upstream?: string
  relayKey?: string
}
const cookie = '__Host-pi-doable'
const sessionSeconds = 15 * 60
const token = () => randomBytes(32).toString('hex')

// One trusted, loopback-only listener per configured preview. The HTTPS ingress
// forwards only the dedicated preview hostname, never Pi's own origin.
export function startPreview({
  origin,
  piOrigin,
  port,
  draftOrigin,
  sharedHosts,
  upstream,
  relayKey,
}: Config) {
  const target = upstream ? new URL(upstream) : undefined
  if (
    (relayKey !== undefined && !/^[a-f0-9]{64}$/.test(relayKey)) ||
    ![origin, piOrigin].every((url) => new URL(url).origin === url && url.startsWith('https://')) ||
    new URL(origin).hostname === new URL(piOrigin).hostname ||
    !!target !== !!relayKey ||
    (target &&
      (target.origin !== upstream ||
        target.protocol !== 'http:' ||
        target.hostname !== '127.0.0.1'))
  ) {
    throw new Error('Expected distinct HTTPS hosts and a loopback HTTP upstream')
  }
  if (
    draftOrigin &&
    (new URL(draftOrigin).origin !== draftOrigin ||
      !draftOrigin.startsWith('https://') ||
      !/^[a-z0-9.-]+$/.test(new URL(draftOrigin).hostname))
  )
    throw Error('Invalid drafts host')
  function requestOrigin(req: IncomingMessage) {
    return draftOrigin || sharedHosts ? `https://${req.headers.host}` : origin
  }
  function allowed(value: string) {
    if (value === origin) return true
    if (!value.startsWith('https://')) return false
    const sharedSuffix = '.' + new URL(origin).host
    if (
      sharedHosts &&
      value.endsWith(sharedSuffix) &&
      /^s-[a-f0-9]{32}$/.test(value.slice(8, -sharedSuffix.length))
    )
      return new URL(value).hostname !== new URL(piOrigin).hostname
    if (!draftOrigin) return false
    const suffix = '.' + new URL(draftOrigin).host
    return (
      value.endsWith(suffix) &&
      /^[a-z0-9-]+$/.test(value.slice(8, -suffix.length)) &&
      new URL(value).hostname !== new URL(piOrigin).hostname
    )
  }
  const fallback = target ? { target, authorization: `Bearer ${relayKey}` } : undefined
  const launches = new Map<string, Grant>()
  const sessions = new Map<string, Grant>()
  let closed = false
  async function permitted(grant?: Grant) {
    if (!grant || closed || grant.expires <= Date.now()) return false
    let timeout: NodeJS.Timeout | undefined
    try {
      const deadline = new Promise<false>((resolve) => {
        timeout = setTimeout(() => resolve(false), 3000)
      })
      return (
        (await Promise.race([grant.canRead(), deadline])) === true &&
        !closed &&
        grant.expires > Date.now()
      )
    } catch {
      return false
    } finally {
      clearTimeout(timeout)
    }
  }
  function monitor(
    grant: Grant | undefined,
    stream: import('node:stream').Stream & { destroy(): void },
  ) {
    let pending = false
    const timer = setInterval(async () => {
      if (pending) return
      pending = true
      if (!(await permitted(grant))) stream.destroy()
      pending = false
    }, 1000)
    stream.once('close', () => clearInterval(timer))
  }
  function session(req: IncomingMessage) {
    const cookies = req.headers.cookie?.split(/; */) ?? []
    const frame = req.headers['sec-fetch-dest'] === 'iframe'
    for (const name of frame ? [cookie+'-edit'] : [cookie, cookie+'-edit']) {
      const key = cookies.find(s => s.startsWith(name+'='))?.slice(name.length+1)
      const grant = sessions.get(key ?? '')
      if (grant?.origin === requestOrigin(req) && grant.expires > Date.now()) return grant
    }
  }
  async function exchange(req: IncomingMessage, framed: boolean) {
    if (
      req.method !== 'POST' ||
      req.headers.origin !== requestOrigin(req) ||
      !req.headers['content-type']?.startsWith('application/x-www-form-urlencoded')
    )
      return
    let body = ''
    for await (const chunk of req) {
      body += chunk
      if (body.length > 256) return
    }
    const code = new URLSearchParams(body).get('code') ?? ''
    const grant = launches.get(code)
    launches.delete(code)
    if (!grant || grant.origin !== requestOrigin(req) || !(await permitted(grant))) return
    if (framed && grant.source !== 'session') return
    const id = token()
    sessions.set(id, { ...grant, framed, expires: Date.now() + sessionSeconds * 1000 })
    const route = new URLSearchParams(body).get('route') ?? '/'
    return { id, path: framed && /^[/][a-z0-9-]{0,80}$/.test(route) ? route : '/' }
  }
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Robots-Tag', 'noindex, nofollow')
    res.setHeader('Content-Security-Policy', "frame-ancestors 'none'; worker-src 'none'")
    const deny = () => {
      if (!req.headers.accept?.includes('text/html')) return res.writeHead(403).end()
      return res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' }).end(
        'Access unavailable or expired. Reopen this page from Pi Roam if you still have access.',
      )
    }
    if (!allowed(requestOrigin(req))) return deny()
    // Pi only allows same-origin form actions. A top-level link carries a
    // short-lived grant in the fragment, never in an HTTP request target.
    const framed = req.url === '/_preview/edit' || req.url === '/_preview/frame'
    if (framed && (!draftOrigin || !requestOrigin(req).endsWith('.'+new URL(draftOrigin).host) ||
        req.headers['sec-fetch-dest'] !== 'iframe')) return deny()
    if ((req.url === '/_preview/launch' || req.url === '/_preview/edit') && req.method === 'GET') {
      const nonce = token()
      res.setHeader('Content-Type', 'text/html; charset=utf-8')
      res.setHeader('Referrer-Policy', 'same-origin')
      res.setHeader(
        'Content-Security-Policy',
        `default-src 'none'; script-src 'nonce-${nonce}'; form-action 'self'; base-uri 'none'; frame-ancestors ${framed ? piOrigin : "'none'"}`,
      )
      return res.end(`<!doctype html><title>Open website</title>
        <form method="post" action="/_preview/${framed ? 'frame' : 'open'}"><input type="hidden" name="code"></form>
        <script nonce="${nonce}">
          const [code, route] = location.hash.slice(1).split(':')
          history.replaceState(null, '', location.pathname)
          if (/^[a-f0-9]{64}$/.test(code)) {
            document.forms[0].elements.code.value = code
            if (route && /^[/][a-z0-9-]{0,80}$/.test(route)) {
              const path = document.createElement('input')
              path.type = 'hidden'; path.name = 'route'; path.value = route
              document.forms[0].append(path)
            }
            document.forms[0].submit()
          } else document.body.textContent = 'Reopen this page from Pi Roam.'
        </script>`)
    }
    if (req.url === '/_preview/open' || req.url === '/_preview/frame') {
      const opened = await exchange(req, framed).catch(() => undefined)
      if (!opened) return deny()
      return res
        .writeHead(303, {
          Location: opened.path,
          'Set-Cookie': `${cookie}${framed ? '-edit' : ''}=${opened.id}; Path=/; HttpOnly; Secure; SameSite=${framed ? 'None; Partitioned' : 'Lax'}; Max-Age=${sessionSeconds}`,
        })
        .end()
    }
    const grant = session(req)
    if (req.url === '/_preview/integrations') {
      if (
        !grant?.integration ||
        req.method !== 'POST' ||
        req.headers.origin !== grant.origin ||
        req.headers['content-type'] !== 'application/json' ||
        !Number(req.headers['content-length']) ||
        Number(req.headers['content-length']) > 1024
      )
        return deny()
      try {
        const chunks: Buffer[] = []
        for await (const chunk of req) chunks.push(chunk)
        if (!(await permitted(grant))) return deny()
        const result = await grant.integration(JSON.parse(Buffer.concat(chunks).toString()))
        grant.touch?.()
        return res
          .writeHead(200, { 'Content-Type': 'application/json' })
          .end(JSON.stringify(result))
      } catch {
        return deny()
      }
    }
    if (
      !req.url?.startsWith('/') ||
      !['GET', 'HEAD'].includes(req.method ?? '') ||
      req.headers['service-worker'] ||
      (req.headers.origin && req.headers.origin !== requestOrigin(req)) ||
      !(await permitted(grant))
    )
      return deny()
    if (res.destroyed || !grant) return
    const { target, authorization } = grant
    grant.touch?.()
    monitor(grant, res)
    // Forward only starter assets and rendering requests. Never pass Pi or
    // gateway credentials, upstream cookies, redirects or CORS policy through.
    const { source, shared } = grant
    async function failure(status: number, app = false) {
      let repair = ''
      // A draft has already passed the live editDraft check. A
      // Shared revision is readable by Viewers too; check edit rights now.
      if (app && source === 'session') {
        repair = 'Please fix the rendering error in the Session draft for this website without sharing or publishing it.'
      } else if (app && shared && await shared.canRepair().catch(() => false)) {
        // Only the validated catalog slug and Git revision, never site output.
        repair = `Shared revision ${shared.revision.slice(0, 12)} of ${shared.site} failed to render. Verify the website and revision first. Compare only available generated source with the Session draft and suggest a fix. If unavailable, explain what I can check locally. You cannot inspect my Personal draft. Do not change or publish anything.`
      }
      if (res.destroyed || res.headersSent) return
      const title = app ? 'Website failed to render' : 'Preview host unavailable'
      res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' }).end(`<!doctype html>
        <meta name="viewport" content="width=device-width,initial-scale=1">
        <title>${title}</title><main><h1>${title}</h1>
        <p>${app ? 'The website returned an application error.' : 'Check the Preview service with your host administrator.'} (HTTP ${status})</p>
        ${source === 'personal' ? '<p>Personal draft. Pi cannot see this draft. Retry here or, if available, use Edit personal draft in Websites to review saved changes.</p>' : ''}
        ${source === 'session' ? '<p>Session draft</p>' : ''}
        <a href="">Retry</a>
        ${repair ? `<details><summary>Ask Pi to fix</summary>
          <p>Review and send this request in your website session. No diagnostics are sent automatically.</p>
          <blockquote>${repair}</blockquote>
        </details>` : ''}</main>`)
    }
    const document = grant.source !== 'release' && req.headers.accept?.includes('text/html')
    const proxy = request(
      target,
      {
        method: req.method,
        path: req.url,
        headers: { authorization, accept: req.headers.accept ?? '*/*' },
      },
      (reply) => {
        if (document && reply.statusCode && reply.statusCode >= 500) {
          reply.destroy()
          return failure(reply.statusCode, reply.headers['x-preview-source'] === 'app')
        }
        if (reply.headers['content-type'])
          res.setHeader('Content-Type', reply.headers['content-type'])
        const edit = grant.framed && grant.source === 'session' && req.headers['sec-fetch-dest'] === 'iframe' &&
          reply.headers['content-type']?.split(';')[0] === 'text/html' && reply.statusCode === 200
        if (edit) res.setHeader('Content-Security-Policy', `frame-ancestors ${piOrigin}; worker-src 'none'; form-action 'self'`)
        res.writeHead(reply.statusCode ?? 502)
        if (edit) reply.once('end', () => res.end(pickerScript(piOrigin)))
        reply.on('error', () => res.destroy()).pipe(res, { end: !edit })
      },
    )
    res.on('close', () => proxy.destroy())
    proxy
      .on('error', () => {
        if (!res.headersSent && !res.destroyed) document ? failure(502) : res.writeHead(502).end()
      })
      .end()
  })
  // The browser authenticates the upgrade with the same host-only cookie.
  // Do not forward that cookie, raw handshake headers or upstream extensions.
  const sockets = new Set<import('node:stream').Duplex>()
  server.on('upgrade', async (req, client, head) => {
    client.on('error', () => client.destroy())
    const grant = session(req)
    const key = req.headers['sec-websocket-key']
    if (
      req.method !== 'GET' ||
      !req.url?.startsWith('/') ||
      req.headers.origin !== requestOrigin(req) ||
      req.headers['sec-websocket-protocol'] !== 'vite-hmr' ||
      !key ||
      !(await permitted(grant))
    ) {
      client.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
      return
    }
    if (client.destroyed || !grant) return
    const { target, authorization } = grant
    monitor(grant, client)
    sockets.add(client)
    const bridge = request(target, {
      path: req.url,
      headers: {
        authorization,
        Connection: 'Upgrade',
        Upgrade: 'websocket',
        Origin: target.origin,
        'Sec-WebSocket-Protocol': 'vite-hmr',
        'Sec-WebSocket-Version': '13',
        'Sec-WebSocket-Key': key,
      },
    })
    client.once('close', () => {
      sockets.delete(client)
      bridge.destroy()
    })
    bridge.on('error', () => client.destroy())
    bridge.on('response', (reply) => {
      reply.destroy()
      client.destroy()
    })
    bridge.setTimeout(5000, () => bridge.destroy())
    bridge.on('upgrade', (reply, remote, initial) => {
      remote.on('error', () => client.destroy())
      remote.on('close', () => client.destroy())
      const accept = reply.headers['sec-websocket-accept']
      if (
        client.destroyed ||
        !accept ||
        reply.statusCode !== 101 ||
        reply.headers['sec-websocket-protocol'] !== 'vite-hmr'
      ) {
        remote.destroy()
        client.destroy()
        return
      }
      client.write(
        'HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n' +
          `Sec-WebSocket-Accept: ${accept}\r\nSec-WebSocket-Protocol: vite-hmr\r\n\r\n`,
      )
      if (initial.length) client.write(initial)
      if (head.length) remote.write(head)
      remote.pipe(client).pipe(remote)
      client.once('close', () => remote.destroy())
    })
    bridge.end()
  })
  const ready = new Promise<number>((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => {
      const addr = server.address()
      if (addr && typeof addr !== 'string') resolve(addr.port)
    })
  })
  return {
    ready,
    issue(canRead: Grant['canRead'], route: Route | undefined = fallback, launchOrigin = origin) {
      if (closed || !server.listening) throw Error('Preview not listening')
      for (const grants of [launches, sessions]) {
        for (const [id, grant] of grants) if (grant.expires <= Date.now()) grants.delete(id)
      }
      const code = token()
      if (!route || route.target.protocol !== 'http:' || route.target.hostname !== '127.0.0.1')
        throw Error('Not a private relay')
      if (!allowed(launchOrigin)) throw Error('Unknown launch origin')
      launches.set(code, { ...route, origin: launchOrigin, canRead, expires: Date.now() + 30_000 })
      return code
    },
    close() {
      closed = true
      sessions.clear()
      launches.clear()
      for (const socket of sockets) socket.destroy()
      server.close()
      server.closeAllConnections()
    },
  }
}
