import assert from 'node:assert/strict'
import { it, type TestContext } from 'node:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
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

it('bounds the launch link by the configured idle deadline', async (t) => {
  const { docker, launch } = await fixture(t)
  docker(false)
  const { linkUntil } = await launch()
  const remaining = linkUntil - Date.now()
  assert.ok(remaining > 0 && remaining < 1000)
})
