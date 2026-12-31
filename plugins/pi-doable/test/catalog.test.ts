import { seedWebsite } from './seed.ts'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { it } from 'node:test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ids } from '@earendil-works/pi-roam/v1/testing'
import { Catalog } from '../contract.ts'
import { websiteFixture } from './website-fixture.ts'
import { KindTools } from '@earendil-works/pi-roam/v1/worker/harness'

it('a project member finds an existing shared website by name', async (t) => {
  const { repo, git, k, project, creator, reader, thing } = await websiteFixture(t)
  const brief = { name: 'Open studio', goal: 'A weekend for local makers' }
  const find = (query = '') =>
    k.holding(reader, project, thing, (ref, c) => ref.find!({ query }, c))
  const site = await seedWebsite(repo, creator.person, brief)
  assert.equal(site.id, 'open-studio')
  assert.match(site.warning, /placeholder/i)
  assert.match(site.warning, /unverified/i)
  assert.deepEqual(await find('STUDIO'), [site])
  assert.deepEqual(await find('another'), [])
  const agent = { kind: 'worker', session: ids.session('team') } as const
  const worker = await k.worker(agent.session)
  assert(
    worker
      .contributions(KindTools)
      .some(({ value }) => value.some((entry) => entry.kind === Catalog.name)),
  )
  await k.holding(agent, project, thing, async (ref, c) => {
    assert.equal(ref.prepare, undefined)
    assert.deepEqual(await ref.select!({ name: 'OPEN STUDIO' }, c), site)
  })
  assert.equal(await k.holding(reader, project, thing, (ref, c) => ref.focus!(c)), site.id)
  git('read-tree', 'HEAD')
  const manifest = JSON.parse(git('show', 'HEAD:sites/open-studio/landing.json').toString())
  for (const [id, value] of Object.entries({
    broken: '{',
    leading: JSON.stringify({ ...manifest, id: 'leading', designSystem: 'press@01.0.0' }),
    doubled: JSON.stringify({ ...manifest, id: 'doubled', designSystem: 'press--kit@1.0.0' }),
    forged: JSON.stringify({ ...manifest, id: 'forged', token: 'forbidden' }),
    mismatch: JSON.stringify(manifest),
  })) {
    mkdirSync(join(repo, 'sites', id), { recursive: true })
    writeFileSync(join(repo, 'sites', id, 'landing.json'), value)
    git('add', `sites/${id}`)
  }
  git(
    '-c',
    'user.name=Demo',
    '-c',
    'user.email=test@example.org',
    'commit',
    '-m',
    'invalid manifests',
  )
  assert.deepEqual(await find(), [site])
  await k.role(project, project, { kind: 'person', person: reader.person }, 'none')
  await assert.rejects(find())
})

it('select by name asks for a specific website ID when names repeat', async (t) => {
  const { repo, k, project, creator, thing } = await websiteFixture(t)
  const agent = { kind: 'worker', session: ids.session('team') } as const
  {
    const brief = { name: 'Studio', goal: 'Visit our workshop' }
    assert.equal((await seedWebsite(repo, creator.person, brief)).id, 'studio')
    await seedWebsite(repo, creator.person, { ...brief, id: 'studio-two' })
  }
  await k.holding(agent, project, thing, async (ref, c) => {
    await assert.rejects(ref.select!({ name: 'Studio' }, c), /multiple websites.*ID/i)
    await assert.rejects(ref.select!({ name: 'studio' }, c), /multiple websites.*ID/i)
    assert.equal((await ref.select!({ id: 'studio' }, c)).id, 'studio')
  })
})

it('selecting a website in a general session does not unlock worker creation guidance', async (t) => {
  const { repo, k, project, creator, thing } = await websiteFixture(t)
  const agent = { kind: 'worker', session: ids.session('team') } as const
  await seedWebsite(repo, creator.person, { name: 'Team', goal: 'Meet our team' })
  await k.holding(agent, project, thing, async (ref, c) => {
    await ref.select!({ name: 'Team' }, c)
    assert.deepEqual(await ref.sessionInfo!(c), { project, creating: false })
    await assert.rejects(ref.creationGuidance!({ pin: 'starter@1.0.0' }, c), { code: 'forbidden' })
  })
})

it('only a signed-in Participant can submit a private generation payload, never a session worker', async t => {
  const { k, project, thing, creator, reader } = await websiteFixture(t)
  const worker = { kind: 'worker', session: ids.session('team') } as const
  await k.holding(worker, project, thing, async (ref, c) => {
    assert.equal(ref.generate, undefined)
    assert.equal(ref.shareFirst, undefined)
    assert.equal(ref.previewDraft, undefined)
    assert.equal(typeof ref.generateSession, 'function')
    await assert.rejects(ref.generateSession!({
      source: { app: 'export default () => null', css: 'main{}', copy: '{}', design: 'Test' }, heading: 'Team', description: 'A team site', assumptions: 'Demo only', cta: 'Meet us', pages: [],
    }, c), /new Website session/i)
  })
  await k.holding(reader, project, thing, async ref => assert.equal(typeof ref.generate, 'undefined'))
  await k.holding(creator, project, thing, async ref => assert.equal(typeof ref.generate, 'function'))
})

it('a Viewer discovers shared changes by brand without a running renderer', async (t) => {
  const { repo, k, project, creator, reader, thing } = await websiteFixture(t)
  await seedWebsite(repo, creator.person, { name: 'Studio', brand: 'North', goal: 'Our workshop' })
  await k.holding(reader, project, thing, async (ref, c) => {
    const [site] = await ref.find!({ query: ' NORTH ' }, c)
    assert.equal(site?.id, 'studio')
    const { revision, history } = await ref.review!({ id: site.id }, c)
    const details = await ref.discovery!({ id: site.id }, c)
    assert.equal(details.revision, revision)
    assert.equal(details.changed, history[0].at)
    assert.deepEqual(details.live, [])
  })
})

it('a Viewer can read only a current Shared revision screenshot, never a session draft', {
  skip: !process.env.PI_DOABLE_CAPTURE,
}, async t => {
  const { repo, k, project, creator, reader, thing } = await websiteFixture(t)
  const create = (name: string) => seedWebsite(repo, creator.person, { name, goal: 'Visit us' })
  const { id } = await create('City')
  const revision = await k.holding(reader, project, thing, async (ref, c) =>
    (await ref.review!({ id }, c)).revision)
  const capture = () => k.holding(reader, project, thing, (ref, c) =>
    ref.thumbnail!({ id, revision }, c))
  const start = performance.now()
  const result = await capture()
  const cached = performance.now()
  assert.deepEqual(await capture(), result)
  console.log('Shared screenshot ms (cold, warm)', Math.round(cached - start), Math.round(performance.now() - cached))
  assert.match(result.image ?? '', /^iVBOR/)
  assert.match(result.icon ?? '', /^iVBOR/)
  assert.deepEqual(Object.keys(result).sort(), ['icon', 'image'])
  const worker = { kind: 'worker', session: ids.session('team') } as const
  await k.holding(worker, project, thing, async ref => assert.equal(ref.thumbnail, undefined))
  await create('Rural')
  assert.deepEqual(await capture(), {})
  await k.role(project, project, { kind: 'person', person: reader.person }, 'none')
  await assert.rejects(capture())
})

it('latest five shared changes filter before limiting, break ties by ID and rank unknown times last', async t => {
  const { k, repo, git, project, creator, reader, thing } = await websiteFixture(t)
  const latest = () => k.holding(reader, project, thing, async (ref, c) =>
    (await ref.recent!(c)).map(site => site.id))
  assert.deepEqual(await latest(), [])
  function commit(at = '2021-01-01T00:00:00Z') {
    git('add', 'sites')
    execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '-m', 'Shared'], {
      cwd: repo, env: { ...process.env, GIT_COMMITTER_DATE: at },
    })
  }
  for (const id of ['a','b','c','d','e','f','g','bad']) {
    mkdirSync(join(repo, 'sites', id), { recursive: true })
    writeFileSync(join(repo, 'sites', id, 'landing.json'), JSON.stringify({
      id, name: 'Studio', brand: 'North', designSystem: null,
      language: id === 'bad' ? 'unknown' : 'en', bindings: [], domains: [], targets: [],
    }))
  }
  commit('2020-01-01T00:00:00Z')
  assert.deepEqual(await latest(), ['a','b','c','d','e'])
  writeFileSync(join(repo,'sites/g/index.html'), 'Changed')
  commit()
  assert.deepEqual(await latest(), ['g','a','b','c','d'])
  await k.holding(creator, project, thing, (ref,c) => ref.archiveWebsite!({ id:'a', action:'confirmArchive', version:'' }, c))
  assert.deepEqual(await latest(), ['g','b','c','d','e'])
  // Git can emit a non-ISO expanded year (10000, missing the leading +).
  // The shared Website is still valid even when its history date is not.
  writeFileSync(join(repo, 'sites/b/index.html'), 'Unknown date')
  commit('@253402300800 +0000')
  assert.deepEqual(await latest(), ['g','c','d','e','f'])
  for (const id of ['c','d']) {
    await k.holding(creator, project, thing, (ref,c) => ref.archiveWebsite!({ id, action:'confirmArchive', version:'' }, c))
  }
  assert.deepEqual(await latest(), ['g','e','f','b'])
  await k.holding(creator, project, thing, (ref,c) => ref.renameWebsite!({ id:'b', name:'West', version:'' }, c))
  await k.holding(reader, project, thing, async (ref,c) => {
    const [renamed] = await ref.find!({ query:'West' }, c)
    assert.equal(renamed.name, 'West')
    assert.deepEqual((await ref.recent!(c)).at(-1), renamed)
  })
  await k.role(project, project, { kind:'person', person:reader.person }, 'none')
  await assert.rejects(latest())
})

it('session-only creation: no stale brief, pending or direct create operations even for a Participant', async t => {
  const { k, project, creator, thing } = await websiteFixture(t)
  await k.holding(creator, project, thing, async (ref,c) => {
    assert.equal(typeof ref.startSession, 'function')
    for (const method of ['create','suggest','pending']) assert.equal(Reflect.get(ref, method), undefined, method)
    assert.deepEqual(await ref.find!({ query:'' }, c), [])
  })
})
