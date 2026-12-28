import { test, expect } from 'vitest'
import { WebSocket } from 'ws'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { writeFileSync, mkdtempSync, cpSync, rmSync } from 'node:fs'
import { join } from 'node:path'

test.skipIf(process.env.COMPOSE_SMOKE !== '1')(
  'invited Viewer and Participant launch, hot reload and lose access in real Pi sessions',
  async ({ onTestFinished }) => {
    const dir = mkdtempSync(join(process.cwd(), '.doable-'))
    const cwd = join(dir, 'starter')
    const key = randomBytes(32).toString('hex')
    const compose = (...args: string[]) =>
      execFileSync(
        'docker',
        ['compose', '-p', `doable-test-${process.pid}`, '--profile', 'gateway', ...args],
        { cwd, env: { ...process.env, PI_DOABLE_RELAY_KEY: key } },
      )
    onTestFinished(() => {
      try {
        compose('down', '-t', '1')
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })
    cpSync(new URL('../starter/', import.meta.url), cwd, {
      recursive: true,
      filter: (p) => !/(node_modules|dist|\.tanstack|\.env.*)$/.test(p),
    })
    writeFileSync(join(dir, 'key'), key, { mode: 0o600 })
    compose('up', '-d', '--build', 'relay')
    // Check the actual application process boundary, not just Compose YAML.
    compose(
      'exec',
      '-T',
      'site',
      'node',
      '-e',
      `
      const fs = require('node:fs')
      const assert = require('node:assert/strict')
      assert.notEqual(process.getuid(), 0)
      assert(!('PI_DOABLE_RELAY_KEY' in process.env))
      for (const path of ['/var/run/docker.sock','/app/.git','/relay.mjs']) assert(!fs.existsSync(path))
      assert.throws(()=>fs.accessSync('/app/src/hero.en.json',fs.constants.W_OK))
    `,
    )
    const upstream = 'http://127.0.0.1:5174'
    const status = (headers: Record<string, string>) =>
      fetch(upstream, { headers })
        .then((r) => r.status)
        .catch(() => 0)
    await expect.poll(() => status({}), { timeout: 15000 }).toBe(401)
    const unauthenticated = new WebSocket('ws://127.0.0.1:5174/', 'vite-hmr')
    expect(String((await once(unauthenticated, 'error'))[0])).toContain('401')
    await expect
      .poll(() => status({ authorization: `Bearer ${key}` }), { timeout: 15000 })
      .toBe(200)
    const read = () => fetch(upstream, { headers: { authorization: `Bearer ${key}` } })
    const running = await read()
    expect(running.headers.get('x-preview-source')).toBe('app')
    await running.body?.cancel()
    // Spawn outside Vitest so Pi's native plugin loader runs untransformed.
    execFileSync('sh', ['live.sh', dir], { stdio: 'inherit', timeout: 90000 })
    compose('stop', '-t', '1', 'site')
    const unavailable = await read()
    expect(unavailable.status).toBe(502)
    expect(unavailable.headers.has('x-preview-source')).toBe(false)
  },
  150000,
)
