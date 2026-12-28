import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { seedWebsite } from '../plugins/pi-doable/test/seed.ts'
import { Catalog } from '../plugins/pi-doable/contract.ts'

export async function applyOperations(call, workspace, id, sessionOf, publishedSource) {
  const [a, b] = await Promise.all([0, 1].map(() => call(workspace, 'startSession', { id })))
  const draft = s => call(s, 'draft', { id })
  async function save(s, patch) {
    const { copy, version } = await draft(s)
    return call(s, 'saveDraft', { id, version, copy: { ...copy, ...patch } })
  }
  const review = () => call(a, 'review', { id })
  const { revision } = await review()
  const plan = s => call(s, 'planApply', { id, sessionDraft: false })
  const confirm = (s, candidate) => call(s, 'confirmApply', { id, sessionDraft: false, candidate })
  await call(a, 'comment', { id, revision, text: 'Keep this reference' })
  const first = await save(a, { heading: 'Spring' })
  await save(b, { description: 'Delta workshop' })
  const p = await plan(a), stale = await plan(b)
  assert.equal(p.base, revision)
  assert.equal(p.head, revision)
  assert.equal(p.draft, first.version)
  assert.match(p.changes.join(' '), /Home.*Spring/)
  assert.equal((await review()).revision, revision)
  await assert.rejects(confirm(b, p.candidate))
  await confirm(a, p.candidate)
  assert.equal((await review()).revision, p.candidate)
  await assert.rejects(confirm(b, stale.candidate))
  const merged = await plan(b)
  assert.match(merged.newer.join(' '), /Spring/)
  await confirm(b, merged.candidate)
  const latest = await draft(await call(workspace, 'startSession', { id }))
  assert.equal(latest.copy.heading, 'Spring')
  assert.equal(latest.copy.description, 'Delta workshop')
  assert.deepEqual((await draft(a)).copy, first.copy)
  assert.equal((await draft(a)).version, first.version)
  assert.equal((await review()).comments[0].revision, revision)
  assert.deepEqual(await call(a, 'releases', { id, target: 'staging' }), [])
  console.log('PASS parallel Personal drafts: exact confirmation, stale head, reconciliation, pinned review and no release')
  const fresh = await call(workspace, 'startSession', { id })
  const worker = (method, input) => call(fresh, method, input, { kind: 'worker', session: sessionOf(fresh) })
  const { sharedBase } = await worker('sessionInfo')
  assert.equal(sharedBase, merged.candidate)
  const resumed = await worker('resumeSession', { id, base: sharedBase })
  assert.equal(resumed.input.heading, 'Spring')
  assert.equal(resumed.input.description, 'Delta workshop')
  console.log('PASS fresh Session starts from applied Personal copy')

  const long = 'W'.repeat(90)
  const input = structuredClone(resumed.input)
  input.pages[0].sections[0].items[0].title = 'Long hike'
  await worker('reviseSession', { id, base: sharedBase, input, request: 'hike', summary: 'Long hike' })
  const description = 'D'.repeat(500)
  const editor = await call(workspace, 'startSession', { id })
  await save(editor, { heading: long, description, audience: 'All hikers', brand: 'Trail Club' })
  await confirm(editor, (await plan(editor)).candidate)
  const scope = { id, sessionDraft: true }
  const compatible = await call(fresh, 'planApply', scope)
  assert.deepEqual(compatible.conflicts, [])
  assert.match(compatible.newer.join(' '), /audience: All hikers/)
  assert.match(compatible.newer.join(' '), /brand: Trail Club/)
  await call(fresh, 'confirmApply', { ...scope, candidate: compatible.candidate })
  const next = await call(workspace, 'startSession', { id })
  const { copy } = await draft(next)
  assert.equal(copy.heading, long)
  assert.equal(copy.audience, 'All hikers')
  assert.equal(copy.brand, 'Trail Club')
  const resume = (method, args) => call(next, method, args, { kind: 'worker', session: sessionOf(next) })
  const current = await resume('resumeSession', { id, base: compatible.candidate })
  assert.equal(current.input.description, description)
  assert.equal(current.input.brand, resumed.input.brand)
  assert.equal(current.input.pages[0].sections[0].items[0].title, 'Long hike')
  console.log('PASS independent Session changes retain longer Personal headlines')
  const revised = structuredClone(current.input)
  revised.pages[0].title = 'Local walks'
  await resume('reviseSession', { id, base: compatible.candidate, input: revised, request: 'walks', summary: 'Rename page' })
  const published = publishedSource({ ...copy, heading: 'Hill walks' })
  const retained = await call(next, 'planApply', scope)
  assert.deepEqual(retained.conflicts, [])
  assert.match(retained.newer.join(' '), /Hill walks/)
  const chat = await call(workspace, 'startSession', { id })
  const shared = await call(chat, 'resumeSession', { id, base: published }, { kind: 'worker', session: sessionOf(chat) })
  assert.equal(shared.input.heading, 'Hill walks')
  assert.equal(shared.input.brand, resumed.input.brand)
  await call(next, 'confirmApply', { ...scope, candidate: retained.candidate })
  assert.equal((await draft(await call(workspace, 'startSession', { id }))).copy.heading, 'Hill walks')
  console.log('PASS synthetic direct Publish hero-only source remains resumable and survives Session Apply')
  publishedSource(copy, true)
  publishedSource({ ...copy, heading: 'A later copy update' })
  const blocked = await call(next, 'planApply', scope)
  assert.match(blocked.conflicts.join(' '), /outside this composition/)
  assert.equal(blocked.candidate, '')
  assert.equal((await call(chat, 'sessionInfo', undefined, { kind: 'worker', session: sessionOf(chat) })).sharedBase, undefined)
  console.log('PASS nonhero source changes block both Session Apply and fresh chat')
}

export async function sessionApply(call, workspace, id, sessionOf) {
  const start = () => call(workspace, 'startSession', { id })
  const worker = (s, method, input) => call(s, method, input, { kind: 'worker', session: sessionOf(s) })
  const resume = async s => {
    const { sharedBase, checkpoint } = await worker(s, 'sessionInfo')
    const base = checkpoint ?? sharedBase
    assert(base, 'New chats must be able to resume the reconciled composition')
    return { base, ...await worker(s, 'resumeSession', { id, base }) }
  }
  async function edit(s, request, change) {
    const { base, input } = structuredClone(await resume(s))
    change(input)
    return worker(s, 'reviseSession', { id, base, input, request, summary: request })
  }
  const a = await start(), b = await start(), c = await start()
  const scope = { id, sessionDraft: true }
  const plan = s => call(s, 'planApply', scope)
  const confirm = (s, p) => call(s, 'confirmApply', { ...scope, candidate: p.candidate })
  const section = input => input.pages[0].sections[0]
  const first = await edit(a, 'morning', input => { section(input).heading = 'Morning programme' })
  await edit(b, 'keynote', input => { section(input).items[0].title = 'Opening keynote' })
  await edit(c, 'afternoon', input => { section(input).heading = 'Afternoon programme' })
  const personal = await call(c, 'draft', { id })
  await call(c, 'saveDraft', { id, version: personal.version, copy: { ...personal.copy, cta: 'Reserve' } })
  const p = await plan(a)
  assert.equal(p.draft, first.checkpoint)
  assert.match(p.changes.join(' '), /agenda.*talks.*Morning programme/)
  await assert.rejects(worker(a, 'confirmApply', { ...scope, candidate: p.candidate }))
  await confirm(a, p)
  const parallel = await call(c, 'planApply', { id, sessionDraft: false })
  assert.match(parallel.newer.join(' '), /agenda.*talks.*Morning programme/)
  assert.match(parallel.changes.join(' '), /Reserve/)
  await assert.rejects(confirm(c, parallel))
  const conflict = await plan(c)
  assert.match(conflict.conflicts.join(' '), /agenda.*talks.*heading/)
  assert.equal(conflict.candidate, '')
  const stale = await plan(b)
  await edit(b, 'evening', input => { input.cta = 'Book now' })
  await assert.rejects(confirm(b, stale))
  const merged = await plan(b)
  await confirm(b, merged)
  const { input, history } = await resume(await start())
  assert.equal(section(input).heading, 'Morning programme')
  assert.equal(section(input).items[0].title, 'Opening keynote')
  assert.equal(input.cta, 'Book now')
  assert.equal(history.length, 0)
  assert.equal((await resume(a)).base, first.checkpoint)
  assert.equal((await plan(a)).candidate, '')
  assert.equal((await call(a, 'review', { id })).revision, merged.candidate)
  console.log('PASS Session field reconciliation, page conflicts, invalidated checkpoint, new chat and retained history')

  const firstEditor = await start(), secondEditor = await start()
  for (const [s, slug] of [[firstEditor, 'travel'], [secondEditor, 'visit']]) {
    await edit(s, slug, value => value.pages.push({ slug, title: `Plan your ${slug}`, sections: [
      { id: 'directions', kind: 'faq', heading: 'Directions', items: [{ id: 'walk', title: 'Walk', text: 'Follow the river' }] },
    ] }))
  }
  const left = await plan(firstEditor), right = await plan(secondEditor)
  assert.match(left.changes.join(' '), /Page travel.*Plan your travel/)
  assert.doesNotMatch(left.changes.join(' '), /"sections":/)
  const outcomes = await Promise.allSettled([confirm(firstEditor, left), confirm(secondEditor, right)])
  assert.equal(outcomes.filter(o => o.status === 'fulfilled').length, 1)
  const retry = outcomes[0].status === 'fulfilled' ? secondEditor : firstEditor
  await confirm(retry, await plan(retry))
  assert.deepEqual((await resume(await start())).input.pages.map(page => page.slug).sort(), ['agenda', 'travel', 'visit'])
  console.log('PASS simultaneous confirmations have one winner, explicit retry keeps both pages')
  const keepTravel = await start(), keepAgenda = await start()
  await edit(keepTravel, 'travel-only', value => { value.pages = value.pages.filter(p => p.slug === 'travel') })
  await edit(keepAgenda, 'agenda-only', value => { value.pages = value.pages.filter(p => p.slug === 'agenda') })
  await confirm(keepTravel, await plan(keepTravel))
  const empty = await plan(keepAgenda)
  assert.equal(empty.candidate, '')
  assert.match(empty.conflicts.join(' '), /at least one page/i)
  console.log('PASS combining deletions cannot remove the last page')

  const front = await start(), back = await start()
  const page = { slug: 'walks', title: 'Walks', sections: [
    { id: 'routes', kind: 'faq', heading: 'Routes', items: [{ id: 'walk', title: 'Walk', text: 'Follow the river' }] },
  ] }
  await edit(front, 'front', value => value.pages.unshift(page))
  await edit(back, 'back', value => { value.pages.push(page); value.heading = 'New headline' })
  const winner = await plan(front)
  await confirm(front, winner)
  const overlap = await plan(back)
  assert.match(overlap.conflicts.join(' '), /page.*order/i)
  assert.match(overlap.newer.join(' '), /Page order.*walks.*travel/)
  assert.match(overlap.changes.join(' '), /Page order.*travel.*walks/)
  assert.equal(overlap.candidate, '')
  await assert.rejects(confirm(back, winner))
  assert.deepEqual((await resume(await start())).input.pages.map(p => p.slug), ['walks', 'travel'])
  console.log('PASS co-added pages in opposite positions cannot silently redirect Home')

  const earlier = await start(), last = await start()
  for (const [s, insert] of [[earlier, 'unshift'], [last, 'push']]) {
    await edit(s, insert, value => {
      const sections = value.pages[0].sections
      sections[0].items[insert]({ id: 'cycle', title: 'Cycle', text: 'Take the lane' })
      sections[insert]({ ...page.sections[0], id: 'events', heading: 'Events' })
    })
  }
  await confirm(last, await plan(last))
  const nested = await plan(earlier)
  assert.match(nested.conflicts.join(' '), /Page walks · sections order/)
  assert.match(nested.conflicts.join(' '), /Page walks · sections routes · items order/)
  assert.equal(nested.candidate, '')
  console.log('PASS co-added sections and items retain named order conflicts')

  const reorder = await start(), headline = await start()
  const trip = { ...page, slug: 'trip', title: 'Trip' }
  await edit(reorder, 'swap', value => { value.pages.reverse().unshift(trip) })
  await edit(headline, 'headline', value => { value.pages.unshift(trip); value.heading = 'Explore' })
  await confirm(reorder, await plan(reorder))
  const compatible = await plan(headline)
  assert.deepEqual(compatible.conflicts, [])
  await confirm(headline, compatible)
  const result = await resume(await start())
  assert.deepEqual(result.input.pages.map(p => p.slug), ['trip', 'travel', 'walks'])
  assert.equal(result.input.heading, 'Explore')
  console.log('PASS matching co-addition keeps Shared reorder and local headline')

  // Mirror each edit in the items of a surviving page. Other pages keep
  // identical content so order is the only possible source of a conflict.
  const order = ids => value => {
    value.pages = [...ids].map(slug => ({ ...page, slug }))
    const anchor = value.pages.find(p => p.slug === 'a')
    anchor.sections = [{ ...page.sections[0], items: [...ids].map(id => ({ id, title: id, text: 'Route' })) }]
  }
  async function checkOrder(local, shared, expected) {
    const seed = await start()
    await edit(seed, 'seed', order('abcd'))
    await confirm(seed, await plan(seed))
    const first = await start(), second = await start()
    await edit(first, local, order(local))
    await edit(second, shared, order(shared))
    await confirm(second, await plan(second))
    const combined = await plan(first)
    if (expected) {
      assert.deepEqual(combined.conflicts, [])
      await confirm(first, combined)
    } else {
      assert.equal(combined.candidate, '')
      assert.match(combined.conflicts.join(' '), /Page order:/)
      assert.match(combined.conflicts.join(' '), /Page a · sections routes · items order:/)
    }
    const { input } = await resume(await start())
    assert.deepEqual(input.pages.map(p => p.slug), [...(expected ?? shared)])
    const items = input.pages.find(p => p.slug === 'a').sections[0].items
    assert.deepEqual(items.map(item => item.id), [...(expected ?? shared)])
  }
  const full = process.env.APPLY_ORDER_MATRIX === '1'
  const cases = [
    ['xbacd', 'xabdc', 'xbadc'], // identical prepend and independent swaps
    ['bacd', 'acbd'], // b before a, a before c, c before b
    ['bacd', 'abdc', 'badc'],
    ['abxcd', 'bacd', 'baxcd'], // insertion outside the swapped pair
    ['axbcd', 'aybcd', 'axybcd'], // unrelated additions in the same gap
    ['abd', 'bacd', 'bad'], // deletion outside the swapped pair
    ['axbcd', 'bacd'], // insertion straddles a reversed pair
  ]
  for (const [left, right, expected] of full ? cases : cases.slice(0, 2)) {
    await checkOrder(left, right, expected)
    if (full) await checkOrder(right, left, expected)
  }
  console.log(full ? 'PASS page and item swaps, placements, deletions and cycles in both directions' :
    'PASS matching prepend retains independent swaps; cycles block page and item order')
}

export async function draftFlow({ previews: [a, b, v], server, store, workspace, thing, ctx, sessionOf, pi, targetPath }) {
  const call = (who, where, method, input) => server.host.root(async c => {
    const ref = await c.get(Catalog.contract, { workspace: where, thing })
    return input === undefined ? ref[method](c) : ref[method](input, c)
  }, ctx, { principal: { kind: 'person', person: who.person } })
  const site = { id: 'summer-school' }
  const name = 'Summer School'
  await seedWebsite(process.env.PI_DOABLE_REPO, b.person, { name, goal: 'A week of open-air drawing workshops.' })
  const button = (p, name) => p.page.getByRole('button', { name, exact: true })
  const shot = async (p, file) => {
    assert(await p.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    if (process.env.REDESIGN_EVIDENCE !== '23') return
    mkdirSync('../evidence/23', { recursive: true })
    await p.page.screenshot({ path: `../evidence/23/${file}.png` })
  }
  const where = await call(b, workspace, 'startSession', {})
  const chat = (method, input, session = where) => server.host.root(async c => {
    const ref = await c.get(Catalog.contract, { workspace: session, thing })
    return input === undefined ? ref[method](c) : ref[method](input, c)
  }, ctx, { principal: { kind: 'worker', session: sessionOf(session) } })
  const input = { heading: 'Open Gardens', description: 'A neighbourhood walking tour.', cta: 'See stops',
    assumptions: 'Demo itinerary', pages: [{ slug: 'tour', title: 'Tour', sections: [
      { id: 'stops', kind: 'schedule', heading: 'Stops', items: [{ id: 'garden', title: 'Garden', text: 'Meet at noon.' }] },
    ] }] }
  await assert.rejects(chat('generateSession', { ...input, heading: 'W'.repeat(81) }), /heading.*80/)
  await assert.rejects(chat('generateSession', { ...input, description: 'D'.repeat(321) }), /description.*320/)
  await chat('generateSession', input)
  const { id, checkpoint } = await chat('sessionInfo')
  await call(b, where, 'shareFirst', { id, checkpoint })
  const { sharedBase: base } = await chat('sessionInfo')
  await chat('reviseSession', { id, base, input: { ...input, heading: 'The garden walk' }, request: 'rename', summary: 'Updated tour headline' })
  const other = await call(b, workspace, 'startSession', { id })
  const { version, copy } = await call(b, other, 'draft', { id })
  await call(b, other, 'saveDraft', { id, version, copy: { ...copy, audience: 'All neighbours', brand: 'Garden Club' } })
  const personal = { id, sessionDraft: false }
  const proposed = await call(b, other, 'planApply', personal)
  await call(b, other, 'confirmApply', { ...personal, candidate: proposed.candidate })
  await b.page.goto(pi + targetPath([store.pi, workspace, where], { kind: 'thing', workspace: where, thing }))
  b.page.setDefaultTimeout(12000)
  await b.page.getByText('Session changes').click()
  await b.page.getByText('Updated tour headline').waitFor()
  await button(b, 'Apply changes').click()
  await b.page.getByText(/Session draft → Shared/).waitFor()
  await b.page.getByText('Newer shared work').waitFor()
  await b.page.getByText(/audience: All neighbours/).waitFor()
  await b.page.getByText(/brand: Garden Club/).waitFor()
  await shot(b, 'session')
  await button(b, 'Confirm Apply').click()
  await b.page.getByText(/Applied to shared/).waitFor()
  assert.equal((await call(b, where, 'draft', { id })).copy.heading, 'The garden walk')
  console.log('PASS Session changes confirmed by Editor without opening Personal editor')

  // Exercise Edit before the two Personal editor previews occupy both draft slots.
  const start = () => call(b, workspace, 'startSession', { id })
  const editor = await start()
  const draft = await call(b, editor, 'draft', { id })
  const heading = 'W'.repeat(120), description = 'D'.repeat(500)
  await call(b, editor, 'saveDraft', { id, version: draft.version, copy: { ...draft.copy, heading, description } })
  const applied = await call(b, editor, 'planApply', personal)
  await call(b, editor, 'confirmApply', { ...personal, candidate: applied.candidate })
  const fresh = await start()
  const worker = (method, args) => chat(method, args, fresh)
  const revise = async (base, title) => {
    const { input } = structuredClone(await worker('resumeSession', { id, base }))
    input.pages[0].title = title
    const { checkpoint } = await worker('reviseSession', { id, base, input, request: title, summary: title })
    const edit = await worker('editSession', { checkpoint })
    assert.ok(edit.widget, edit.problem)
    return { checkpoint, widget: edit.widget }
  }
  const first = await revise(applied.candidate, 'First tour')
  await b.page.goto(pi + targetPath([store.pi, workspace, fresh], { kind: 'thing', workspace: fresh, thing: first.widget }))
  const frame = b.page.frameLocator('[data-html-widgets-view] iframe')
  await frame.getByText(heading, { exact: true }).waitFor()
  await frame.getByText(description, { exact: true }).waitFor()
  const second = await revise(first.checkpoint, 'Forest tour')
  assert.equal(second.widget, first.widget)
  await frame.getByText('Forest tour', { exact: true }).waitFor()
  assert.equal((await worker('editSession', {})).widget, first.widget)
  console.log('PASS unchanged creation limits and applied maximum Personal copy in fresh Session Edit, refresh and reopen')

  for (const p of [a, b, v]) {
    p.page.setDefaultTimeout(12000)
    p.session = await call(b, workspace, 'startSession', site)
    await p.page.goto(pi + targetPath([store.pi, workspace, p.session], { kind: 'thing', workspace: p.session, thing }))
    await p.page.getByRole('heading', { name, exact: true }).waitFor()
  }
  const plan = { ...site, sessionDraft: false }
  await assert.rejects(call(v, a.session, 'planApply', plan))
  assert.equal(await button(v, 'Apply changes').count(), 0)
  console.log('PASS Viewer cannot plan Apply')
  for (const p of [a, b]) {
    await button(p, 'Edit personal draft').click()
    await p.page.getByLabel('Headline', { exact: true }).fill(p === a ? 'Draw outdoors' : 'Field sketching', { timeout: 80000 })
    await button(p, 'Save draft').click()
    await p.page.getByText('Draft saved.').waitFor()
    await button(p, 'Apply changes').click()
    await button(p, 'Confirm Apply').waitFor()
    assert.equal((await call(p, p.session, 'review', site)).history.length, 1)
  }
  const candidate = await a.page.getByLabel('Apply candidate').textContent()
  await assert.rejects(call(v, a.session, 'confirmApply', { ...plan, candidate }))
  await shot(a, 'candidate')
  await button(a, 'Confirm Apply').click()
  await a.page.getByText(/Applied to shared/).waitFor()
  await button(b, 'Confirm Apply').click()
  await b.page.getByText(/Review changes again/).waitFor()
  await button(b, 'Apply changes').click()
  await b.page.getByText('Resolve conflicts').waitFor()
  assert.equal(await button(b, 'Confirm Apply').count(), 0)
  await shot(b, 'conflict')
  assert.equal((await call(v, v.session, 'review', site)).revision, candidate)
  assert.deepEqual(await call(v, v.session, 'releases', { ...site, target: 'staging' }), [])
  console.log('PASS phone confirmation, stale desktop approval and conflicting Home hero; no staging release')
}
