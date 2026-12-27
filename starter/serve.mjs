// Staging entry point. Only dist/client is public; SSR handles application routes.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { Readable } from 'node:stream'
import app from './dist/server/server.js'

const types = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
}
createServer(async (req, res) => {
  try {
    const url = new URL('http://site:5173' + req.url)
    if (url.pathname.startsWith('/assets/')) {
      const file = await readFile('./dist/client' + url.pathname).catch(() => null)
      if (!file) return res.writeHead(404).end()
      res.setHeader('Content-Type', types[extname(url.pathname)] ?? 'application/octet-stream')
      return res.end(file)
    }
    const response = await app.fetch(
      new Request(url, { method: req.method, headers: { accept: req.headers.accept ?? '*/*' } }),
    )
    res.writeHead(response.status, Object.fromEntries(response.headers))
    if (!response.body) return res.end()
    Readable.fromWeb(response.body)
      .on('error', () => res.destroy())
      .pipe(res)
  } catch {
    if (res.headersSent) res.destroy()
    else res.writeHead(500).end()
  }
}).listen(5173, '0.0.0.0')
