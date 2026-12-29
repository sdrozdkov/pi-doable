import assert from 'node:assert/strict'
import { chmodSync, readFileSync, readdirSync, cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

// Replace only the external Compose relay in a disposable starter. Readiness
// and / succeed; the next route fails either in the app or in transport.
export async function routeFailures(generate, conference) {
  const original = process.env.PI_DOABLE_STARTER
  const fixture = mkdtempSync(join(tmpdir(), 'route-failure-'))
  const scratch = mkdtempSync(join(tmpdir(), 'staging-'))
  const previous = process.env.TMPDIR
  // Share only a disposable handshake file with the non-root relay, never scratch.
  const gate = join(fixture, 'gate')
  let poll, usage
  try {
    cpSync(original, fixture, { recursive: true, filter: path => !path.endsWith('/node_modules') })
    writeFileSync(gate, '')
    chmodSync(gate, 0o666)
    const compose = join(fixture, 'compose.yaml')
    writeFileSync(compose, readFileSync(compose, 'utf8').replace(
      '      - type: bind\n        source: ./relay.mjs',
      `      - ${JSON.stringify(gate + ':/gate')}\n$&`,
    ))
    writeFileSync(join(fixture, 'relay.mjs'), `
      import { createServer } from 'node:http'
      import { readFileSync, writeFileSync } from 'node:fs'
      import { setTimeout as delay } from 'node:timers/promises'
      let released
      async function waitForSample() {
        writeFileSync('/gate', 'arrived')
        while (readFileSync('/gate', 'utf8') !== 'continue') await delay(20)
        writeFileSync('/gate', 'released')
      }
      createServer(async (req, res) => {
        if (req.headers.authorization !== 'Bearer ' + process.env.PI_DOABLE_RELAY_KEY)
          return res.writeHead(401).end()
        if (req.url === '/offline') await (released ??= waitForSample())
        else res.setHeader('X-Preview-Source', 'app')
        if (req.url === '/') return res.end('<h1>Ready</h1>')
        res.writeHead(503).end()
      }).listen(5174)
    `)
    process.env.PI_DOABLE_STARTER = fixture
    process.env.TMPDIR = scratch
    poll = setInterval(() => {
      if (readFileSync(gate, 'utf8') !== 'arrived') return
      usage = readdirSync(scratch).length
      writeFileSync(gate, 'continue')
    }, 20)
    for (const [slug, message] of [['broken', /page failed to render/i], ['offline', /preview is unavailable/i]]) {
      const pages = [{ ...conference.pages[0], slug }]
      await assert.rejects(generate({ ...conference, pages }), message)
    }
    assert.equal(readFileSync(gate, 'utf8'), 'released', 'relay reached /offline and resumed')
    console.log('PASS application and relay 503 have distinct next steps')
    assert.equal(usage, 0, 'no staging artifacts during route validation')
    console.log('PASS staging released before route checks')
  } finally {
    clearInterval(poll)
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

// Fail only the external Git worktree refresh, after staging and validation.
export async function interruptRefresh(revise) {
  return withBrokenRefresh(async () => {
    const saved = await revise()
    assert.ok(saved.checkpoint)
    assert.match(saved.previewProblem, /saved.*preview.*retry/i)
    assert.equal(saved.retryPreview, true)
    return saved
  })
}

export async function withBrokenRefresh(run) {
  const bin = mkdtempSync(join(tmpdir(), 'refresh-'))
  const path = process.env.PATH
  try {
    writeFileSync(join(bin, 'git'), `#!/bin/sh
PATH=\${PATH#*:}
for arg do [ "$arg" = --worktree ] && exit 1; done
exec git "$@"
`, { mode: 0o700 })
    process.env.PATH = bin + ':' + path
    return await run()
  } finally {
    process.env.PATH = path
    rmSync(bin, { recursive: true, force: true })
  }
}
