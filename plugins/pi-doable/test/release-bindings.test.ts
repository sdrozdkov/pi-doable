import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { it, type TestContext } from 'node:test'
import { fixture, stagingFixture } from './publish-fixture.ts'

const approval = {
  site: 'studio',
  target: 'staging',
  connection: 'mock-analytics',
  operation: 'track',
  version: 1,
}

async function approvedCandidate(t: TestContext) {
  const draft = await fixture(t)
  await stagingFixture(t)
  process.env.PI_DOABLE_RELEASE_BINDINGS = JSON.stringify([approval])
  await draft.bind('mock-analytics')
  const ready = await draft.check()
  assert.equal(ready.state, 'ready', ready.message)
  return { ...draft, ready }
}

it('publishes a candidate with an approved staging reference', async (t) => {
  const { ready, confirm, git } = await approvedCandidate(t)
  assert.ok(ready.checks.includes('Bindings · mock-analytics'))
  const live = await confirm(ready.candidate)
  assert.equal(live.state, 'live', live.message)
  assert.deepEqual(JSON.parse(git('show', 'HEAD:sites/studio/landing.json')).bindings, [
    'mock-analytics',
  ])
})

it('rechecks approval at confirmation even for an unchanged candidate', async (t) => {
  const { ready, confirm, git, shared } = await approvedCandidate(t)
  delete process.env.PI_DOABLE_RELEASE_BINDINGS
  const blocked = await confirm(ready.candidate)
  assert.equal(blocked.state, 'blocked')
  assert.match(blocked.message, /mock-analytics.*staging/)
  assert.deepEqual(
    blocked.checks,
    ready.checks.filter((check) => !check.includes('mock-analytics')),
  )
  assert.equal(git('rev-parse', 'HEAD'), shared)
})

it('rejects duplicate references and cannot inherit preview or another website or target approval', async (t) => {
  const { bind, check, confirm, git, shared, src } = await fixture(t)
  await stagingFixture(t)
  await bind('mock-analytics')
  for (const policy of [
    [],
    [{ ...approval, target: 'production' }],
    [{ ...approval, site: 'elsewhere' }],
    [{ ...approval, operation: 'submit' }],
    [{ ...approval, version: 2 }],
    [{ ...approval, privateData: 'not-for-display' }],
  ]) {
    process.env.PI_DOABLE_RELEASE_BINDINGS = JSON.stringify(policy)
    const rejected = await check()
    assert.equal(rejected.state, 'blocked')
    assert.match(rejected.message, /mock-analytics.*staging/)
    assert.doesNotMatch(JSON.stringify(rejected), /not-for-display/)
    assert.equal((await confirm(rejected.candidate)).state, 'blocked')
  }
  process.env.PI_DOABLE_RELEASE_BINDINGS = JSON.stringify([approval])
  const file = join(src, '..', 'landing.json')
  const manifest = JSON.parse(readFileSync(file, 'utf8'))
  manifest.bindings.push('mock-analytics')
  writeFileSync(file, JSON.stringify(manifest))
  assert.match((await check()).message, /Duplicate.*mock-analytics/)
  assert.equal(git('rev-parse', 'HEAD'), shared)
})

it('identifies malformed binding slots without reflecting embedded policy data', async (t) => {
  const { ready, check, confirm, git, shared, src } = await approvedCandidate(t)
  const file = join(src, '..', 'landing.json')
  const manifest = JSON.parse(readFileSync(file, 'utf8'))
  manifest.bindings.push({ ...approval, connection: 'mock-crm', privateData: 'not-for-display' })
  writeFileSync(file, JSON.stringify(manifest))
  assert.match((await confirm(ready.candidate)).message, /changed/)
  const result = await check()
  assert.equal(result.state, 'blocked')
  assert.match(result.message, /binding #2/i)
  assert.doesNotMatch(JSON.stringify(result), /not-for-display/)
  assert.equal(git('rev-parse', 'HEAD'), shared)
})

it('checks references inherited by the merge even when absent from the publishing draft', async (t) => {
  const { bind, check, confirm, git, competing } = await fixture(t)
  await stagingFixture(t)
  const checkOther = await competing()
  process.env.PI_DOABLE_RELEASE_BINDINGS = JSON.stringify([approval])
  await bind('mock-analytics')
  const ready = await check()
  assert.equal((await confirm(ready.candidate)).state, 'live')
  process.env.PI_DOABLE_RELEASE_BINDINGS = '[]'
  const rejected = await checkOther()
  assert.equal(rejected.state, 'blocked')
  assert.match(rejected.message, /mock-analytics.*staging/)
  assert.equal(git('rev-parse', 'HEAD'), ready.candidate)
})

it('release checks identify a malformed website manifest', async (t) => {
  const { src, check } = await fixture(t)
  writeFileSync(join(src, '..', 'landing.json'), '{')
  const result = await check()
  assert.equal(result.state, 'blocked')
  assert.match(result.message, /invalid website manifest/i)
})
