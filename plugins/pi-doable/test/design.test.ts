import assert from 'node:assert/strict'
import { it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { BACKGROUND_CONTEXT as bg } from '@earendil-works/pi-roam/v1'
import { ids, kindServer } from '@earendil-works/pi-roam/v1/testing'
import { Catalog } from '../contract.ts'
import server from '../server.ts'

it('only maintainers publish immutable packages with retrievable source', async (t) => {
  const repo = mkdtempSync(join(tmpdir(), 'sites-'))
  t.after(() => rmSync(repo, { recursive: true, force: true }))
  const git = (...args: string[]) => execFileSync('git', args, { cwd: repo })
  git('init', '-q')
  git(
    '-c',
    'user.name=Demo',
    '-c',
    'user.email=test@example.org',
    'commit',
    '--allow-empty',
    '-m',
    'base',
  )
  const k = await kindServer(
    { name: 'doable.sites', root: fileURLToPath(new URL('../', import.meta.url)), server },
    Catalog,
    bg,
  )
  t.after(() => k.close())
  const project = await k.workspace(ids.session('team'))
  Object.assign(process.env, {
    PI_DOABLE_PROJECT: project,
    PI_DOABLE_REPO: repo,
    PI_DOABLE_STARTER: resolve('../../starter'),
  })
  const creator = await k.person('Creator'),
    reader = await k.person('Reader')
  await k.role(project, project, { kind: 'person', person: creator.person }, 'participant')
  await k.role(project, project, { kind: 'person', person: reader.person }, 'viewer')
  const thing = await k.thingIn(project)
  const editor = await k.person('Maintainer')
  const party = { kind: 'person', person: editor.person } as const
  await k.role(project, project, party, 'editor')
  const source = readFileSync('../../validation/fixtures/cove.json', 'utf8')
  const publish = (who = editor, input = source) =>
    k.holding(who, project, thing, (ref, c) => ref.publishDesign!({ source: input }, c))
  const pin = 'cove@1.0.0'
  await assert.rejects(publish(creator))
  await assert.rejects(publish(reader))
  await assert.rejects(publish(editor, source.replace('#352431', 'url(https://example.org)')))
  await publish()
  await assert.rejects(publish(editor, source.replace('square', 'pill')))
  const brief = { name: 'Studio', goal: 'Book a class', designSystem: pin }
  await k.holding(creator, project, thing, async (ref, c) => {
    await assert.rejects(ref.create!({ ...brief, designSystem: 'missing@1.0.0' }, c))
    const site = await ref.create!(brief, c)
    assert.equal(site.brand, 'Cove Press')
    await ref.create!({ ...brief, name: 'Books' }, c)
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
  const upgrade = { id: 'studio', from: pin, to: v2 }
  await assert.rejects(k.holding(reader, project, thing, (ref, c) => ref.adoptDesign!(upgrade, c)))
  await k.holding(creator, project, thing, async (ref, c) => {
    assert.deepEqual(
      (await ref.find!({ query: '' }, c)).map((s) => s.designSystem),
      [pin, pin],
    )
    await ref.adoptDesign!(upgrade, c)
    await assert.rejects(ref.adoptDesign!(upgrade, c))
    assert.deepEqual(
      (await ref.find!({ query: '' }, c)).map((s) => s.designSystem),
      [pin, v2],
    )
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
    await assert.rejects(ref.publishDesign!({ source: source.replace(pin, 'cove@3.0.0') }, c))
  })
})
