import assert from 'node:assert/strict'
import { it } from 'node:test'
import { WidgetKind, type WidgetId } from '@earendil-works/pi-roam/v1/html-widgets'
import { Catalog } from '../contract.ts'
import { sceneFixture, smallDraft } from './edit-scene-fixture.ts'

for (const replaced of [false, true]) it(replaced
  ? 'refuses to backfill a failed projection after an independent Widget replacement'
  : 'retries a failed projection at the acknowledged Widget version, even at the history limit', async t => {
  let fail = true
  const { workspace, catalog, person, call, edit, info } = await sceneFixture(t, { limit: '1', io: {
    persist: async write => {
      if (fail) { fail = false; throw Error('Synthetic scene storage failure') }
      return write()
    },
  } })
  const failed = await edit()
  assert.equal(failed.retryEdit, true)
  assert.ok(failed.problem && failed.widget && failed.pane)
  const initial = await info()
  assert.equal(initial.edit?.widget, failed.widget)
  assert.equal(initial.edit?.pane, failed.pane)
  assert.equal(initial.edit?.retryEdit, true)
  assert.equal(initial.edit?.version, undefined)
  assert.ok(initial.checkpoint)
  const identity = { pane: failed.pane, widget: failed.widget, version: 1, checkpoint: initial.checkpoint }
  const read = () => call(person, async ctx => (await ctx.get(Catalog.contract, { workspace, thing: catalog })).editScene!(identity, ctx))
  const newest = () => call(person, async ctx => (await ctx.get(WidgetKind.contract,
    { workspace, thing: identity.widget as WidgetId })).newest!.value.version)
  assert.equal(await newest(), 1)
  await assert.rejects(read(), { code: 'forbidden' })
  if (replaced) {
    await call(person, async ctx => (await ctx.get(WidgetKind.contract,
      { workspace, thing: identity.widget as WidgetId })).writeVersion!({ html: '<p>Independent snapshot</p>' }, ctx))
    assert.equal((await info()).edit?.retryEdit, false)
    const stopped = await edit()
    assert.equal(stopped.retryEdit, false)
    assert.match(stopped.problem ?? '', /replaced independently/)
    assert.equal(await newest(), 2)
    await assert.rejects(read(), { code: 'forbidden' })
    return
  }
  const recovered = await edit()
  assert.equal(recovered.problem, undefined)
  assert.equal(recovered.pane, identity.pane)
  assert.equal(recovered.widget, identity.widget)
  assert.equal(await newest(), identity.version)
  const recoveredInfo = await info()
  assert.equal(recoveredInfo.checkpoint, identity.checkpoint)
  assert.equal(recoveredInfo.edit?.version, identity.version)
  const scene = await read()
  assert.ok(scene.pages[0].nodes.some(node => node.tag === 'text' && node.text === 'River School' && node.field?.key === 'heading'))
})

it('reports a failed render to the next holder only for its current Checkpoint and Widget', async t => {
  const { workspace, catalog, person, worker, call, edit, info, unavailable } = await sceneFixture(t)
  const saved = await edit()
  assert.ok(saved.pane && saved.widget)
  const before = await info()
  assert.ok(before.id && before.checkpoint)
  const current = await call(worker, async ctx => (await ctx.get(Catalog.contract, { workspace, thing: catalog })).reviseSession!({
    id: before.id!, base: before.checkpoint!, request: 'new-description', summary: 'Changed description',
    input: { ...smallDraft, description: 'A fresh description' },
  }, ctx))
  unavailable()
  const failed = await edit()
  assert.ok(failed.problem && failed.retryEdit)
  const laterHold = await info()
  assert.equal(laterHold.checkpoint, current.checkpoint)
  assert.equal(laterHold.edit?.widget, saved.widget)
  assert.equal(laterHold.edit?.snapshotVersion, before.edit?.version)
  assert.equal(laterHold.edit?.version, undefined)
  assert.equal(laterHold.edit?.problem, failed.problem)
  assert.doesNotMatch(laterHold.edit?.problem ?? '', /protected diagnostic/)
  assert.equal(laterHold.edit?.retryEdit, true)
  await call(person, async ctx => (await ctx.get(WidgetKind.contract, { workspace, thing: saved.widget as WidgetId }))
    .writeVersion!({ html: '<p>Independent snapshot</p>' }, ctx))
  assert.equal((await info()).edit?.retryEdit, false)
})

it('can retry a transient scene read at the same authorized identity without rendering again', async t => {
  let fail = true
  const { workspace, catalog, person, call, edit, info } = await sceneFixture(t, { io: { read: async read => {
    if (fail) { fail = false; throw Error('Synthetic protected diagnostic') }
    return read()
  } } })
  const saved = await edit()
  const before = await info()
  assert.ok(saved.widget && saved.pane && before.checkpoint && before.edit?.version)
  const identity = { widget: saved.widget, pane: saved.pane, version: before.edit.version, checkpoint: before.checkpoint }
  const read = () => call(person, async ctx => (await ctx.get(Catalog.contract, { workspace, thing: catalog })).editScene!(identity, ctx))
  await assert.rejects(read(), { code: 'doable.sites.edit-scene-retry', message: 'Could not read the current Edit scene. Try reading it again.' })
  assert.equal((await read()).pages[0].route, '/')
  const after = await info()
  assert.equal(after.edit?.version, identity.version)
  assert.equal(after.checkpoint, identity.checkpoint)
})
