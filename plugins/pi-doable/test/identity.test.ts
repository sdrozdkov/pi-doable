import { seedWebsite } from './seed.ts'
import assert from 'node:assert/strict'
import { it } from 'node:test'
import { websiteFixture } from './website-fixture.ts'

it('only one concurrent rename wins, changing discovery but not the shared revision', async t => {
  const { repo, k, project, creator, reader, thing } = await websiteFixture(t)
  const id = 'studio'
  const before = await k.holding(creator, project, thing, async (ref, c) => {
    await seedWebsite(repo, creator.person, { name: 'Studio', goal: 'Meet the team' })
    return ref.discovery!({ id }, c)
  })
  const rename = (name: string, who = creator) => k.holding(who, project, thing,
    (ref, c) => ref.renameWebsite!({ id, name, version: '' }, c))
  await k.role(project, thing, { kind: 'person', person: reader.person }, 'participant')
  await assert.rejects(rename('Denied', reader), { code: 'forbidden' })
  await assert.rejects(rename('   '))
  await assert.rejects(rename('First\nSecond'))
  const names = ['Workshop', 'Gallery']
  const results = await Promise.allSettled(names.map(name => rename(name)))
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1)
  const name = names[results.findIndex(r => r.status === 'fulfilled')]
  await k.holding(creator, project, thing, async (ref, c) => {
    const [card] = await ref.find!({ query: name }, c)
    assert.equal(card.id, id)
    assert.equal((await ref.select!({ name }, c)).name, name)
    assert.deepEqual(await ref.discovery!({ id }, c), before)
  })
})

it('archive needs confirmation and project permission; only explicit lookup finds it until restored', async t => {
  const { repo, k, project, creator, reader, thing } = await websiteFixture(t)
  const id = 'studio'
  const request = { id, action: 'confirmArchive' as const, version: '' }
  await k.holding(creator, project, thing, async (ref, c) => {
    await seedWebsite(repo, creator.person, { name: 'Studio', goal: 'Open doors' })
    await assert.rejects(ref.archiveWebsite!({ ...request, action: 'archive' as never }, c))
  })
  await k.role(project, thing, { kind: 'person', person: reader.person }, 'participant')
  await k.holding(reader, project, thing, async (ref, c) => {
    await assert.rejects(ref.archiveWebsite!(request, c), { code: 'forbidden' })
  })
  await k.holding(creator, project, thing, async (ref, c) => {
    await ref.archiveWebsite!(request, c)
    assert.deepEqual(await ref.find!({ query: '' }, c), [])
    await assert.rejects(ref.select!({ name: 'Studio' }, c))
    await assert.rejects(ref.renameWebsite!({ id, version: '', name: 'Late' }, c))
    const [site] = await ref.find!({ query: id, includeArchived: true }, c)
    assert.equal(site.archived, true)
    await ref.archiveWebsite!({ id, version: site.version!, action: 'restore' }, c)
    assert.equal((await ref.find!({ query: '' }, c))[0].id, id)
  })
})
