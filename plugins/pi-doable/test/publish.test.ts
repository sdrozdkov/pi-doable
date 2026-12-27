import { dispose } from './dispose.ts'
import assert from 'node:assert/strict'
import { it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { mkdtempSync, rmSync, readdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { BACKGROUND_CONTEXT as bg } from '@earendil-works/pi-roam/v1'
import { ids, kindServer, Place } from '@earendil-works/pi-roam/v1/testing'
import { Catalog } from '../contract.ts'
import server from '../server.ts'

import type { TestContext } from 'node:test'
async function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'drafts-'))
  t.after(() => {
    if (process.env.PUBLISH_SMOKE === '1') dispose(repo)
    rmSync(root, { recursive: true, force: true })
  })
  const repo = join(root, 'sites.git')
  execFileSync('git', ['init', '--bare', '-q', repo])
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: repo, input: '', encoding: 'utf8' }).trim()
  git(
    'update-ref',
    'HEAD',
    git(
      '-c',
      'user.name=Demo',
      '-c',
      'user.email=test@example.org',
      'commit-tree',
      git('mktree'),
      '-m',
      'base',
    ),
  )
  const k = await kindServer(
    { name: 'doable.sites', root: fileURLToPath(new URL('../', import.meta.url)), server },
    Catalog,
    bg,
  )
  t.after(() => k.close())
  const project = await k.workspace(ids.session('team'))
  const session = (name: string) =>
    k.things.makeWorkspace(
      {
        workspace: project,
        name,
        kind: Place.name,
        input: {},
        by: { kind: 'plugin', plugin: ids.plugin('test.maker') },
      },
      bg,
    )
  const a = await session('A'),
    b = await session('B')
  Object.assign(process.env, {
    PI_DOABLE_PROJECT: project,
    PI_DOABLE_REPO: repo,
    PI_DOABLE_STARTER: resolve('../../starter'),
  })
  const alice = await k.person('Alice'),
    bob = await k.person('Bob')
  for (const p of [alice, bob])
    await k.role(project, project, { kind: 'person', person: p.person }, 'participant')
  const thing = await k.thingIn(project)
  const { id } = await k.holding(alice, a, thing, (ref, c) =>
    ref.create!({ name: 'Studio', goal: 'Local artists' }, c),
  )
  const shared = git('rev-parse', 'HEAD')
  const draft = await k.holding(alice, a, thing, (ref, c) => ref.draft!({ id }, c))
  const check = (target = 'staging') =>
    k.holding(alice, a, thing, (ref, c) => ref.checkRelease!({ id, target }, c))

  const request = { id, target: 'staging', candidate: shared }
  const confirm = (candidate = shared) =>
    k.holding(alice, a, thing, (ref, c) => ref.publish!({ ...request, candidate }, c))
  const save = (heading: string) =>
    k.holding(alice, a, thing, (ref, c) =>
      ref.saveDraft!({ id, version: draft.version, copy: { ...draft.copy, heading } }, c),
    )
  const revoke = async () => {
    const caller = { kind: 'person', person: alice.person } as const
    await k.role(project, project, caller, 'viewer')
    // Even a thing-level promotion cannot substitute for a project role.
    await k.role(project, thing, caller, 'participant')
  }
  const src = join(repo + '.drafts', readdirSync(repo + '.drafts')[0], 'sites/studio/src')
  const competing = async () => {
    const other = await k.holding(bob, b, thing, (ref, c) => ref.draft!({ id }, c))
    await k.holding(bob, b, thing, (ref, c) =>
      ref.saveDraft!({ id, copy: { ...other.copy, heading: 'Other' }, version: other.version }, c),
    )
    return () =>
      k.holding(bob, b, thing, (ref, c) => ref.checkRelease!({ id, target: 'staging' }, c))
  }
  const advance = () =>
    k.holding(bob, b, thing, (ref, c) => ref.create!({ name: 'Morning', goal: 'Another site' }, c))
  return { confirm, save, check, revoke, git, shared, repo, src, competing, advance }
}
it('staging validates saved drafts and denies forged targets and revoked access', async (t) => {
  const { confirm, save, check, revoke, git, shared } = await fixture(t)
  await assert.rejects(check('production'))
  assert.match((await confirm()).message, /expired/i)
  const inventory = () => git('cat-file', '--batch-all-objects', '--batch-check=%(objectname)')
  await save('api_key=' + 'z'.repeat(24))
  const before = inventory()
  assert.match((await check()).message, /secret/i)
  assert.ok(inventory() === before, 'rejected snapshot added Git objects')
  await revoke()
  await assert.rejects(check())
  await assert.rejects(confirm(), { code: 'forbidden' })
  assert.equal(git('rev-parse', 'HEAD'), shared)
})
it(
  'check and publish exactly the confirmed commit and image',
  { skip: process.env.PUBLISH_SMOKE !== '1' },
  async (t) => {
    const { confirm, save, check, git, shared, competing, advance } = await fixture(t)
    const other = await competing()
    const initial = await check()
    assert.equal(initial.state, 'ready', initial.message)
    await advance()
    assert.match((await confirm(initial.candidate)).message, /changed/)
    const next = await check()
    assert.equal(next.state, 'ready', next.message)
    await save('Ink studio')
    assert.match((await confirm(next.candidate)).message, /changed/)
    const ready = await check()
    assert.equal(ready.state, 'ready', ready.message)
    assert.match(ready.artifact, /^sha256:[a-f0-9]{64}$/)
    assert.notEqual(git('rev-parse', 'HEAD'), shared)
    const live = await confirm(ready.candidate)
    assert.equal(live.state, 'live', live.message)
    assert.equal(live.artifact, ready.artifact)
    const docker = (...args: string[]) => execFileSync('docker', args, { encoding: 'utf8' }).trim()
    const container = docker('ps', '-q', '--filter', 'ancestor=' + live.artifact)
    const [running] = JSON.parse(docker('inspect', container))
    assert.equal(running.Image, live.artifact)
    assert.equal(running.Config.Labels['org.opencontainers.image.revision'], ready.candidate)
    assert.equal(running.Config.User, '1000:1000')
    assert.equal(running.HostConfig.ReadonlyRootfs, true)
    assert.deepEqual(running.Mounts, [])
    assert.equal(git('rev-parse', 'HEAD'), ready.candidate)
    assert.match(git('show', 'HEAD:sites/studio/src/hero.en.json'), /Ink studio/)
    assert.equal(git('show', 'HEAD:sites/morning/landing.json').includes('Morning'), true)
    assert.match((await other()).message, /conflict/)
  },
)
it(
  'broken builds, types and links never advance shared',
  { skip: process.env.PUBLISH_SMOKE !== '1' },
  async (t) => {
    const { check, src, git, shared } = await fixture(t)
    const page = join(src, 'routes/index.tsx'),
      source = readFileSync(page, 'utf8')
    for (const [change, failure] of [
      ['const syntax = ;', /Build failed/],
      ['const wrong:number="oops"', /Type check failed/],
      ['<a href="/gone">Broken</a>', /internal links/],
    ] as const) {
      writeFileSync(
        page,
        change.startsWith('<')
          ? source.replace('</main>', change + '</main>')
          : source + '\n' + change,
      )
      const result = await check()
      assert.match(result.message, failure)
      assert.equal(result.state, 'blocked')
      assert.equal(git('rev-parse', 'HEAD'), shared)
    }
  },
)
