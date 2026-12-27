import assert from 'node:assert/strict'
import { it } from 'node:test'
import { mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { current } from '../staging.ts'
import { fixture, stagingFixture } from './publish-fixture.ts'

it('local production requires Owner configuration and current project Editor access', async (t) => {
  const { k, alice, a, project, thing, check, shared, git } = await fixture(t)
  await stagingFixture(t)
  const caller = { kind: 'person', person: alice.person } as const
  const promote = (candidate: string, request?: string) =>
    k.holding(alice, a, thing, (ref, c) =>
      ref.publish!({ id: 'studio', target: 'production', candidate, request }, c),
    )
  await k.role(project, project, caller, 'editor')
  delete process.env.PI_DOABLE_PRODUCTION
  await assert.rejects(check('production'))
  process.env.PI_DOABLE_PRODUCTION = 'local'
  await assert.rejects(check('other'))
  const job = await check('production')
  assert.equal(job.state, 'ready', job.message)
  assert.equal((await promote(shared, job.request)).state, 'blocked')
  await k.role(project, project, caller, 'participant')
  await k.role(project, thing, caller, 'editor')
  await assert.rejects(check('production'), { code: 'forbidden' })
  await assert.rejects(promote(job.candidate, job.request), { code: 'forbidden' })
  assert.equal(git('rev-parse', 'HEAD'), shared)
})

it('duplicates and stale confirmations produce a single recorded live artifact', async (t) => {
  const { k, alice, a, project, thing, check, advance, git } = await fixture(t)
  await stagingFixture(t)
  process.env.PI_DOABLE_PRODUCTION = 'local'
  await k.role(project, project, { kind: 'person', person: alice.person }, 'editor')
  const site = { id: 'studio', target: 'production' }
  const publish = ({ candidate, request }: { candidate: string; request?: string }) =>
    k.holding(alice, a, thing, (ref, c) => ref.publish!({ ...site, candidate, request }, c))
  const history = () => k.holding(alice, a, thing, (ref, c) => ref.releases!(site, c))
  const stale = await check(site.target)
  await advance()
  assert.match((await publish(stale)).message, /changed/)
  const ready = await check(site.target)
  assert.ok(ready.request)
  assert.equal((await publish({ ...ready, request: stale.request })).state, 'blocked')
  assert.equal((await publish({ candidate: ready.candidate })).state, 'blocked')
  const [first, retry] = await Promise.all([publish(ready), publish(ready)])
  assert.equal(first.state, 'live', first.message)
  assert.deepEqual(retry, first)
  assert.deepEqual(await publish(ready), first)
  assert.equal(git('rev-parse', 'HEAD'), ready.candidate)
  const rows = await history()
  assert.equal(rows.length, 2)
  assert.equal(rows[1].result.state, 'blocked')
  assert.equal(rows[0].actor, alice.person)
  assert.equal(rows[0].target, site.target)
  assert.equal(rows[0].id, site.id)
  assert.ok(Date.parse(rows[0].at))
  assert.deepEqual(rows[0].result, first)
  assert.ok(first.checks.includes('Health'))
  assert.equal(first.artifact, ready.artifact)
})

it('two Editors confirming different candidates cannot both win the same target', async (t) => {
  const { k, project, thing, alice, a, bob, b, git, competing } = await fixture(t)
  await stagingFixture(t)
  process.env.PI_DOABLE_PRODUCTION = 'local'
  await competing()
  const site = { id: 'studio', target: 'production' }
  const contenders = [
    [alice, a],
    [bob, b],
  ] as const
  for (const [person] of contenders)
    await k.role(project, project, { kind: 'person', person: person.person }, 'editor')
  const jobs = await Promise.all(
    contenders.map(([person, workspace]) =>
      k.holding(person, workspace, thing, (ref, c) => ref.checkRelease!(site, c)),
    ),
  )
  for (const job of jobs) assert.equal(job.state, 'ready', job.message)
  assert.notEqual(jobs[0].candidate, jobs[1].candidate)
  const results = await Promise.all(
    contenders.map(([person, workspace], i) =>
      k.holding(person, workspace, thing, (ref, c) =>
        ref.publish!({ ...site, candidate: jobs[i].candidate, request: jobs[i].request }, c),
      ),
    ),
  )
  const winner = results.findIndex((result) => result.state === 'live')
  assert.ok(winner >= 0)
  assert.match(results[1 - winner].message, /changed/)
  assert.equal(git('rev-parse', 'HEAD'), jobs[winner].candidate)
  const rows = await k.holding(alice, a, thing, (ref, c) => ref.releases!(site, c))
  assert.deepEqual(
    rows.filter((row) => row.result.state === 'live').map((row) => row.actor),
    [contenders[winner][0].person],
  )
})

it('staging approvals cannot authorize production, even when the target is switched on confirmation', async (t) => {
  const { k, project, thing, alice, a, check, bind, git, shared } = await fixture(t)
  await stagingFixture(t)
  process.env.PI_DOABLE_PRODUCTION = 'local'
  await k.role(project, project, { kind: 'person', person: alice.person }, 'editor')
  const grant = {
    site: 'studio',
    target: 'staging',
    connection: 'mock-analytics',
    operation: 'track',
    version: 1,
  }
  process.env.PI_DOABLE_RELEASE_BINDINGS = JSON.stringify([grant])
  await bind(grant.connection)
  const stage = await check()
  assert.equal(stage.state, 'ready', stage.message)
  const confirm = ({ candidate, request }: { candidate: string; request?: string }) =>
    k.holding(alice, a, thing, (ref, c) =>
      ref.publish!({ id: 'studio', target: 'production', candidate, request }, c),
    )
  assert.equal((await confirm(stage)).state, 'blocked')
  assert.match((await check('production')).message, /not approved for production/)
  process.env.PI_DOABLE_RELEASE_BINDINGS = JSON.stringify([{ ...grant, target: 'production' }])
  const job = await check('production')
  assert.equal(job.state, 'ready', job.message)
  delete process.env.PI_DOABLE_RELEASE_BINDINGS
  assert.match((await confirm(job)).message, /not approved for production/)
  assert.equal(git('rev-parse', 'HEAD'), shared)
})

it('records lost production access after merge without replacing the live route', async (t) => {
  const { k, alice, a, project, thing, check, save, repo, git } = await fixture(t)
  const relay = await stagingFixture(t)
  process.env.PI_DOABLE_PRODUCTION = 'local'
  await k.role(project, project, { kind: 'person', person: alice.person }, 'editor')
  const site = { id: 'studio', target: 'production' } as const
  const publish = ({ candidate, request }: { candidate: string; request?: string }) =>
    k.holding(alice, a, thing, (ref, c) => ref.publish!({ ...site, candidate, request }, c))
  const first = await publish(await check(site.target))
  assert.equal(first.state, 'live', first.message)
  await save('Updated studio')
  const ready = await check(site.target)
  assert.equal(ready.state, 'ready', ready.message)
  relay.once('request', () => {
    delete process.env.PI_DOABLE_PRODUCTION
  })
  const failed = await publish(ready)
  process.env.PI_DOABLE_PRODUCTION = 'local'
  assert.equal(git('rev-parse', 'HEAD'), ready.candidate)
  assert.equal((await current(repo, site.id, site.target))?.request, first.request)
  const rows = await k.holding(alice, a, thing, (ref, c) => ref.releases!(site, c))
  assert.deepEqual(rows[0].result, failed)
  assert.equal(failed.state, 'blocked')
  assert.match(failed.message, /access/i)
})

it('reports a route replacement failure without exposing the descriptor path', async (t) => {
  const { k, alice, a, project, thing, check, repo } = await fixture(t)
  const relay = await stagingFixture(t)
  process.env.PI_DOABLE_PRODUCTION = 'local'
  await k.role(project, project, { kind: 'person', person: alice.person }, 'editor')
  const site = { id: 'studio', target: 'production' }
  const { candidate, request } = await check(site.target)
  const path = join(repo + '.staging', 'studio.production.json')
  relay.once('request', () => mkdirSync(path))
  const failed = await k.holding(alice, a, thing, (ref, c) =>
    ref.publish!({ ...site, candidate, request }, c),
  )
  rmSync(path, { recursive: true })
  assert.equal(failed.state, 'blocked')
  assert.match(failed.message, /route/)
  assert.ok(!failed.message.includes(repo))
})
