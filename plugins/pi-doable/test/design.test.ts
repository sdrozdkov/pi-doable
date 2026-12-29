import { seedWebsite } from './seed.ts'
import assert from 'node:assert/strict'
import { it } from 'node:test'
import { readFileSync } from 'node:fs'
import { ids } from '@earendil-works/pi-roam/v1/testing'
import { websiteFixture } from './website-fixture.ts'

it('only maintainers publish immutable packages with retrievable source', async (t) => {
  const { repo, k, project, creator, reader, thing } = await websiteFixture(t)
  const editor = await k.person('Maintainer')
  const party = { kind: 'person', person: editor.person } as const
  await k.role(project, project, party, 'editor')
  const source = readFileSync('../../validation/fixtures/cove.json', 'utf8')
  const publish = (who = editor, input = source) =>
    k.holding(who, project, thing, (ref, c) => ref.publishDesign!({ reviewedRights: true, source: input }, c))
  const pin = 'cove@1.0.0'
  await assert.rejects(publish(creator))
  await k.role(project, thing, { kind: 'person', person: creator.person }, 'editor')
  await assert.rejects(publish(creator), { code: 'forbidden' })
  await assert.rejects(publish(reader))
  await assert.rejects(publish(editor, source.replace('#352431', 'url(https://example.org)')))
  const custom = JSON.parse(source)
  custom.pin = 'dot@1.0.0'
  custom.components.button = { css: 'border-radius: 6px; letter-spacing: 2px;' }
  custom.tokens.font = { woff2: 'dot.woff2', fallback: 'serif' }
  custom.originals['dot.woff2'] =
    'data:font/woff2;base64,' + readFileSync('../../validation/fixtures/dot.woff2', 'base64')
  const reviewed = JSON.stringify(custom)
  await assert.rejects(publish(editor, reviewed.replace('6px', '6px; } body { color: red')))
  await assert.rejects(publish(editor, reviewed.replace('data:font', 'https://host/font')))
  await publish(editor, reviewed)
  assert.equal(
    await k.holding(editor, project, thing, (ref, c) => ref.designSource!({ pin: custom.pin }, c)),
    reviewed,
  )
  await publish()
  await assert.rejects(publish(editor, source.replace('square', 'pill')))
  const brief = { name: 'Studio', goal: 'Book a class', designSystem: pin }
  await k.holding(creator, project, thing, async (ref, c) => {
    await assert.rejects(seedWebsite(repo, creator.person, { ...brief, designSystem: 'missing@1.0.0' }))
    const site = await seedWebsite(repo, creator.person, brief)
    assert.equal(site.brand, 'Cove Press')
    await seedWebsite(repo, creator.person, { ...brief, name: 'Books' })
  })
  const v2 = 'cove@2.0.0'
  await publish(editor, source.replace(pin, v2).replace('editorial', 'informal'))
  const agent = { kind: 'worker', session: ids.session('team') } as const
  await k.holding(agent, project, thing, async (ref, c) => {
    assert.equal(ref.publishDesign, undefined)
    assert.equal(ref.designSource, undefined)
    assert.equal(ref.adoptDesign, undefined)
    await assert.rejects(ref.guidance!(c))
    await ref.select!({ name: 'Books' }, c)
    assert.deepEqual(await ref.guidance!(c), {
      pin,
      untrustedGuidance: 'Use an editorial voice. Give headlines room; reserve rust for actions.',
    })
  })
  const adopter = await k.person('Adopter')
  await k.role(project, project, { kind: 'person', person: adopter.person }, 'participant')
  const upgrade = { id: 'studio', from: pin, to: v2 }
  await assert.rejects(k.holding(reader, project, thing, (ref, c) => ref.adoptDesign!(upgrade, c)))
  await k.holding(creator, project, thing, async (ref, c) => {
    assert.deepEqual(
      (await ref.find!({ query: '' }, c)).map((s) => s.designSystem),
      [pin, pin],
    )
    await k.holding(adopter, project, thing, (ref, c) => ref.adoptDesign!(upgrade, c))
    await assert.rejects(ref.adoptDesign!(upgrade, c))
    assert.deepEqual(
      (await ref.find!({ query: '' }, c)).map((s) => s.designSystem),
      [pin, v2],
    )
  })
  await k.holding(reader, project, thing, async (ref, c) => {
    const { history } = await ref.review!({ id: 'studio' }, c)
    assert.deepEqual(history.map((change) => change.actor), [adopter.person, creator.person])
  })
  await k.holding(agent, project, thing, async (ref, c) => {
    await ref.select!({ name: 'Studio' }, c)
    assert.match((await ref.guidance!(c)).untrustedGuidance, /informal/)
  })
  await k.holding(editor, project, thing, async (ref, c) => {
    assert.equal(await ref.designSource!({ pin }, c), source)
    assert.deepEqual((await ref.designs!(c)).slice(0, 1), [
      { pin, brand: 'Cove Press', paper: '#f4eadb', ink: '#352431', accent: '#a13723' },
    ])
    await k.role(project, project, party, 'participant')
    await assert.rejects(ref.publishDesign!({ reviewedRights: true, source: source.replace(pin, 'cove@3.0.0') }, c))
  })
})

it('a Participant can read just the requested pin’s untrusted guidance before any site exists', async t => {
  const { repo, k, project, creator, thing } = await websiteFixture(t)
  const editor = await k.person('Maintainer')
  await k.role(project, project, { kind: 'person', person: editor.person }, 'editor')
  const source = readFileSync('../../validation/fixtures/cove.json', 'utf8')
  await k.holding(editor, project, thing, (ref, c) => ref.publishDesign!({ reviewedRights: true, source }, c))
  await k.holding(creator, project, thing, async (ref, c) => {
    const pin = 'cove@1.0.0'
    assert.deepEqual(await ref.creationGuidance!({ pin }, c), {
      pin, untrustedGuidance: 'Use an editorial voice. Give headlines room; reserve rust for actions.',
    })
    await assert.rejects(ref.creationGuidance!({ pin: 'cove@2.0.0' }, c))
    await assert.rejects(ref.creationGuidance!({ pin: 'starter@1.0.0' }, c))
  })
})

it('archiving a temporary selection removes its design guidance', async t => {
  const { repo, k, project, creator, thing } = await websiteFixture(t)
  await k.role(project, project, { kind: 'person', person: creator.person }, 'editor')
  const source = readFileSync('../../validation/fixtures/cove.json', 'utf8')
  await k.holding(creator, project, thing, async (ref, c) => {
    await ref.publishDesign!({ reviewedRights: true, source }, c)
    await seedWebsite(repo, creator.person, { name: 'Studio', goal: 'Book a class', designSystem: 'cove@1.0.0' })
  })
  const agent = { kind: 'worker', session: ids.session('team') } as const
  await k.holding(agent, project, thing, async (ref, c) => {
    await ref.select!({ name: 'Studio' }, c)
    assert.equal((await ref.guidance!(c)).pin, 'cove@1.0.0')
    await k.holding(creator, project, thing, (sites, ctx) =>
      sites.archiveWebsite!({ id: 'studio', action: 'confirmArchive', version: '' }, ctx))
    assert.equal(await ref.focus!(c), '')
    await assert.rejects(ref.guidance!(c), { code: 'forbidden' })
  })
})

it('requires a human rights review for every publication', async t => {
  const { k, project, creator, thing } = await websiteFixture(t)
  await k.role(project, project, { kind: 'person', person: creator.person }, 'editor')
  const source = readFileSync('../../validation/fixtures/cove.json', 'utf8')
  await k.holding(creator, project, thing, async (ref, c) => {
    await assert.rejects(ref.publishDesign!({ source, reviewedRights: false }, c))
    assert.deepEqual(await ref.designs!(c), [])
    await ref.publishDesign!({ source, reviewedRights: true }, c)
  })
})

it('rejects oversized, empty or nonlocal originals before reserving a version', async t => {
  const { k, project, creator, thing } = await websiteFixture(t)
  await k.role(project, project, { kind: 'person', person: creator.person }, 'editor')
  const sample = JSON.parse(readFileSync('../../validation/fixtures/cove.json', 'utf8'))
  await k.holding(creator, project, thing, async (ref, c) => {
    const publish = (originals: Record<string, string>) => ref.publishDesign!({
      source: JSON.stringify({ ...sample, originals }), reviewedRights: true,
    }, c)
    for (const invalid of [
      { 'palette.txt': 'é'.repeat(60001) }, { 'empty.txt': '' }, { '../mark': 'M' },
      Object.fromEntries(Array.from({ length: 33 }, (_, i) => [String(i), 'a'])),
      { image: 'data:image/png;base64,??' },
    ]) await assert.rejects(publish(invalid))
    await publish({ 'palette.txt': 'é'.repeat(60000) })
  })
})

it('rejects invalid mapped marks before reserving its pin', async t => {
  const { k, project, creator, thing } = await websiteFixture(t)
  await k.role(project, project, { kind: 'person', person: creator.person }, 'editor')
  const sample = JSON.parse(readFileSync('../../validation/fixtures/cove.json', 'utf8'))
  await k.holding(creator, project, thing, async (ref, c) => {
    const publish = (mark: string) => ref.publishDesign!({
      source: JSON.stringify({ ...sample, assets: { mark } }), reviewedRights: true,
    }, c)
    for (const mark of [
      'M0 0XZ', 'M0 0L25 0V1Z', 'M0 0LZ', 'M0 0Q1 2 3Z', 'M1 2C0 1 2 3Z',
      'M0 0H-1V24Z', 'M0 0L1,,2Z', 'M1 2M0 0H24V24Z', 'M0 0Z', 'M0 0Q25 0 0 1Z',
    ]) await assert.rejects(publish(mark), mark)
    await publish(sample.assets.mark)
  })
})
