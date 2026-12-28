import assert from 'node:assert/strict'
import { channel } from 'node:diagnostics_channel'
import { readdirSync, cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

// Replace only the external Compose relay in a disposable starter. Readiness
// and / succeed; the next route fails either in the app or in transport.
export async function routeFailures(generate, conference) {
  const original = process.env.PI_DOABLE_STARTER
  const fixture = mkdtempSync(join(tmpdir(), 'route-failure-'))
  const scratch = mkdtempSync(join(tmpdir(), 'staging-'))
  const previous = process.env.TMPDIR
  const requests = channel('undici:request:create')
  const usage = []
  const sample = ({ request }) => {
    if (request.path === '/offline') usage.push(readdirSync(scratch).length)
  }
  try {
    cpSync(original, fixture, { recursive: true, filter: path => !path.endsWith('/node_modules') })
    writeFileSync(join(fixture, 'relay.mjs'), `
      import { createServer } from 'node:http'
      createServer((req, res) => {
        if (req.headers.authorization !== 'Bearer ' + process.env.PI_DOABLE_RELAY_KEY)
          return res.writeHead(401).end()
        if (req.url !== '/offline') res.setHeader('X-Preview-Source', 'app')
        if (req.url === '/') return res.end('<h1>Ready</h1>')
        res.writeHead(503).end()
      }).listen(5174)
    `)
    process.env.PI_DOABLE_STARTER = fixture
    process.env.TMPDIR = scratch
    requests.subscribe(sample)
    for (const [slug, message] of [['broken', /page failed to render/i], ['offline', /preview is unavailable/i]]) {
      const pages = [{ ...conference.pages[0], slug }]
      await assert.rejects(generate({ ...conference, pages }), message)
    }
    console.log('PASS application and relay 503 have distinct next steps')
    assert.deepEqual(usage, [0], 'no staging artifacts during route validation')
    console.log('PASS staging released before route checks')
  } finally {
    requests.unsubscribe(sample)
    if (previous === undefined) delete process.env.TMPDIR
    else process.env.TMPDIR = previous
    rmSync(scratch, { recursive: true, force: true })
    process.env.PI_DOABLE_STARTER = original
    rmSync(fixture, { recursive: true, force: true })
  }
}

// Model a lost acknowledgement *after* Git has durably committed the ref.
// Observe only public Git history size, not names, contents, or storage layout.
export async function interruptCheckpoint(generate) {
  const bin = mkdtempSync(join(tmpdir(), 'lost-ack-'))
  const path = process.env.PATH
  try {
    writeFileSync(join(bin, 'git'), `#!/bin/sh
PATH=\${PATH#*:}
git "$@" || exit $?
for arg do
  if [ "$arg" = update-ref ]; then exit 1; fi
done
`, { mode: 0o700 })
    process.env.PATH = bin + ':' + path
    await assert.rejects(generate())
  } finally {
    process.env.PATH = path
    rmSync(bin, { recursive: true, force: true })
  }
}
