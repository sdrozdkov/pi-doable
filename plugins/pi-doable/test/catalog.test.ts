import assert from 'node:assert/strict'
import { it } from 'node:test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ids } from '@earendil-works/pi-roam/v1/testing'
import { Catalog } from '../contract.ts'
import { websiteFixture } from './website-fixture.ts'
import { KindTools } from '@earendil-works/pi-roam/v1/worker/harness'

it('a Participant creates a shared website that another project member finds by name', async (t) => {
  const { repo, git, k, project, creator, reader, thing } = await websiteFixture(t)
  const brief = { name: 'Open studio', goal: 'A weekend for local makers' }
  const create = (who = creator) =>
    k.holding(who, project, thing, (ref, c) => ref.create!(brief, c))
  const find = (query = '') =>
    k.holding(reader, project, thing, (ref, c) => ref.find!({ query }, c))
  await assert.rejects(create(reader))
  await k.role(project, thing, { kind: 'person', person: reader.person }, 'participant')
  await assert.rejects(create(reader), { code: 'forbidden' })
  await k.holding(creator, project, thing, async (ref, c) => {
    await assert.rejects(ref.create!({ ...brief, id: '../outside' }, c))
    await assert.rejects(ref.create!({ ...brief, designSystem: 'floating' }, c))
  })
  const starter = process.env.PI_DOABLE_STARTER
  process.env.PI_DOABLE_STARTER = join(repo, 'missing')
  await assert.rejects(create())
  assert.deepEqual(await find(), [])
  process.env.PI_DOABLE_STARTER = starter
  const results = await Promise.allSettled([create(), create()])
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
  await assert.rejects(create())
  const site = results.find((r) => r.status === 'fulfilled')!.value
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
  await k.holding(creator, project, thing, async (ref, c) => {
    for (const name of ['2026 Summer Campaign', 'A'.repeat(47) + ' brand campaign']) {
      const campaign = await ref.create!({ ...brief, name }, c)
      assert.equal(campaign.name, name)
      assert.match(campaign.id, /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)
      assert(campaign.id.length <= 48)
    }
  })
  await k.role(project, project, { kind: 'person', person: reader.person }, 'none')
  await assert.rejects(find())
})

it('select by name asks for a specific website ID when names repeat', async (t) => {
  const { k, project, creator, thing } = await websiteFixture(t)
  const agent = { kind: 'worker', session: ids.session('team') } as const
  await k.holding(creator, project, thing, async (ref, c) => {
    const brief = { name: 'Studio', goal: 'Visit our workshop' }
    assert.equal((await ref.create!(brief, c)).id, 'studio')
    await ref.create!({ ...brief, id: 'studio-two' }, c)
  })
  await k.holding(agent, project, thing, async (ref, c) => {
    await assert.rejects(ref.select!({ name: 'Studio' }, c), /multiple websites.*ID/i)
    await assert.rejects(ref.select!({ name: 'studio' }, c), /multiple websites.*ID/i)
    assert.equal((await ref.select!({ id: 'studio' }, c)).id, 'studio')
  })
})

it('selecting a website in a general session does not unlock worker creation guidance', async (t) => {
  const { k, project, creator, thing } = await websiteFixture(t)
  const agent = { kind: 'worker', session: ids.session('team') } as const
  await k.holding(creator, project, thing, (ref, c) =>
    ref.create!({ name: 'Team', goal: 'Meet our team' }, c),
  )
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
      heading: 'Team', description: 'A team site', assumptions: 'Demo only', cta: 'Meet us', pages: [],
    }, c), /new Website session/i)
  })
  await k.holding(reader, project, thing, async ref => assert.equal(typeof ref.generate, 'undefined'))
  await k.holding(creator, project, thing, async ref => assert.equal(typeof ref.generate, 'function'))
})

it('a Viewer discovers shared changes by brand without a running renderer', async (t) => {
  const { k, project, creator, reader, thing } = await websiteFixture(t)
  await k.holding(creator, project, thing, (ref, c) =>
    ref.create!({ name: 'Studio', brand: 'North', goal: 'Our workshop' }, c))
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
  const { k, project, creator, reader, thing } = await websiteFixture(t)
  const create = (name: string) => k.holding(creator, project, thing, (ref, c) =>
    ref.create!({ name, goal: 'Visit us' }, c))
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
