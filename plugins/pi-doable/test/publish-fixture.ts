import { dispose } from './dispose.ts'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { mkdtempSync, rmSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { BACKGROUND_CONTEXT as bg } from '@earendil-works/pi-roam/v1'
import { ids, kindServer, Place } from '@earendil-works/pi-roam/v1/testing'
import { Catalog } from '../contract.ts'
import { localProvider } from '../staging.ts'
import { serverWith } from '../server.ts'
import type { Resolve } from '../deployment.ts'
import { createServer } from 'node:http'

import type { TestContext } from 'node:test'
export async function fixture(t: TestContext, resolveProvider?: Resolve) {
  const server = serverWith(resolveProvider)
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
  const bind = (connection: string, enabled = true) =>
    k.holding(alice, a, thing, (ref, c) => ref.bindPreview!({ id, connection, enabled }, c))
  return {
    k,
    alice,
    bob,
    a,
    b,
    project,
    thing,
    bind,
    confirm,
    save,
    check,
    revoke,
    git,
    shared,
    repo,
    src,
    competing,
    advance,
    scope: { ...scope, provider: (resolveProvider ?? localProvider)(scope) },
  }
}

// Stand in only for Docker CLI and the loopback relay, never a real deployment.
export async function stagingFixture(t: TestContext, page = '<html></html>') {
  const dir = mkdtempSync(join(tmpdir(), 'relay-'))
  const path = process.env.PATH
  let healthy = true
  const relay = createServer((req, res) => {
    if (!healthy) return res.writeHead(503).end()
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
  'image inspect'*) test ! -f '${dir}/missing' || exit 1; echo sha256:${'a'.repeat(64)};;
  build*) echo sha256:${'a'.repeat(64)};;
  *'port relay 5174') echo 127.0.0.1:${address.port};;
esac
`,
    { mode: 0o700 },
  )
  process.env.PATH = dir + ':' + path
  return Object.assign(relay, {
    setHealthy: (value: boolean) => {
      healthy = value
    },
    removeImage: () => writeFileSync(join(dir, 'missing'), ''),
  })
}
