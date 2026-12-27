import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { it, type TestContext } from 'node:test'
import { fixture, stagingFixture } from './publish-fixture.ts'

async function setup(t: TestContext) {
  const f = await fixture(t)
  const relay = await stagingFixture(t)
  const { k, a, alice, thing, check, confirm, save } = f
  const site = { id: 'studio', target: 'staging' }
  const restore = (source: string, request?: string) =>
    k.holding(alice, a, thing, (ref, c) => ref.redeploy!({ ...site, source, request }, c))
  const rows = () => k.holding(alice, a, thing, (ref, c) => ref.releases!(site, c))
  const publish = async () => confirm((await check()).candidate)
  const first = await publish()
  assert.equal(first.state, 'live', first.message)
  await save('Updated studio')
  return { ...f, rows, restore, first, relay, publish }
}

it('confirms an earlier staging receipt once without changing shared', async (t) => {
  const { first, publish, restore, git, rows } = await setup(t)
  const second = await publish()
  assert.equal(second.state, 'live', second.message)
  const ready = await restore(first.request!)
  assert.equal(ready.state, 'ready', ready.message)
  assert.equal(ready.artifact, first.artifact)
  assert.equal(ready.candidate, first.candidate)
  assert.ok(ready.request)
  assert.equal((await rows()).length, 2)
  const run = () => restore(first.request!, ready.request)
  const [result, duplicate] = await Promise.all([run(), run()])
  assert.equal(result.state, 'live', result.message)
  assert.deepEqual(duplicate, result)
  assert.equal(result.action, 'rollback')
  assert.equal(result.source, first.request)
  assert.equal(result.artifact, first.artifact)
  assert.equal(result.candidate, first.candidate)
  assert.equal(git('rev-parse', 'HEAD'), second.candidate)
  assert.deepEqual(
    (await rows()).map((row) => row.result),
    [result, second, first],
  )
})

it('rejects missing local images explicitly and preserves the previous route', async (t) => {
  const { first, publish, restore, rows, relay } = await setup(t)
  const second = await publish()
  const ready = await restore(first.request!)
  assert.equal(ready.state, 'ready')
  relay.removeImage()
  const failed = await restore(first.request!, ready.request)
  assert.equal(failed.state, 'blocked')
  assert.match(failed.message, /image.*missing/i)
  const history = await rows()
  assert.deepEqual(history[0].result, failed)
  assert.equal(history.find((row) => row.routed)?.result.request, second.request)
})

it('only a post-merge failure can be retried by artifact; retry does not move HEAD', async (t) => {
  const { check, confirm, restore, git, repo, advance, rows } = await setup(t)
  const stale = await check()
  await advance()
  const conflict = await confirm(stale.candidate)
  assert.equal(conflict.state, 'blocked')
  assert.equal((await restore(conflict.request!)).state, 'blocked')
  const ready = await check()
  const starter = process.env.PI_DOABLE_STARTER!
  process.env.PI_DOABLE_STARTER = repo
  const failed = await confirm(ready.candidate)
  process.env.PI_DOABLE_STARTER = starter
  assert.equal(failed.state, 'blocked')
  assert.equal(git('rev-parse', 'HEAD'), ready.candidate)
  const retry = await restore(failed.request!)
  assert.equal(retry.state, 'ready', retry.message)
  assert.equal(retry.action, 'retry')
  const result = await restore(failed.request!, retry.request)
  assert.equal(result.state, 'live', result.message)
  assert.equal(result.artifact, failed.artifact)
  assert.equal(result.source, failed.request)
  assert.deepEqual((await rows())[0].result, result)
  assert.equal(git('rev-parse', 'HEAD'), ready.candidate)
})

it('rejects the current receipt and rechecks target permissions and actor at confirmation', async (t) => {
  const { k, alice, a, bob, b, thing, restore, rows, publish, first, revoke } = await setup(t)
  const source = first.request!
  assert.equal((await restore(source)).state, 'blocked')
  const second = await publish()
  const { request } = await restore(source)
  assert.ok(request)
  const args = { id: 'studio', source, request, target: 'staging' }
  const other = await k.holding(bob, b, thing, (ref, c) => ref.redeploy!(args, c))
  assert.equal(other.state, 'blocked')
  process.env.PI_DOABLE_PRODUCTION = 'local'
  await assert.rejects(
    k.holding(alice, a, thing, (ref, c) => ref.redeploy!({ ...args, target: 'production' }, c)),
    { code: 'forbidden' },
  )
  const different = await k.holding(alice, a, thing, (ref, c) =>
    ref.redeploy!({ ...args, id: 'other' }, c),
  )
  assert.equal(different.state, 'blocked')
  assert.equal((await restore(second.request!, request)).state, 'blocked')
  assert.equal((await restore(source, 'invalid')).state, 'blocked')
  await revoke()
  await assert.rejects(restore(source, request), { code: 'forbidden' })
  assert.equal((await rows()).length, 2)
})

it('checks binding policy again before the route switch, even if it changed during launch', async (t) => {
  const { k, alice, a, thing, check, confirm, bind } = await fixture(t)
  const relay = await stagingFixture(t)
  const site = { id: 'studio', target: 'staging' }
  const grant = {
    site: site.id,
    target: site.target,
    connection: 'mock-analytics',
    operation: 'track',
    version: 1,
  }
  process.env.PI_DOABLE_RELEASE_BINDINGS = JSON.stringify([grant])
  t.after(() => {
    delete process.env.PI_DOABLE_RELEASE_BINDINGS
  })
  await bind(grant.connection)
  const first = await confirm((await check()).candidate)
  assert.equal(first.state, 'live', first.message)
  await bind(grant.connection, false)
  const second = await confirm((await check()).candidate)
  assert.equal(second.state, 'live', second.message)
  const restore = (request?: string) =>
    k.holding(alice, a, thing, (ref, c) =>
      ref.redeploy!({ ...site, source: first.request!, request }, c),
    )
  const ready = await restore()
  assert.equal(ready.state, 'ready', ready.message)
  relay.once('request', () => {
    delete process.env.PI_DOABLE_RELEASE_BINDINGS
  })
  const failed = await restore(ready.request)
  assert.equal(failed.state, 'blocked', failed.message)
  assert.match(failed.message, /not approved/)
  const rows = await k.holding(alice, a, thing, (ref, c) => ref.releases!(site, c))
  assert.equal(rows.find((row) => row.routed)?.result.request, second.request)
})

it('keeps the healthy route on probe failure and rejects a concurrent stale rollback', async (t) => {
  const { first, publish, restore, rows, relay } = await setup(t)
  const second = await publish()
  const source = first.request!
  const ready = await restore(source)
  relay.setHealthy(false)
  const failed = await restore(source, ready.request)
  assert.equal(failed.state, 'blocked')
  assert.match(failed.message, /health check/i)
  assert.equal((await rows()).find((row) => row.routed)?.result.request, second.request)
  relay.setHealthy(true)
  const [a, b] = await Promise.all([restore(source), restore(source)])
  const attempts = await Promise.all([restore(source, a.request), restore(source, b.request)])
  assert.deepEqual(attempts.map((r) => r.state).sort(), ['blocked', 'live'])
  assert.match(attempts.find((r) => r.state === 'blocked')!.message, /changed/)
  assert.equal(
    (await rows()).find((row) => row.routed)?.result.request,
    attempts.find((r) => r.state === 'live')!.request,
  )
})

it('reports a mismatched live digest and allows restoring the same request', async (t) => {
  const { repo, first, restore, rows } = await setup(t)
  const path = repo + '.staging/studio.json'
  const live = JSON.parse(readFileSync(path, 'utf8'))
  live.artifact = 'sha256:' + 'b'.repeat(64)
  writeFileSync(path, JSON.stringify(live))
  const [receipt] = await rows()
  assert.ok(!receipt.routed)
  assert.equal(receipt.mismatch, true)
  const review = await restore(first.request!)
  assert.equal(review.state, 'ready', review.message)
  assert.match(review.message, /mismatch/i)
  const restored = await restore(first.request!, review.request)
  assert.equal(restored.state, 'live', restored.message)
  assert.equal((await rows())[0].routed, true)
})

it('expires publish and rollback confirmations at ten minutes without switching routes', async (t) => {
  const { first, publish, restore, check, confirm, rows } = await setup(t)
  const second = await publish()
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const ready = await restore(first.request!)
  assert.equal(ready.state, 'ready')
  const candidate = await check()
  assert.equal(candidate.state, 'ready', candidate.message)
  t.mock.timers.tick(600_000)
  assert.match((await confirm(candidate.candidate)).message, /expired/i)
  assert.match((await restore(first.request!, ready.request)).message, /expired/i)
  assert.equal((await rows()).find((row) => row.routed)?.result.request, second.request)
})

it('flags a routed request absent from restored release history', async (t) => {
  const { repo, rows } = await setup(t)
  const path = repo + '.staging/studio.json'
  const live = JSON.parse(readFileSync(path, 'utf8'))
  live.request = crypto.randomUUID()
  writeFileSync(path, JSON.stringify(live))
  const [receipt] = await rows()
  assert.ok(!receipt.routed)
  assert.equal(receipt.mismatch, true)
})

it('reports a live route even when Pi has no receipts for this target', async (t) => {
  const { repo, k, alice, a, thing, rows } = await setup(t)
  const live = readFileSync(repo + '.staging/studio.json')
  writeFileSync(repo + '.staging/studio.production.json', live)
  await assert.rejects(
    k.holding(alice, a, thing, (ref, c) =>
      ref.releases!({ id: 'studio', target: 'production' }, c),
    ),
    /Live route mismatch/,
  )
  assert.ok((await rows())[0].routed)
})
