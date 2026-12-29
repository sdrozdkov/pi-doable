import type { Provider, Route, Pin, Resolve, Outcome } from '../deployment.ts'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { it } from 'node:test'
import { fixture, stagingFixture } from './publish-fixture.ts'

it('an unconfigured staging target cannot check or publish a saved draft', async (t) => {
  process.env.PI_DOABLE_STAGING = 'off'
  t.after(() => {
    delete process.env.PI_DOABLE_STAGING
  })
  const { check, confirm, save } = await fixture(t)
  await stagingFixture(t)
  await save('Not a deployment')
  await assert.rejects(check(), { code: 'forbidden' })
  await assert.rejects(confirm(), { code: 'forbidden' })
})

it('history distinguishes an unhealthy target from its successful release', async (t) => {
  const { check, confirm, k, alice, a, thing } = await fixture(t)
  const relay = await stagingFixture(t)
  const result = await confirm((await check()).candidate)
  assert.equal(result.state, 'live')
  relay.setHealthy(false)
  const [row] = await k.holding(alice, a, thing, (ref, c) =>
    ref.releases!({ id: 'studio', target: 'staging' }, c),
  )
  assert.equal(row.health, 'unhealthy')
  assert.deepEqual(row.result, result)
})

it('the session offers neither target when deployment is off', async (t) => {
  process.env.PI_DOABLE_STAGING = 'off'
  t.after(() => {
    delete process.env.PI_DOABLE_STAGING
  })
  const { k, alice, a, thing } = await fixture(t)
  await k.holding(alice, a, thing, async (ref, c) => {
    assert.equal(await ref.stagingEnabled!(c), false)
    assert.equal(await ref.productionEnabled!(c), false)
  })
})

// In-memory destination; Git, callers, confirmation and journal are real.
class Memory implements Provider {
  guarantees = { restore: true, reconcile: true, pinned: true, atomicHealth: true }
  route?: Route
  async observe() {
    return this.route
  }
  async healthy() {
    return true
  }
  async available() {
    return true
  }
  async promote(pin: Pin, authorize: () => Promise<void>): Promise<Outcome> {
    await authorize()
    this.route = { ...pin, instance: pin.request }
    return 'live' as const
  }
  restore = this.promote
}

async function setup(t: TestContext) {
  const staging = new Memory(),
    production = new Memory()
  const resolve: Resolve = ({ target }) => (target === 'production' ? production : staging)
  const f = await fixture(t, resolve)
  await stagingFixture(t) // synthetic build and link checks
  const { k, a, alice, project, thing, check } = f
  process.env.PI_DOABLE_PRODUCTION = 'local'
  t.after(() => {
    delete process.env.PI_DOABLE_PRODUCTION
  })
  await k.role(project, project, { kind: 'person', person: alice.person }, 'editor')
  const ops = (target: string) => {
    const site = { id: 'studio', target }
    const publish = ({ candidate, request }: { candidate: string; request?: string }) =>
      k.holding(alice, a, thing, (ref, c) => ref.publish!({ ...site, candidate, request }, c))
    return {
      publish,
      next: async () => publish(await check(target)),
      history: () => k.holding(alice, a, thing, (ref, c) => ref.releaseHistory!(site, c)),
      rows: () => k.holding(alice, a, thing, (ref, c) => ref.releases!(site, c)),
      restore: (source: string, request?: string) =>
        k.holding(alice, a, thing, (ref, c) => ref.redeploy!({ ...site, source, request }, c)),
    }
  }
  return { ...f, staging, production, stage: ops('staging'), live: ops('production') }
}

it('serves staging v12 alongside production v9, then restores staging alone', async (t) => {
  const { stage, live, save, k, alice, a, thing } = await setup(t)
  await save('Studio v9')
  const nine = await live.next()
  assert.equal(nine.state, 'live', nine.message)
  const earlier = await stage.next()
  const edit = async () => k.holding(alice, a, thing, (ref, c) => ref.draft!({ id: 'studio' }, c))
  const draft = await edit()
  await k.holding(alice, a, thing, (ref, c) =>
    ref.saveDraft!(
      { id: 'studio', version: draft.version, copy: { ...draft.copy, heading: 'Studio v12' } },
      c,
    ),
  )
  const twelve = await stage.next()
  assert.equal(twelve.state, 'live', twelve.message)
  assert.notEqual(twelve.candidate, nine.candidate)
  const routed = async (ops: typeof stage) => (await ops.rows()).find((r) => r.routed)
  assert.equal((await routed(stage))?.health, 'healthy')
  assert.deepEqual((await routed(stage))?.result, twelve)
  assert.deepEqual((await routed(live))?.result, nine)
  assert.equal((await stage.restore(nine.request!)).state, 'blocked')
  const review = await stage.restore(earlier.request!)
  assert.equal(review.state, 'ready', review.message)
  const restored = await stage.restore(earlier.request!, review.request)
  assert.equal(restored.state, 'live', restored.message)
  assert.equal(restored.candidate, earlier.candidate)
  assert.equal(restored.artifact, earlier.artifact)
  assert.deepEqual((await routed(stage))?.result, restored)
  assert.deepEqual((await routed(live))?.result, nine)
  assert.equal((await edit()).copy.heading, 'Studio v12')
})

it('refuses destinations without exact restore or interruption guarantees before checking', async (t) => {
  const { staging, check } = await setup(t)
  for (const unsupported of ['restore', 'reconcile', 'pinned', 'atomicHealth'] as const) {
    staging.guarantees[unsupported] = false
    const job = await check()
    assert.equal(job.state, 'blocked')
    assert.match(job.message, /unsupported/i)
    staging.guarantees[unsupported] = true
  }
})

it('losing the checked artifact blocks the merge and losing a retained artifact blocks restore', async (t) => {
  const { staging, check, stage } = await setup(t)
  const first = await stage.next()
  const job = await check()
  staging.available = async () => false
  const failed = await stage.publish(job)
  assert.equal(failed.state, 'blocked')
  assert.match(failed.message, /missing/i)
  assert.equal((await stage.rows()).find((r) => r.routed)?.result.request, first.request)
  staging.available = async () => true
  const second = await stage.next()
  assert.equal(second.shared, first.candidate)
  staging.available = async () => false
  assert.match((await stage.restore(first.request!)).message, /missing/i)
})

it('a lost acknowledgement after promotion or restore is reconciled before replay', async (t) => {
  const { staging, stage, check } = await setup(t)
  const first = await stage.next()
  const ready = await check()
  const commit = staging.promote.bind(staging)
  staging.promote = staging.restore = async (...args) => {
    await commit(...args)
    throw Error('lost acknowledgement')
  }
  const uncertain = await stage.publish(ready)
  assert.equal(uncertain.state, 'promoting')
  const replay = await stage.publish(ready)
  assert.equal(replay.state, 'live')
  assert.deepEqual(
    (await stage.rows()).map((r) => r.result),
    [replay, first],
  )
  const review = await stage.restore(first.request!)
  const restore = () => stage.restore(first.request!, review.request)
  assert.equal((await restore()).state, 'promoting')
  const restored = await restore()
  assert.equal(restored.state, 'live')
  const rows = await stage.rows()
  assert.deepEqual(
    rows.map((r) => r.result),
    [restored, replay, first],
  )
  assert.ok(rows[0].routed)
})

it('keeps unresolved attempts visible and prevents a second switch while status is unknown', async (t) => {
  const { staging, stage, check } = await setup(t)
  const first = await stage.next()
  const ready = await check()
  const observe = staging.observe.bind(staging)
  staging.promote = async () => {
    staging.observe = async () => {
      throw Error('internal failure')
    }
    throw Error('interrupted')
  }
  assert.equal((await stage.publish(ready)).state, 'promoting')
  const [pending] = await stage.rows()
  assert.equal(pending.result.state, 'promoting')
  assert.equal(pending.health, 'unknown')
  assert.match((await stage.restore(first.request!)).message, /reconcile/i)
  staging.observe = observe
  const [failed, routed] = await stage.rows()
  assert.equal(failed.result.state, 'blocked')
  assert.equal(routed.routed, true)
  const retry = await stage.restore(ready.request!)
  assert.equal(retry.action, 'retry')
  const result = await stage.restore(ready.request!, retry.request)
  assert.equal(result.state, 'live')
  assert.equal(result.artifact, ready.artifact)
})

it('a failed health gate keeps the previous observed version separate from the merged request', async (t) => {
  const { staging, stage, save } = await setup(t)
  const first = await stage.next()
  await save('Unhealthy candidate')
  staging.promote = async () => 'health'
  const failed = await stage.next()
  assert.equal(failed.state, 'blocked')
  assert.equal(failed.merged, true)
  const [attempt, previous] = await stage.rows()
  assert.equal(attempt.result.candidate, failed.candidate)
  assert.equal(previous.observedRevision, first.candidate)
  assert.equal(previous.health, 'healthy')
  staging.healthy = async () => false
  const [, offline] = await stage.rows()
  assert.equal(offline.health, 'unhealthy')
  assert.equal(offline.result.state, 'live')
})

it('keeps an uncertain switch pending across unsupported History and replay', async (t) => {
  const { staging, stage, check } = await setup(t)
  const ready = await check()
  const promote = staging.promote.bind(staging)
  staging.promote = async (...args) => {
    await promote(...args)
    throw Error('lost acknowledgement')
  }
  assert.equal((await stage.publish(ready)).state, 'promoting')
  staging.guarantees.reconcile = false
  const observe = staging.observe.bind(staging)
  staging.observe = async () => undefined
  const [pending] = await stage.rows()
  assert.equal(pending.result.state, 'promoting')
  assert.equal((await stage.history()).status.state, 'unsupported')
  const replay = await stage.publish(ready)
  assert.equal(replay.state, 'promoting')
  assert.match(replay.message, /unsupported/i)
  assert.match((await stage.restore(ready.request!)).message, /unsupported/i)
  staging.observe = observe
  staging.guarantees.reconcile = true
  assert.equal((await stage.publish(ready)).state, 'live')
})

it('distinguishes digest-only skew from the successful receipt', async (t) => {
  const { stage, staging } = await setup(t)
  const receipt = await stage.next()
  const artifact = `sha256:${'b'.repeat(64)}`
  assert.notEqual(receipt.artifact, artifact)
  staging.route!.artifact = artifact
  const { status, rows: [row] } = await stage.history()
  assert.ok(row.mismatch && !row.routed)
  assert.deepEqual(row.result, receipt)
  assert.equal(status.artifact, artifact)
  assert.equal(status.revision, receipt.candidate)
  assert.ok(status.mismatch)
})

it('shows target status without inventing releases for an empty journal', async (t) => {
  const { stage, staging } = await setup(t)
  const revision = 'c'.repeat(40), artifact = `sha256:${'d'.repeat(64)}`
  staging.route = { revision, artifact, instance: 'private' }
  const { status, rows } = await stage.history()
  assert.deepEqual(rows, [])
  assert.deepEqual(status, { state: 'observed', revision, artifact, health: 'healthy', mismatch: true })
  staging.route = { revision: 'private', artifact: 'private', instance: 'private' }
  assert.doesNotMatch(JSON.stringify(await stage.history()), /private/)
  staging.route = undefined
  assert.equal((await stage.history()).status.state, 'absent')
  staging.observe = async () => {
    throw Error('private')
  }
  const unknown = await stage.history()
  assert.equal(unknown.status.state, 'unknown')
  assert.doesNotMatch(JSON.stringify(unknown), /private/)
})

it('discovery distinguishes observation failure from confirmed absence', async (t) => {
  const staging = new Memory()
  const production = new Memory()
  const { k, alice, a, thing } = await fixture(t, ({ target }) => target === 'staging' ? staging : production)
  const discover = () => k.holding(alice, a, thing, (ref, c) => ref.discovery!({ id: 'studio' }, c))
  const absent = await discover()
  staging.observe = async () => { throw Error('private') }
  const unknown = await discover()
  const history = (target: string) => k.holding(alice, a, thing, (ref, c) =>
    ref.releaseHistory!({ id: 'studio', target }, c))
  assert.equal((await history('staging')).status.state, 'unknown')
  production.route = { instance: 'private', revision: 'a'.repeat(40), artifact: `sha256:${'b'.repeat(64)}` }
  assert.equal((await history('production')).status.state, 'observed')
  const routed = await discover()
  assert.deepEqual(absent.routes, [
    { target: 'staging', configuration: 'enabled', state: 'absent' },
    { target: 'production', configuration: 'unconfigured', state: 'absent' },
  ])
  assert.equal(unknown.routes[0].state, 'unknown')
  assert.deepEqual(routed.routes, [
    { target: 'staging', configuration: 'enabled', state: 'unknown' },
    { target: 'production', configuration: 'unconfigured', state: 'observed' },
  ])
  assert.doesNotMatch(JSON.stringify(routed), /private/)
  production.guarantees.reconcile = false
  assert.equal((await discover()).routes[1].state, 'unsupported')
})

it('returns terminal publish and rollback receipts even when recovery becomes unsupported', async (t) => {
  const { stage, staging, check } = await setup(t)
  const first = await check()
  const receipt = await stage.publish(first)
  await stage.next()
  const review = await stage.restore(first.request!)
  const confirm = () => stage.restore(first.request!, review.request)
  const restored = await confirm()
  assert.equal(restored.state, 'live')
  staging.guarantees.reconcile = false
  assert.deepEqual(await stage.publish(first), receipt)
  assert.deepEqual(await confirm(), restored)
})

it('replays an uncertain rollback until reconciliation is supported again', async (t) => {
  const { stage, staging, save } = await setup(t)
  const first = await stage.next()
  await save('Later version')
  await stage.next()
  const review = await stage.restore(first.request!)
  const confirm = () => stage.restore(first.request!, review.request)
  const restore = staging.restore.bind(staging)
  staging.restore = async (...args) => {
    await restore(...args)
    throw Error('lost acknowledgement')
  }
  assert.equal((await confirm()).state, 'promoting')
  staging.guarantees.reconcile = false
  const replay = await confirm()
  assert.equal(replay.state, 'promoting')
  assert.equal(replay.request, review.request)
  assert.match(replay.message, /unsupported/i)
  staging.guarantees.reconcile = true
  assert.equal((await confirm()).state, 'live')
})
