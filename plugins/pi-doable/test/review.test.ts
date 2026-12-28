import assert from 'node:assert/strict'
import { it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { BACKGROUND_CONTEXT as bg } from '@earendil-works/pi-roam/v1'
import { ids, kindServer, Place } from '@earendil-works/pi-roam/v1/testing'
import { Catalog } from '../contract.ts'
import { assertViewerCatalog } from './viewer.ts'
import server from '../server.ts'

it('a Viewer reviews a shared revision from another session; feedback survives restart', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'review-'))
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
  await k.role(project, project, { kind: 'person', person: alice.person }, 'participant')
  const thing = await k.thingIn(project)
  for (const role of ['author', 'committer']) {
    git('config', `${role}.name`, 'Local override')
    git('config', `${role}.email`, 'local@example.invalid')
  }
  const { id } = await k.holding(alice, a, thing, (ref, c) =>
    ref.create!({ name: 'Studio', goal: 'Local artists' }, c),
  )
  const viewer = { kind: 'person', person: bob.person } as const
  await k.role(project, project, viewer, 'viewer')
  await k.holding({ kind: 'worker', session: ids.session('team') }, project, thing, async (ref) => {
    assert.equal(ref.review, undefined)
    assert.equal(ref.comment, undefined)
    assert.equal(ref.resolveComment, undefined)
  })
  const revision = git('rev-parse', 'HEAD')
  const identity = `${alice.person} <member@pi-roam.invalid>`
  assert.equal(git('log', '-1', '--format=%an <%ae>%n%cn <%ce>'), `${identity}\n${identity}`)
  for (const role of ['author', 'committer']) git('config', '--remove-section', role)
  const feedback = { id, revision, text: 'Please include an opening time.' }
  const start = Date.now()
  await k.holding(bob, b, thing, async (ref, c) => {
    assert.deepEqual(await ref.review!({ id }, c), {
      revision,
      history: [{ revision, actor: alice.person, at: git('log', '-1', '--format=%cI') }],
      comments: [],
    })
    await assert.rejects(ref.comment!({ ...feedback, text: '   ' }, c))
    await ref.comment!(feedback, c)
  })
  await k.reload()
  const read = () => k.holding(alice, a, thing, (ref, c) => ref.review!({ id }, c))
  const { comments } = await read()
  assert.equal(comments.length, 1)
  const first = comments[0]
  assert.equal(first.author, bob.person)
  assert.equal(first.text, feedback.text)
  assert.equal(first.revision, revision)
  assert(Date.parse(first.at) >= start && Date.parse(first.at) <= Date.now())
  assert.equal(git('rev-parse', 'HEAD'), revision)
  const request = { id, revision, key: first.key }
  const other = await k.holding(alice, a, thing, (ref, c) =>
    ref.create!({ name: 'Concert', goal: 'Book seats' }, c),
  )
  await k.holding(bob, b, thing, async (ref, c) => {
    assertViewerCatalog(ref)
    assert.deepEqual((await ref.review!({ id: other.id }, c)).comments, [])
    await assert.rejects(ref.comment!(feedback, c)) // shared ref advanced
    await assert.rejects(ref.comment!({ ...feedback, revision: 'HEAD' }, c))
    await assert.rejects(ref.review!({ id: '../private' }, c))
  })
  // A grant on the Catalog alone must not elevate a project Viewer.
  await k.role(project, thing, viewer, 'editor')
  await k.holding(bob, b, thing, async (ref, c) => {
    await assert.rejects(ref.resolveComment!(request, c))
    await assert.rejects(ref.draft!({ id }, c))
    await assert.rejects(ref.create!({ name: 'Unauthorized', goal: 'Rejected' }, c))
  })
  await k.role(project, thing, viewer, undefined)
  await k.holding(alice, a, thing, async (ref, c) => {
    await assert.rejects(ref.resolveComment!({ ...request, id: other.id }, c))
    await ref.resolveComment!(request, c)
  })
  const note = (await read()).comments[0]
  assert.equal(note.resolved?.by, alice.person)
  assert.equal(note.revision, revision)
  // Replay a legacy website creation without a Pi identity in the disposable repository.
  const legacy = git(
    '-c',
    'user.name=Landing sites',
    '-c',
    'user.email=sites@example.invalid',
    'commit-tree',
    git('rev-parse', 'HEAD^{tree}'),
    '-p',
    revision,
    '-m',
    'Create concert',
  )
  git('update-ref', 'HEAD', legacy)
  await k.holding(bob, b, thing, async (ref, c) => {
    assert.deepEqual((await ref.review!({ id: other.id }, c)).history, [
      { revision: legacy, at: git('log', '-1', '--format=%cI') },
    ])
  })
  await k.role(project, project, viewer, 'none')
  await assert.rejects(k.holding(bob, b, thing, (ref, c) => ref.review!({ id }, c)))
})
