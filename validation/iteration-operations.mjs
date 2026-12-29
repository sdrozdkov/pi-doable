import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { interruptCheckpoint, interruptRefresh } from './generation-failures.mjs'
import { seedWebsite } from '../plugins/pi-doable/test/seed.ts'
import { Catalog } from '../plugins/pi-doable/contract.ts'

// Real Pi and Git. Substitute only the external Compose process and HTTP relay;
// rendering, authorization on the Preview origin and hot reload need iterate.
export async function operations({ server, ctx, workspace, thing, principal, dir, listen, sessionOf }) {
  const offline = join(dir, 'renderer-exited')
  const relay = createServer((_, res) => {
    if (existsSync(offline)) res.writeHead(502).end()
    else res.end('<h1>Ready</h1>')
  })
  const port = await listen(relay)
  writeFileSync(join(dir, 'docker'), `#!/bin/sh
case "$6" in up) rm -f "${offline}" ;; port) echo 127.0.0.1:${port} ;; esac
`, { mode: 0o700 })
  process.env.PATH = dir + ':' + process.env.PATH
  const call = (where, method, input, who = principal) => server.host.root(async c => {
    const ref = await c.get(Catalog.contract, { workspace: where, thing })
    return input === undefined ? ref[method](c) : ref[method](input, c)
  }, ctx, { principal: who })
  try {
    const session = await call(workspace, 'startSession', {})
    const chat = (method, input) => call(session, method, input, { kind: 'worker', session: sessionOf(session) })
    const cove = JSON.parse(readFileSync(new URL('./fixtures/cove.json', import.meta.url), 'utf8'))
    const newer = 'cove@1.1.0'
    for (const pin of [cove.pin, newer]) {
      await call(workspace, 'publishDesign', { reviewedRights: true, source: JSON.stringify({ ...cove, pin }) })
    }
    const input = { designSystem: cove.pin, heading: 'River', description: 'A gathering of watershed researchers',
      cta: 'Agenda', assumptions: 'Placeholder', pages: [{ slug: 'agenda', title: 'Agenda', sections: [
        { id: 'talks', kind: 'schedule', heading: 'Talks', items: [{ id: 'one', title: 'Morning', text: 'Talk' }] },
      ] }] }
    await chat('generateSession', input)
    const { id, checkpoint } = await chat('sessionInfo')
    const snapshot = await chat('editSession', { checkpoint })
    assert.match(snapshot.problem, /retry.*preview/i)
    assert.equal(snapshot.retryEdit, true)
    const revise = change => chat('reviseSession', { id, base: checkpoint, request: 'rename', summary: 'Rename',
      input: { ...input, heading: 'River Week' }, ...change })
    const starter = process.env.PI_DOABLE_STARTER
    process.env.PI_DOABLE_STARTER = join(dir, 'unavailable')
    try {
      await assert.rejects(revise(), /unavailable.*retry/i)
    } finally { process.env.PI_DOABLE_STARTER = starter }
    assert.equal((await chat('resumeSession', { id, base: checkpoint })).failed, undefined)
    const person = (method, args) => call(session, method, { id, ...args })
    const binding = { connection: 'mock-analytics', enabled: true }
    const selected = { sessionDraft: true }
    const bound = await person('bindPreview', binding)
    const failed = await interruptRefresh(revise)
    assert.deepEqual(await interruptRefresh(revise), failed)
    const renamed = await chat('sessionInfo')
    assert.notEqual(renamed.checkpoint, checkpoint)
    console.log('PASS host staging failure retries without a source failure')
    await seedWebsite(process.env.PI_DOABLE_REPO, principal.person, { name: 'Sibling', goal: 'Another Website' })
    const git = (...args) => execFileSync('git', args, { cwd: process.env.PI_DOABLE_REPO, timeout: 5000, encoding: 'utf8' }).trim()
    const share = () => person('shareFirst', { checkpoint: renamed.checkpoint })
    const previous = git('rev-parse', 'HEAD')
    await interruptCheckpoint(share)
    const shared = git('rev-parse', 'HEAD')
    assert.notEqual(shared, previous)
    await assert.rejects(revise({ base: renamed.checkpoint, request: 'pending' }), /shar/i)
    await assert.rejects(chat('restoreSession', { id, base: renamed.checkpoint, request: 'undo', restore: checkpoint }), /shar/i)
    await share()
    assert.equal(git('rev-parse', 'HEAD'), shared)
    await assert.rejects(chat('editSession', { checkpoint: renamed.checkpoint }))
    assert.match((await chat('editSession', {})).problem, /unsupported.*retry.*shared preview/i)
    assert.equal((await chat('sessionInfo')).checkpoint, undefined)
    assert.equal(git('rev-parse', 'HEAD'), shared)
    console.log('PASS explicit Edit reaches renderer from shared source, stale completion denied')
    const changePin = (from, to) => call(workspace, 'adoptDesign', { id, from, to })
    await changePin(cove.pin, newer)
    const adopted = git('rev-parse', 'HEAD')
    await assert.rejects(chat('editSession', {}))
    const savedHead = new RegExp('HEAD ' + renamed.checkpoint)
    assert.doesNotMatch(git('worktree', 'list', '--porcelain'), savedHead)
    const replay = await revise()
    assert.equal(replay.checkpoint, renamed.checkpoint)
    assert.equal(replay.superseded, true, 'shared receipt must not advertise a current Session checkpoint')
    assert.match(git('worktree', 'list', '--porcelain'), savedHead)
    await assert.rejects(revise({ base: adopted, request: 'unmatched' }), /unavailable/i)
    assert.equal(git('rev-parse', 'HEAD'), adopted)
    await changePin(newer, cove.pin)
    assert.deepEqual(await person('connections', selected), bound)
    console.log('PASS interrupted share blocks edit and restore until retry; replay refreshes saved head across pin change without enabling new edits')
    const broken = { ...input, pages: [] }
    const fail = base => revise({ base, request: 'bad', input: broken })
    const before = (await chat('sessionInfo')).sharedBase
    await assert.rejects(fail(before), /repairs remaining/i)
    assert.equal((await chat('resumeSession', { id, base: before })).failed.request, 'bad')
    await seedWebsite(process.env.PI_DOABLE_REPO, principal.person, { name: 'Neighbor', goal: 'Independent change' })
    const { sharedBase } = await chat('sessionInfo')
    assert.notEqual(sharedBase, before)
    assert.equal((await chat('resumeSession', { id, base: sharedBase })).failed, undefined)
    await assert.rejects(fail(sharedBase), /repairs remaining/i)
    console.log('PASS failed input and budget isolated by exact Shared revision')
    await call(workspace, 'renameWebsite', { id, version: '', name: 'Water Forum' })
    const next = await revise({ base: sharedBase, request: 'shared', input })
    assert.equal((await call(session, 'sessionInfo')).name, 'Water Forum')
    assert.deepEqual(await person('connections', selected), bound)
    assert.deepEqual((await person('connections')).bound, [])
    await person('bindPreview', binding)
    await person('bindPreview', { ...selected, ...binding, enabled: false })
    assert.deepEqual((await person('connections', selected)).bound, [])
    assert.deepEqual(await person('connections'), bound)
    console.log('PASS Session binding removable after sharing; Personal binding unchanged')
    const head = git('rev-parse', 'HEAD')
    const restored = await chat('restoreSession', { id, base: next.checkpoint, request: 'restore', restore: checkpoint })
    assert.equal(git('rev-parse', 'HEAD'), head)
    assert.equal(git('rev-parse', `${restored.checkpoint}:sites/${id}`), git('rev-parse', `${checkpoint}:sites/${id}`))
    assert.equal(git('diff', '--name-only', next.checkpoint, restored.checkpoint, '--', '.', `:(exclude)sites/${id}`), '')
    console.log('PASS restore retains intervening Website and workspace changes')
    const refresh = () => revise({ base: restored.checkpoint, request: 'refresh' })
    await interruptRefresh(refresh)
    const saved = (await chat('sessionInfo')).checkpoint
    assert.notEqual(saved, restored.checkpoint)
    assert.equal((await refresh()).checkpoint, saved)
    assert.match(git('worktree', 'list', '--porcelain'), new RegExp('HEAD ' + saved))
    assert.equal((await revise()).superseded, true)
    assert.match(git('worktree', 'list', '--porcelain'), new RegExp('HEAD ' + saved))
    console.log('PASS replay materializes saved head once and never rolls back')
    const sibling = await call(workspace, 'startSession', { id })
    const scope = { id, sessionDraft: true }
    assert.deepEqual((await call(sibling, 'connections', scope)).bound, [])
    assert.deepEqual(await call(sibling, 'bindPreview', { ...binding, ...scope }), bound)
    assert.deepEqual((await call(session, 'connections', scope)).bound, [])
    const personal = await call(sibling, 'bindPreview', { id, connection: 'mock-crm', enabled: true })
    await changePin(cove.pin, newer)
    assert.equal((await call(sibling, 'draft', { id })).sessionBindings, true)
    assert.deepEqual(await call(sibling, 'connections', scope), bound)
    assert.deepEqual((await call(sibling, 'bindPreview', { ...binding, ...scope, enabled: false })).bound, [])
    assert.deepEqual((await call(sibling, 'connections', scope)).bound, [])
    assert.deepEqual(await call(sibling, 'connections', { id }), personal)
    console.log('PASS second session can list and remove pre-edit binding after pin change; Personal unchanged')
    const bad = base => revise({ base, request: 'same-repair', input: broken })
    await assert.rejects(bad(saved), /repairs remaining/i)
    await assert.rejects(bad(saved), /repair limit/i)
    const unrelated = await revise({ base: saved, request: 'other' })
    await assert.rejects(bad(saved), /draft changed/i)
    const current = await chat('resumeSession', { id, base: unrelated.checkpoint })
    assert.equal(current.failed, undefined)
    await assert.rejects(bad(unrelated.checkpoint), /repair limit/i)
    console.log('PASS unrelated success clears stale input but not another request’s repair limit')
    await changePin(newer, cove.pin)
    const { sessionApply, applyOperations } = await import('./apply.mjs')
    await sessionApply(call, workspace, id, sessionOf)
    // Seed the two-parent source result of direct Personal Publish without
    // invoking a deployment or injecting a model into Pi state.
    await applyOperations(call, workspace, id, sessionOf, (copy, structural) => {
      const base = git('rev-parse', 'HEAD')
      const root = join(dir, 'published')
      git('worktree', 'add', '--detach', '-q', root, base)
      const path = `sites/${id}/src/hero.en.json`
      writeFileSync(join(root, path), JSON.stringify(copy, null, 2) + '\n')
      if (structural) writeFileSync(join(root, `sites/${id}/src/styles.css`), 'body { color: navy }')
      git('-C', root, 'add', `sites/${id}`)
      const tree = git('-C', root, 'write-tree')
      git('worktree', 'remove', '--force', root)
      const commit = (...args) => git('-c', 'user.name=Editor', '-c', 'user.email=editor@example.invalid',
        'commit-tree', tree, '-p', base, ...args)
      const snapshot = commit('-m', `Snapshot ${id}`)
      const revision = commit('-p', snapshot, '-m', `Publish ${id} from fixture`)
      git('update-ref', 'HEAD', revision, base)
      return revision
    })
    const reopen = () => person('previewDraft', selected)
    await reopen()
    writeFileSync(offline, '')
    await reopen()
    assert.equal(existsSync(offline), false, 'reopening returned the dead Session renderer')
    console.log('PASS explicit reopen replaces unavailable Session renderer before idle')
  } finally { relay.close() }
}
