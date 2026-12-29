import assert from 'node:assert/strict'
import { it } from 'node:test'
import { sessionOf } from '@earendil-works/pi-roam/v1'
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
  const scene = await read()
  assert.equal(scene.pages[0].route, '/')
  const schedule = scene.pages[1].nodes
  const row = schedule.find(node => node.tag === 'li' && node.block?.key === 'section.times.item.morning')
  assert.ok(row && row.tag !== 'text')
  assert.ok(row.children.map(at => schedule[at]).some(node => node.tag === 'text' && node.field?.key === 'section.times.morning.text'))
  const after = await info()
  assert.equal(after.edit?.version, identity.version)
  assert.equal(after.checkpoint, identity.checkpoint)
})

it('keeps current native Widget history when a Session scene is too large, including after sharing', async t => {
  const pages = Array.from({ length: 6 }, (_, page) => ({ slug: `page-${page}`, title: `Page ${page}`,
    sections: Array.from({ length: 20 }, (_, section) => ({ id: `section-${'s'.repeat(63)}-${section}`,
      kind: 'schedule', heading: `Schedule ${section}`, items: Array.from({ length: 20 }, (_, item) => ({
        id: `item-${'i'.repeat(66)}-${item}`, title: `Slot ${item}`, text: 'R'.repeat(310) + ` #${item}`,
      })) })) }))
  const input = { ...smallDraft, pages }
  const nav = `<nav><a>Home</a>${pages.map(page => `<a>${page.title}</a>`).join('')}</nav>`
  const ssr = [
    `<main class="brand-surface">${nav}<header class="hero"><h1>River School</h1><div><p>Learn from local rivers</p><a class="brand-action">View details</a></div></header></main>`,
    ...pages.map(page => `<main class="brand-surface">${nav}<h1>${page.title}</h1>${page.sections.map(section =>
      `<section id="${section.id}"><h2>${section.heading}</h2><ol>${section.items.map(item =>
        `<li><strong>${item.title}</strong>${item.text}</li>`).join('')}</ol></section>`).join('')}</main>`),
  ]
  const { project, workspace, catalog, person, worker, call, edit, info } = await sceneFixture(t, { input, pages: ssr, limit: '2' })
  const first = await edit()
  assert.ok(first.pane && first.widget, 'the valid Widget must survive the scene transport cap')
  assert.equal(first.created, true)
  assert.equal(first.retryEdit, false)
  assert.match(first.problem ?? '', /too large.*read-only/i)
  const pane = first.pane, widget = first.widget
  const history = (version: number) => call(worker, async ctx => (await ctx.get(WidgetKind.contract,
    { workspace, thing: widget as WidgetId })).readVersion!({ version }, ctx))
  const newest = () => call(person, async ctx => (await ctx.get(WidgetKind.contract,
    { workspace, thing: widget as WidgetId })).newest!.value.version)
  const checkReadOnly = async (checkpoint: string, version: number) => {
    const { edit } = await info()
    assert.equal(edit?.pane, pane)
    assert.equal(edit?.widget, widget)
    assert.equal(edit?.snapshotVersion, version)
    assert.equal(edit?.version, undefined)
    assert.equal(edit?.retryEdit, false)
    assert.match(edit?.problem ?? '', /too large.*read-only/i)
    const identity = { pane, widget, version, checkpoint }
    await call(person, async ctx => {
      const ref = await ctx.get(Catalog.contract, { workspace, thing: catalog })
      await assert.rejects(ref.editScene!(identity, ctx), { code: 'forbidden' })
      await assert.rejects(ref.openEditTarget!({ identity, route: '/', key: 'heading', purpose: 'text' }, ctx), { code: 'forbidden' })
    })
  }
  const before = await info()
  assert.ok(before.id && before.checkpoint)
  assert.equal(await newest(), 1)
  await checkReadOnly(before.checkpoint, 1)
  assert.equal((await edit()).retryEdit, false)
  assert.equal(await newest(), 1)

  const description = 'Meet by the river'
  ssr[0] = ssr[0].replace(smallDraft.description, description)
  const revision = await call(worker, async ctx => (await ctx.get(Catalog.contract, { workspace, thing: catalog })).reviseSession!({
    id: before.id!, base: before.checkpoint!, request: 'new-copy', summary: 'Changed description', input: { ...input, description },
  }, ctx))
  const updated = await edit()
  assert.equal(updated.widget, widget)
  assert.equal(updated.pane, pane)
  assert.equal(updated.retryEdit, false)
  assert.equal(await newest(), 2)
  await checkReadOnly(revision.checkpoint, 2)
  assert.match((await history(1)).html, /Learn from local rivers/)
  assert.match((await history(2)).html, /Meet by the river/)
  assert.equal((await edit()).snapshotVersion, 2)
  assert.equal(await newest(), 2)

  await call(person, async ctx => (await ctx.get(Catalog.contract, { workspace, thing: catalog })).shareFirst!({
    id: before.id!, checkpoint: revision.checkpoint,
  }, ctx))
  const shared = await edit()
  assert.equal(shared.problem, undefined)
  assert.equal(shared.pane, pane)
  assert.equal(shared.widget, widget)
  assert.equal(await newest(), 2)

  // A separate Website session with no retained widget must still be able to
  // render directly from this Shared revision without a native scene.
  const other = await call(person, async ctx => (await ctx.get(Catalog.contract, { workspace: project, thing: catalog }))
    .startSession!({ id: before.id! }, ctx))
  const readOnly = await call({ kind: 'worker', session: sessionOf(other) }, async ctx =>
    (await ctx.get(Catalog.contract, { workspace: other, thing: catalog })).editSession!({}, ctx))
  assert.equal(readOnly.problem, undefined)
  assert.ok(readOnly.widget && readOnly.pane && readOnly.widget !== widget)
  assert.equal(await call(person, async ctx => (await ctx.get(WidgetKind.contract,
    { workspace: other, thing: readOnly.widget as WidgetId })).newest!.value.version), 1)
  await assert.rejects(call(person, async ctx => (await ctx.get(Catalog.contract, { workspace: other, thing: catalog })).editScene!({
    widget: readOnly.widget!, pane: readOnly.pane!, version: 1, checkpoint: revision.checkpoint,
  }, ctx)), { code: 'forbidden' })
})
