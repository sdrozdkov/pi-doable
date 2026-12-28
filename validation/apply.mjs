import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { Catalog } from '../plugins/pi-doable/contract.ts'

export async function applyOperations(call, workspace, id, sessionOf) {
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
}

export async function draftFlow({ previews: [a, b, v], server, store, workspace, thing, ctx, sessionOf, pi, targetPath }) {
  const call = (who, where, method, input) => server.host.root(async c => {
    const ref = await c.get(Catalog.contract, { workspace: where, thing })
    return input === undefined ? ref[method](c) : ref[method](input, c)
  }, ctx, { principal: { kind: 'person', person: who.person } })
  const site = { id: 'summer-school' }
  const name = 'Summer School'
  await call(b, workspace, 'create', { name, goal: 'A week of open-air drawing workshops.' })
  const button = (p, name) => p.page.getByRole('button', { name, exact: true })
  const shot = async (p, file) => {
    assert(await p.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    if (process.env.REDESIGN_EVIDENCE !== '23') return
    mkdirSync('../evidence/23', { recursive: true })
    await p.page.screenshot({ path: `../evidence/23/${file}.png` })
  }
  const where = await call(b, workspace, 'startSession', {})
  const chat = (method, input) => server.host.root(async c => {
    const ref = await c.get(Catalog.contract, { workspace: where, thing })
    return input === undefined ? ref[method](c) : ref[method](input, c)
  }, ctx, { principal: { kind: 'worker', session: sessionOf(where) } })
  const input = { heading: 'Open Gardens', description: 'A neighbourhood walking tour.', cta: 'See stops',
    assumptions: 'Demo itinerary', pages: [{ slug: 'tour', title: 'Tour', sections: [
      { id: 'stops', kind: 'schedule', heading: 'Stops', items: [{ id: 'garden', title: 'Garden', text: 'Meet at noon.' }] },
    ] }] }
  await chat('generateSession', input)
  const { id, checkpoint } = await chat('sessionInfo')
  await call(b, where, 'shareFirst', { id, checkpoint })
  const { sharedBase: base } = await chat('sessionInfo')
  await chat('reviseSession', { id, base, input: { ...input, heading: 'The garden walk' }, request: 'rename', summary: 'Updated tour headline' })
  await b.page.goto(pi + targetPath([store.pi, workspace, where], { kind: 'thing', workspace: where, thing }))
  b.page.setDefaultTimeout(12000)
  await b.page.getByText('Session changes').click()
  await b.page.getByText('Updated tour headline').waitFor()
  await button(b, 'Apply changes').click()
  await b.page.getByText(/Session draft → Shared/).waitFor()
  await shot(b, 'session')
  await button(b, 'Confirm Apply').click()
  await b.page.getByText(/Applied to shared/).waitFor()
  assert.equal((await call(b, where, 'draft', { id })).copy.heading, 'The garden walk')
  console.log('PASS Session changes confirmed by Editor without opening Personal editor')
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
    await button(p, 'Edit session draft').click()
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
