import assert from 'node:assert/strict'
import { it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { mkdirSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { BACKGROUND_CONTEXT as bg } from '@earendil-works/pi-roam/v1'
import { ids, kindServer } from '@earendil-works/pi-roam/v1/testing'
import { Catalog } from '../contract.ts'
import server from '../server.ts'
import { KindTools } from '@earendil-works/pi-roam/v1/worker/harness'

it('a Participant creates a shared site that another project member finds by name', async (t) => {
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
  const brief = { name: 'Open studio', goal: 'A weekend for local makers' }
  const create = (who = creator) =>
    k.holding(who, project, thing, (ref, c) => ref.create!(brief, c))
  const find = (query = '') =>
    k.holding(reader, project, thing, (ref, c) => ref.find!({ query }, c))
  await assert.rejects(create(reader))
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
  for (const [id, value] of Object.entries({
    broken: '{',
    forged: JSON.stringify({
      ...site,
      id: 'forged',
      language: 'en',
      bindings: [],
      targets: [],
      domains: [],
      token: 'forbidden',
    }),
    mismatch: JSON.stringify({ ...site }),
  })) {
    mkdirSync(join(repo, 'sites', id), { recursive: true })
    writeFileSync(join(repo, 'sites', id, 'landing.json'), value)
  }
  git('add', 'sites/forged', 'sites/broken', 'sites/mismatch')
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
