import assert from 'node:assert/strict'
import { it, mock, type TestContext } from 'node:test'
import { fileURLToPath } from 'node:url'
import { syncBuiltinESMExports } from 'node:module'
import { globSync, readFileSync, mkdtempSync, rmSync, promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { execFileSync } from 'node:child_process'
import { BACKGROUND_CONTEXT as bg } from '@earendil-works/pi-roam/v1'
import { ids, kindServer, Place } from '@earendil-works/pi-roam/v1/testing'
import { Catalog } from '../contract.ts'
import server from '../server.ts'

async function setup(t: TestContext) {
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
  const { id } = await k.holding(alice, a, thing, (ref, c) =>
    ref.create!({ name: 'Studio', goal: 'Local artists' }, c),
  )
  delete process.env.PI_DOABLE_TEST_PORT
  const shared = git('show-ref')
  const read = (who = alice, where = a) =>
    k.holding(who, where, thing, (ref, c) => ref.connections!({ id }, c))
  const bind = (connection: string, enabled = true) =>
    k.holding(alice, a, thing, (ref, c) => ref.bindPreview!({ id, connection, enabled }, c))
  return { repo, k, git, shared, project, thing, a, b, alice, bob, id, read, bind }
}

it('preview bindings persist per editing draft without advancing shared refs', async (t) => {
  const { k, git, shared, project, thing, a, b, alice, bob, read, bind } = await setup(t)
  assert.deepEqual((await read()).bound, [])
  await assert.rejects(bind('production'))
  await assert.rejects(bind('hook-test'))
  await bind('mock-analytics')
  await k.reload()
  assert.deepEqual((await read()).bound, ['mock-analytics'])
  assert.deepEqual((await read(bob)).bound, [])
  assert.deepEqual((await read(alice, b)).bound, [])
  await bind('mock-analytics', false)
  assert.deepEqual((await read()).bound, [])
  assert.equal(git('show-ref'), shared)
  await k.role(project, project, { kind: 'person', person: alice.person }, 'viewer')
  await k.role(project, thing, { kind: 'person', person: alice.person }, 'participant')
  await assert.rejects(bind('mock-analytics'))
})

it('only current project admins can approve and revoke website-specific test hooks', async (t) => {
  const { k, project, thing, a, alice, bob, id, read, bind } = await setup(t)
  process.env.PI_DOABLE_TEST_PORT = '41234'
  const party = { kind: 'person', person: bob.person } as const
  const approve = (event: string, enabled = true) =>
    k.holding(bob, a, thing, (ref, c) => ref.configureHook!({ id, event, enabled }, c))
  await k.role(project, project, party, 'editor')
  await assert.rejects(approve('trial'))
  await k.role(project, thing, party, 'admin')
  await assert.rejects(approve('trial'))
  await k.role(project, project, party, 'admin')
  for (const event of ['', '1test', 'Trial', 'https://invalid.test', 'a'.repeat(33)]) {
    await assert.rejects(approve(event))
  }
  for (const event of ['a', 'a-' + '0'.repeat(30)]) {
    await approve(event)
  }
  await approve('trial')
  await k.reload()
  await bind('hook-trial')
  const listing = await read()
  assert(!JSON.stringify(listing).includes('41234'))
  assert(listing.available.includes('hook-trial'))
  const other = await k.holding(alice, a, thing, (ref, c) =>
    ref.create!({ name: 'Books', goal: 'Classes' }, c),
  )
  await assert.rejects(
    k.holding(alice, a, thing, (ref, c) =>
      ref.bindPreview!({ id: other.id, connection: 'hook-trial', enabled: true }, c),
    ),
  )
  await approve('trial', false)
  await assert.rejects(bind('hook-trial'))
  await k.role(project, project, party, 'participant')
  await assert.rejects(approve('trial'))
  await k.holding({ kind: 'worker', session: ids.session('team') }, project, thing, async (ref) => {
    assert.equal(ref.configureHook, undefined)
    assert.equal(ref.bindPreview, undefined)
  })
})

/** Disposable filesystem seam: deny atomic replacement anywhere under the documented
 * integration store, leaving audit appends and the draft filesystem operational.
 * Native test files run in isolated processes; scope the fault to one sequential action.
 */
async function rejectReplacement(repo: string, change: () => Promise<unknown>) {
  const root = resolve(repo + '.integrations') + sep
  const rename = fs.rename
  const fault = mock.method(fs, 'rename', async (from: string, to: string) => {
    if (typeof to === 'string' && resolve(to).startsWith(root)) {
      throw Object.assign(new Error('Synthetic storage denial'), { code: 'EACCES' })
    }
    return rename(from, to)
  })
  syncBuiltinESMExports()
  try {
    await assert.rejects(change())
  } finally {
    fault.mock.restore()
    syncBuiltinESMExports()
  }
}

it('an interrupted binding is not reported as authorized and can be retried', async (t) => {
  const { repo, bind, read, k } = await setup(t)
  await bind('mock-analytics')
  await rejectReplacement(repo, () => bind('mock-crm'))
  await k.reload()
  assert.deepEqual((await read()).bound, ['mock-analytics'])
  assert.deepEqual((await read()).inactive, ['mock-crm'])
  await bind('mock-crm')
  assert.deepEqual((await read()).bound, ['mock-analytics', 'mock-crm'])
})

it('the website audit distinguishes a failed policy replacement from a committed approval', async (t) => {
  const { repo, k, project, thing, a, alice, id, read } = await setup(t)
  process.env.PI_DOABLE_TEST_PORT = '41234'
  await k.role(project, project, { kind: 'person', person: alice.person }, 'admin')
  const approve = (event: string) =>
    k.holding(alice, a, thing, (ref, c) => ref.configureHook!({ id, event, enabled: true }, c))
  await approve('first')
  await rejectReplacement(repo, () => approve('second'))
  const { available } = await read()
  assert(available.includes('hook-first') && !available.includes('hook-second'))
  const root = repo + '.integrations'
  const records = globSync('**/audit.jsonl', { cwd: root })
    .map((log) => readFileSync(join(root, log), 'utf8'))
    .join('\n')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
  assert.deepEqual(
    records.map((r) => [r.event, r.status]),
    [
      ['first', 'requested'],
      ['first', 'committed'],
      ['second', 'requested'],
      ['second', 'failed'],
    ],
  )
})

it('a Participant downgraded while a binding is queued cannot change draft references', async (t) => {
  const { repo, project, thing, alice, k, bind, read } = await setup(t)
  await bind('mock-analytics')
  const party = { kind: 'person', person: alice.person } as const
  // Keep native admission stable so only the project role check can deny the change.
  await k.role(project, thing, party, 'participant')
  // Pause worktree setup under the draft lock, after the initial permission check.
  const lstat = fs.lstat
  let downgraded = false
  const pause = mock.method(fs, 'lstat', async (path: string) => {
    if (!downgraded && path.startsWith(repo + '.drafts' + sep)) {
      await k.role(project, project, party, 'viewer')
      downgraded = true
    }
    return lstat(path)
  })
  syncBuiltinESMExports()
  try {
    await assert.rejects(bind('mock-crm'), /Connection unavailable/)
  } finally {
    pause.mock.restore()
    syncBuiltinESMExports()
  }
  assert(downgraded)
  await k.role(project, project, party, 'participant')
  const listing = await read()
  assert.deepEqual(listing.bound, ['mock-analytics'])
  assert.deepEqual(listing.inactive, [])
})
