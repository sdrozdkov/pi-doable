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
import { createServer } from 'node:http'
import { release } from '../publish.ts'
import { links } from '../staging.ts'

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
    PI_DOABLE_DRAFT_ORIGIN: 'https://drafts.test',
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
  const scope = { repo, workspace: a, person: alice.person, id, target: 'staging' as const }
  return { confirm, save, check, revoke, git, shared, repo, src, competing, advance, scope }
}

// Stand in only for Docker CLI and the loopback relay, never a real deployment.
async function stagingFixture(t: TestContext, page = '<html></html>') {
  const dir = mkdtempSync(join(tmpdir(), 'relay-'))
  const path = process.env.PATH
  const relay = createServer((req, res) => {
    if (req.url === '/?missing=yes') return res.writeHead(404).end()
    res.end(page)
  })
  t.after(() => {
    process.env.PATH = path
    relay.close()
    rmSync(dir, { recursive: true, force: true })
  })
  await new Promise<void>((resolve) => relay.listen(0, '127.0.0.1', resolve))
  const address = relay.address()
  assert.ok(address && typeof address !== 'string')
  writeFileSync(
    join(dir, 'docker'),
    `#!/bin/sh
case "$*" in
  build*) echo sha256:${'a'.repeat(64)};;
  *'port relay 5174') echo 127.0.0.1:${address.port};;
esac
`,
    { mode: 0o700 },
  )
  process.env.PATH = dir + ':' + path
}

it('a save completed during confirmation authorization invalidates the candidate', async (t) => {
  const { scope, git, shared, check, save } = await fixture(t)
  await stagingFixture(t)
  const ready = await check()
  assert.equal(ready.state, 'ready', ready.message)
  let saved = false
  const authorize = async () => {
    if (!saved) await save('New heading')
    saved = true
    return scope.repo
  }
  const result = await release({ ...scope, authorize }, ready.candidate)
  assert.ok(saved)
  assert.equal(git('rev-parse', 'HEAD'), shared, 'stale confirmation advanced HEAD')
  assert.match(result.message, /changed/)
})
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

it('a project Viewer cannot publish a valid candidate even with a thing promotion', async (t) => {
  const { git, shared, check, confirm, revoke } = await fixture(t)
  await stagingFixture(t)
  const ready = await check()
  assert.equal(ready.state, 'ready', ready.message)
  await revoke()
  await assert.rejects(confirm(ready.candidate), { code: 'forbidden' })
  assert.equal(git('rev-parse', 'HEAD'), shared)
})

for (const href of ['/#missing', '/?missing=yes']) {
  it(`staging rejects broken internal destination ${href}`, async (t) => {
    const { repo } = await fixture(t)
    await stagingFixture(t, `<html><a href="${href}">Broken</a></html>`)
    await assert.rejects(
      links(repo, 'sha256:' + 'a'.repeat(64), 'b'.repeat(40), 'studio'),
      /fragment|Unhealthy/,
    )
  })
}

it('publishes an unchanged draft with valid escaped fragments', async (t) => {
  const { git, check, confirm } = await fixture(t)
  await stagingFixture(t, '<html><a href="#a%26b">Read</a><p id="a&amp;b">OK</p></html>')
  const ready = await check()
  assert.equal(ready.state, 'ready', ready.message)
  const result = await confirm(ready.candidate)
  assert.equal(result.state, 'live', result.message)
  assert.equal(git('rev-parse', 'HEAD'), ready.candidate)
})

for (const path of ['/#missing', '/?missing=yes']) {
  it(`blocks confirmation for absolute staging link ${path}`, async (t) => {
    const { check, confirm, git, shared } = await fixture(t)
    await stagingFixture(t, `<html><a href="https://s-studio.drafts.test${path}">Broken</a></html>`)
    const result = await check()
    assert.equal(result.state, 'blocked')
    assert.match(result.message, /internal links/)
    assert.match((await confirm(result.candidate)).message, /expired/i)
    assert.equal(git('rev-parse', 'HEAD'), shared)
  })
}

it('excludes external links from staging checks', async (t) => {
  const { check } = await fixture(t)
  await stagingFixture(
    t,
    '<html><a href="https://s-other.drafts.test/?missing=yes#missing">Other site</a></html>',
  )
  const result = await check()
  assert.equal(result.state, 'ready', result.message)
})
