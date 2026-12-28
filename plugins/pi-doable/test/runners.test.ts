import assert from 'node:assert/strict'
import { it, type TestContext } from 'node:test'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { draftPreviews } from '../shared.ts'

async function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'runners-'))
  const env = process.env
  process.env = {
    ...env,
    PATH: root,
    PI_DOABLE_STARTER: resolve('../../starter'),
    PI_DOABLE_IDLE_SECONDS: '1',
    PI_DOABLE_DRAFT_LIMIT: '1',
  }
  t.mock.method(globalThis, 'fetch', async () => new Response(null))
  const drafts = await draftPreviews(join(root, 'repo'))
  t.after(async () => {
    await drafts.close()
    process.env = env
    rmSync(root, { recursive: true, force: true })
  })
  const docker = (fail: boolean) => writeFileSync(join(root, 'docker'), `#!/bin/sh
    case "$6" in
      port) echo ${fail ? 'invalid' : '127.0.0.1:5174'} ;;
      down) exit ${fail ? 1 : 0} ;;
    esac
  `, { mode: 0o700 })
  return { docker, launch: (key = 'one') => drafts.resolve(key, root) }
}

it('retains capacity after failed launch cleanup until teardown succeeds', async (t) => {
  const { docker, launch } = await fixture(t)
  docker(true)
  await assert.rejects(launch())
  await assert.rejects(launch('two'), /capacity/)
  docker(false)
  assert.ok((await launch()).alive())
})

it('retries failed idle teardown on resume without reviving the old route', async (t) => {
  const { docker, launch } = await fixture(t)
  docker(false)
  const original = await launch()
  docker(true)
  await delay(1200)
  assert.equal(original.alive(), false)
  docker(false)
  assert.ok((await launch()).alive())
  assert.equal(original.alive(), false)
})

it('returns a relative launch window including startup but not request transit', async (t) => {
  const { docker, launch } = await fixture(t)
  docker(false)
  let elapsed = 0
  t.mock.method(performance, 'now', () => elapsed)
  t.mock.method(globalThis, 'fetch', async () => {
    elapsed += 20_000 // cold start longer than the idle policy
    return new Response(null)
  })
  const cold = await launch()
  assert.equal(cold.linkWindowMs, 20_900)
  const warm = await launch()
  assert.equal(warm.linkWindowMs, 900)
})

it('Preview startup removes interrupted validation extracts but not unrelated directories', async t => {
  const root = mkdtempSync(join(tmpdir(), 'restart-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const repo = join(root, 'repo')
  const stale = mkdtempSync(join(mkdirSync(repo + '.runners', { recursive: true })!, 'check-'))
  mkdirSync(join(stale, 'src'))
  const unrelated = join(repo + '.runners', 'check-manual-backup')
  mkdirSync(unrelated)
  const previews = await draftPreviews(repo)
  await previews.close()
  assert.equal(existsSync(stale), false)
  assert.equal(existsSync(unrelated), true)
})

it('cold Preview waits through missing upstream but opens an application 503', async (t) => {
  const { docker, launch } = await fixture(t)
  docker(false)
  let available = false
  t.mock.method(globalThis, 'fetch', async () => {
    if (!available) {
      setTimeout(() => { available = true }, 10)
      return new Response(null, { status: 502 })
    }
    return new Response(null, { status: 503, headers: { 'X-Preview-Source': 'app' } })
  })
  assert.ok((await launch()).alive())
  assert.ok(available)
})
