import { timingSafeEqual } from 'node:crypto'
import { createServer, request } from 'node:http'

const key = process.env.PI_DOABLE_RELAY_KEY
if (!key || !/^[a-f0-9]{64}$/.test(key)) {
  throw new Error('PI_DOABLE_RELAY_KEY must be 64 lowercase hexadecimal characters')
}
const expected = Buffer.from(`Bearer ${key}`)
const upstream = new URL('http://site:5173')

function authorized(req) {
  const supplied = Buffer.from(req.headers.authorization ?? '')
  return supplied.length === expected.length && timingSafeEqual(expected, supplied)
}

// Never forward client credentials, arbitrary hosts or request bodies to the site.
const server = createServer((req, res) => {
  if (!authorized(req)) return res.writeHead(401).end()
  if (!['GET', 'HEAD'].includes(req.method) || !req.url.startsWith('/')) {
    return res.writeHead(403).end()
  }
  const proxy = request(
    upstream,
    {
      method: req.method,
      path: req.url,
      headers: { accept: req.headers.accept ?? '*/*' },
      agent: false,
    },
    (reply) => {
      if (reply.headers['content-type'])
        res.setHeader('Content-Type', reply.headers['content-type'])
      // Set only for an upstream response, never our own transport errors.
      res.setHeader('X-Preview-Source', 'app')
      res.writeHead(reply.statusCode)
      reply.on('error', () => res.destroy()).pipe(res)
    },
  )
  res.once('close', () => proxy.destroy())
  proxy.setTimeout(30000, () => proxy.destroy())
  proxy
    .on('error', () => {
      if (res.headersSent) res.destroy()
      else res.writeHead(502).end()
    })
    .end()
})

server.on('upgrade', (req, client, head) => {
  client.on('error', () => client.destroy())
  const wsKey = req.headers['sec-websocket-key']
  if (!authorized(req)) return client.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n')
  if (
    req.method !== 'GET' ||
    !req.url.startsWith('/') ||
    !wsKey ||
    req.headers.upgrade?.toLowerCase() !== 'websocket' ||
    req.headers['sec-websocket-protocol'] !== 'vite-hmr' ||
    req.headers['sec-websocket-version'] !== '13'
  ) {
    return client.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
  }
  // Preserve the Vite token query string, but reconstruct both handshakes.
  const proxy = request(upstream, {
    path: req.url,
    agent: false,
    headers: {
      Connection: 'Upgrade',
      Upgrade: 'websocket',
      Origin: upstream.origin,
      'Sec-WebSocket-Key': wsKey,
      'Sec-WebSocket-Protocol': 'vite-hmr',
      'Sec-WebSocket-Version': '13',
    },
  })
  client.once('close', () => proxy.destroy())
  proxy.setTimeout(5000, () => proxy.destroy())
  proxy.on('error', () => client.destroy())
  proxy.on('response', (reply) => {
    reply.destroy()
    client.destroy()
  })
  proxy.on('upgrade', (reply, remote, initial) => {
    remote.on('error', () => client.destroy())
    remote.once('close', () => client.destroy())
    const accept = reply.headers['sec-websocket-accept']
    if (
      client.destroyed ||
      reply.statusCode !== 101 ||
      !accept ||
      reply.headers['sec-websocket-protocol'] !== 'vite-hmr'
    ) {
      remote.destroy()
      client.destroy()
      return
    }
    client.once('close', () => remote.destroy())
    client.write(
      'HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n' +
        `Sec-WebSocket-Accept: ${accept}\r\nSec-WebSocket-Protocol: vite-hmr\r\n\r\n`,
    )
    if (initial.length) client.write(initial)
    if (head.length) remote.write(head)
    remote.pipe(client).pipe(remote)
  })
  proxy.end()
})

server.listen(5174, '0.0.0.0')
