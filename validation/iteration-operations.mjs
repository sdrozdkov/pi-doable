import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { interruptRefresh } from './generation-failures.mjs'
import { Catalog } from '../plugins/pi-doable/contract.ts'

// Real Pi and Git. Substitute only the external Compose process and HTTP relay;
// rendering, authorization on the Preview origin and hot reload need iterate.
export async function operations({ server, ctx, workspace, thing, principal, dir, listen, sessionOf }) {
  const relay = createServer((_, res) => res.end('<h1>Ready</h1>'))
  const port = await listen(relay)
  writeFileSync(join(dir, 'docker'), `#!/bin/sh
case "$6" in port) echo 127.0.0.1:${port} ;; esac
`, { mode: 0o700 })
  process.env.PATH = dir + ':' + process.env.PATH
  const call = (where, method, input, who = principal) => server.host.root(async c => {
    const ref = await c.get(Catalog.contract, { workspace: where, thing })
    return input === undefined ? ref[method](c) : ref[method](input, c)
  }, ctx, { principal: who })
  try {
    const session = await call(workspace, 'startSession', {})
    const chat = (method, input) => call(session, method, input, { kind: 'worker', session: sessionOf(session) })
    const input = { heading: 'River', description: 'A gathering of watershed researchers',
      cta: 'Agenda', assumptions: 'Placeholder', pages: [{ slug: 'agenda', title: 'Agenda', sections: [
        { id: 'talks', kind: 'schedule', heading: 'Talks', items: [{ id: 'one', title: 'Morning', text: 'Talk' }] },
      ] }] }
    await chat('generateSession', input)
    const { id, checkpoint } = await chat('sessionInfo')
    const revise = change => chat('reviseSession', { id, base: checkpoint, request: 'rename', summary: 'Rename',
      input: { ...input, heading: 'River Week' }, ...change })
    const starter = process.env.PI_DOABLE_STARTER
    process.env.PI_DOABLE_STARTER = join(dir, 'unavailable')
    try {
      await assert.rejects(revise(), /unavailable.*retry/i)
    } finally { process.env.PI_DOABLE_STARTER = starter }
    assert.equal((await chat('resumeSession', { id, base: checkpoint })).failed, undefined)
    const renamed = await revise()
    assert.notEqual(renamed.checkpoint, checkpoint)
    console.log('PASS host staging failure retries without a source failure')
    const person = (method, args) => call(session, method, { id, ...args })
    const binding = { connection: 'mock-analytics', enabled: true }
    const selected = { sessionDraft: true }
    const bound = await person('bindPreview', binding)
    await call(workspace, 'create', { name: 'Sibling', goal: 'Another Website' })
    await person('shareFirst', { checkpoint: renamed.checkpoint })
    assert.deepEqual(await person('connections', selected), bound)
    const broken = { ...input, pages: [] }
    const fail = base => revise({ base, request: 'bad', input: broken })
    const before = (await chat('sessionInfo')).sharedBase
    await assert.rejects(fail(before), /repairs remaining/i)
    assert.equal((await chat('resumeSession', { id, base: before })).failed.request, 'bad')
    await call(workspace, 'create', { name: 'Neighbor', goal: 'Independent change' })
    const { sharedBase } = await chat('sessionInfo')
    assert.notEqual(sharedBase, before)
    assert.equal((await chat('resumeSession', { id, base: sharedBase })).failed, undefined)
    await assert.rejects(fail(sharedBase), /repairs remaining/i)
    console.log('PASS failed input and budget isolated by exact Shared revision')
    const next = await revise({ base: sharedBase, request: 'shared', input })
    assert.deepEqual(await person('connections', selected), bound)
    assert.deepEqual((await person('connections')).bound, [])
    await person('bindPreview', binding)
    await person('bindPreview', { ...selected, ...binding, enabled: false })
    assert.deepEqual((await person('connections', selected)).bound, [])
    assert.deepEqual(await person('connections'), bound)
    console.log('PASS Session binding removable after sharing; Personal binding unchanged')
    const git = (...args) => execFileSync('git', args, { cwd: process.env.PI_DOABLE_REPO, timeout: 5000, encoding: 'utf8' }).trim()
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
    await revise()
    assert.match(git('worktree', 'list', '--porcelain'), new RegExp('HEAD ' + saved))
    console.log('PASS replay materializes saved head once and never rolls back')
    const sibling = await call(workspace, 'startSession', { id })
    const scope = { id, sessionDraft: true }
    assert.deepEqual((await call(sibling, 'connections', scope)).bound, [])
    assert.deepEqual(await call(sibling, 'bindPreview', { ...binding, ...scope }), bound)
    assert.deepEqual((await call(session, 'connections', scope)).bound, [])
    console.log('PASS new shared-base session can bind independently before editing')
    const bad = base => revise({ base, request: 'same-repair', input: broken })
    await assert.rejects(bad(saved), /repairs remaining/i)
    await assert.rejects(bad(saved), /repair limit/i)
    const unrelated = await revise({ base: saved, request: 'other' })
    await assert.rejects(bad(saved), /draft changed/i)
    const current = await chat('resumeSession', { id, base: unrelated.checkpoint })
    assert.equal(current.failed, undefined)
    await assert.rejects(bad(unrelated.checkpoint), /repair limit/i)
    console.log('PASS unrelated success clears stale input but not another request’s repair limit')
  } finally { relay.close() }
}
