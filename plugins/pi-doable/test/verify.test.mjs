import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { chromium } from 'playwright-core'

const executable = process.env.PI_DOABLE_CHROME || chromium.executablePath()
const skip = !existsSync(executable) && 'Set PI_DOABLE_CHROME to run the sandboxed browser tests'
const verify = fileURLToPath(new URL('../verify.mjs', import.meta.url))

async function run(t, html) {
  const requests = []
  const authorization = `Bearer ${randomUUID()}`
  const relay = createServer((req, res) => {
    requests.push([req.method, req.url, req.headers.authorization === authorization])
    if (req.headers.authorization !== authorization) return res.writeHead(403).end()
    if (req.url === '/redirect.js') return res.writeHead(302, { location: '/unexpected.js' }).end()
    if (req.url === '/style.css' && req.headers.accept === 'text/css') return res.writeHead(200, { 'content-type': 'text/css' }).end(`
      @keyframes move {to {transform: translateY(10px)}}
      h1 {animation: move 1s infinite alternate} main {height: 180vh; background: linear-gradient(red, gold)}
    `)
    res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html>
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <body>${html.replaceAll('RELAY', target)}`)
  })
  relay.on('upgrade', (_, socket) => { requests.push('upgrade'); socket.destroy() })
  relay.listen(0, '127.0.0.1')
  await once(relay, 'listening')
  t.after(() => relay.close())
  const target = `http://127.0.0.1:${relay.address().port}/`
  const result = promisify(execFile)(process.execPath, [verify], {
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PI_DOABLE_CHROME: executable },
    timeout: 90000, maxBuffer: 1400000,
  })
  result.child.stdin.end(JSON.stringify({ paths: ['/'], target, authorization }))
  const { stdout, stderr } = await result
  assert.equal(stderr, '')
  assert.ok(!stdout.includes(authorization) && !stdout.includes('sensitive diagnostic'))
  return { requests, ...JSON.parse(stdout) }
}

test('authenticated offline rendering records scroll, animation, keyboard, click and JPEG evidence', { skip }, async t => {
  const result = await run(t, `
    <link rel="stylesheet" href="/style.css">
    <main><h1>Welcome</h1><button onclick="this.textContent='Done'">Try it</button>
    <a href="#more">More</a></main><footer id="more">More content</footer>`)
  assert.deepEqual(result.issues, [])
  assert.equal(result.passed, true)
  assert.deepEqual(result.requests, Array(4).fill([['GET', '/', true], ['GET', '/style.css', true]]).flat())
  assert.deepEqual(result.captures.map(c => c.width), [1440, 390])
  for (const { width, checks, images } of result.captures) {
    for (const check of ['Scrolled to lower content', 'Animation advanced', 'Tab moved focus',
      width === 390 ? 'Tap changed page state' : 'Click changed page state',
      width === 390 ? 'Tapped link reached its destination' : 'Clicked link reached its destination']) {
      assert.ok(checks.includes(check), check)
    }
    assert.equal(images.length, 2)
    assert.notEqual(images[0], images[1])
    for (const image of images) assert.match(image, /^\/9j\//)
  }
})

test('blocks side effects and redirects and redacts console errors', { skip }, async t => {
  const result = await run(t, `
    <div>Test</div>
    <form action="/unexpected.js"><button>Submit</button></form>
    <script>
      console.error('sensitive diagnostic')
      fetch('/unexpected.js').catch(() => {})
      fetch('/_preview/integrations', { method:'POST' }).catch(() => {})
      new WebSocket('wss://candidate.invalid/socket')
      window.open('RELAYpopup')
      window.addEventListener('load', () => document.forms[0].submit())
    </script>
    <img src="RELAYunexpected.png"><script src="/redirect.js"></script>`)
  assert.equal(result.passed, false)
  assert.deepEqual(result.requests, Array(2).fill([['GET', '/', true], ['GET', '/redirect.js', true]]).flat())
  for (const problem of ['Console error', 'Asset load failed', 'Blocked non-static or out-of-scope request']) {
    assert.ok(result.issues.includes('/ (1440px): ' + problem), problem)
  }
})

test('detects inert actions and overflow only on the affected widths', { skip }, async t => {
  const result = await run(t, `<div style="width:650px">Test</div><button>Inert</button>`)
  assert.equal(result.passed, false)
  assert.ok(result.issues.includes('/ (390px): Horizontal overflow'))
  assert.ok(!result.issues.includes('/ (1440px): Horizontal overflow'))
  assert.ok(result.issues.includes('/ (1440px): Click produced no observed change'))
})

test('cannot navigate to another origin even when an action requests it', { skip }, async t => {
  const result = await run(t, `<button onclick="location.href='RELAYunexpected'">Leave</button>`)
  assert.equal(result.passed, false)
  assert.deepEqual(result.requests, Array(2).fill(['GET', '/', true]))
  assert.ok(result.issues.some(issue => issue.includes('Blocked non-static or out-of-scope request')))
})
