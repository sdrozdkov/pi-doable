import { seedWebsite } from './seed.ts'
import assert from 'node:assert/strict'
import { it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { BACKGROUND_CONTEXT as bg } from '@earendil-works/pi-roam/v1'
import { ids, kindServer, Place } from '@earendil-works/pi-roam/v1/testing'
import { Catalog } from '../contract.ts'
import server from '../server.ts'

it('draft edits belong to this participant in this session, survive restart and never move shared refs', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'drafts-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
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
  const { id } = await seedWebsite(repo, alice.person, { name: 'Studio', goal: 'Local artists' })
  const shared = git('show-ref')
  const read = (who = alice, where = a, site = id) =>
    k.holding(who, where, thing, (ref, c) => ref.draft!({ id: site }, c))
  const first = await read()
  const save = () =>
    k.holding(alice, a, thing, (ref, c) =>
      ref.saveDraft!(
        { id, version: first.version, copy: { ...first.copy, heading: 'Morning market' } },
        c,
      ),
    )
  // Hold Git after admission, while this authenticated operation is still pending.
  const path = process.env.PATH
  const blocked = join(root, 'blocked')
  const release = join(root, 'release')
  writeFileSync(join(root, 'git'), `#!/bin/sh
  touch "${blocked}"
  while [ ! -f "${release}" ]; do sleep 0.02; done
  exec /usr/bin/git "$@"
  `, { mode: 0o700 })
  process.env.PATH = `${root}:${path}`
  const pending = assert.rejects(save())
  try {
    for (let n = 0; n < 200 && !existsSync(blocked); n++) await delay(10)
    assert.ok(existsSync(blocked))
    await k.role(project, project, { kind: 'person', person: alice.person }, 'viewer')
  } finally {
    process.env.PATH = path
    writeFileSync(release, '')
  }
  await pending
  await k.role(project, project, { kind: 'person', person: alice.person }, 'participant')
  assert.equal((await read()).copy.heading, 'Studio')
  assert.equal((await save()).copy.heading, 'Morning market')
  await k.reload()
  assert.equal((await read()).copy.heading, 'Morning market')
  assert.equal((await read(alice, b)).copy.heading, 'Studio')
  assert.equal((await read(bob)).copy.heading, 'Studio')
  await assert.rejects(save())
  await assert.rejects(read(alice, a, '../studio'))
  await assert.rejects(read(alice, project))
  await k.holding(bob, b, thing, async (ref, c) => {
    const proposal = { id, copy: { ...first.copy, heading: 'Night market' } }
    await ref.suggestEdit!(proposal, c)
    assert.deepEqual(await ref.suggestions!({ id }, c), [proposal.copy])
    assert.equal((await ref.draft!({ id }, c)).copy.heading, 'Studio')
  })
  assert.deepEqual(await k.holding(alice, a, thing, (ref, c) => ref.suggestions!({ id }, c)), [])
  await k.role(project, project, { kind: 'person', person: alice.person }, 'viewer')
  await assert.rejects(read())
  assert.equal(git('show-ref'), shared)
  assert.equal(git('worktree', 'list', '--porcelain').match(/^detached$/gm)?.length, 4)
})
