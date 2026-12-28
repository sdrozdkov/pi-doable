import { createWebsite } from './navigation.mjs'
import assert from 'node:assert/strict'

export async function websiteSessions({ page, url, restart }) {
  await page.goto(url)
  await page.getByRole('button', { name: 'New website', exact: true }).click()
  await page.getByText('Describe your website, attach references, or choose a design system.').waitFor()
  assert.notEqual(page.url(), url)
  assert.equal(await page.getByLabel('Website name').count(), 0)
  await page.getByText('Start of conversation', { exact: true }).waitFor()
  console.log('PASS native creation session')
  const session = page.url()
  await page.getByRole('button', { name: 'Websites', exact: true }).click()
  await createWebsite(page, 'Studio', 'Makers at work')
  await page.goto('about:blank')
  await restart()
  await page.goto(session)
  await page.getByRole('button', { name: 'Website: Studio · studio' }).click()
  await page.getByRole('heading', { name: 'Studio' }).waitFor()
  assert.equal(await page.getByRole('button', { name: 'Create from brief' }).count(), 0)
  console.log('PASS creation binds across restart')
  await page.goto(url)
  await page.getByRole('heading', { name: 'Studio' }).waitFor()
  const edit = page.getByRole('button', { name: 'Edit session draft' })
  assert.equal(await edit.count(), 0, 'project cannot edit a session draft')
  await page.getByText('Website sessions', { exact: true }).click()
  await page.getByRole('article').getByRole('button', { name: 'New session', exact: true }).click()
  await page.getByRole('button', { name: 'Website: Studio · studio' }).click()
  await edit.waitFor()
  console.log('PASS project → new session → Edit session draft')
  const rail = page.getByRole('navigation', { name: 'Websites in Team' })
  await rail.getByText('Websites', { exact: true }).click()
  await rail.getByText('Studio · studio', { exact: true }).click()
  await rail.getByRole('button', { name: 'Website idea', exact: true }).click()
  await page.waitForURL(session)
  console.log('PASS native rail reopens first session by ID')
}

export async function collaboration({ page, url, member, editor, server, workspace, thing, ctx, Workspace, store, by }) {
  const { Catalog } = await import('../plugins/pi-doable/contract.ts')
  const as = ({ person, name }, where, fn) => server.host.root(async (c) =>
    fn(await c.get(Catalog.contract, { workspace: where, thing }), c), ctx,
    { principal: { kind: 'person', person, name } })
  await page.goto(url)
  await page.getByRole('button', { name: 'Create from brief' }).waitFor()
  assert.equal(await page.getByRole('button', { name: 'New website', exact: true }).count(), 0)
  const project = (fn) => as(editor, workspace, fn)
  const siblings = await project((ref, c) => ref.websiteSessions(c))
  assert.equal(siblings.length, 2)
  const first = siblings[0].session
  await as(editor, first, async (_, c) => {
    await (await c.get(Workspace, { workspace: first })).setName({ name: 'First concept' }, c)
  })
  const article = page.getByRole('article')
  await article.getByText('Website sessions').click()
  const link = article.getByRole('button', { name: 'First concept' })
  await link.waitFor()
  assert.equal(await article.getByRole('button', { name: 'New session' }).count(), 0)
  await link.click()
  await page.getByRole('button', { name: 'Website: Studio · studio' }).click()
  await page.getByRole('button', { name: 'Edit session draft' }).waitFor()
  console.log('PASS 375px Participant resumes renamed session without Make')
  const second = siblings[1].session
  const studio = { id: 'studio' }
  const brief = { id: 'studio-two', name: 'Studio', goal: 'Second studio' }
  const read = (person, session) => as(person, session, (ref, c) => ref.draft(studio, c))
  const draft = await read(member, first)
  await as(member, first, (ref, c) => ref.saveDraft({ ...studio, version: draft.version,
    copy: { ...draft.copy, heading: 'Private idea' } }, c))
  assert.equal((await read(editor, first)).copy.heading, 'Studio')
  await project((ref, c) => ref.create(brief, c))
  const latest = await project((ref, c) => ref.review(studio, c))
  const next = await project((ref, c) => ref.startSession(studio, c))
  const fresh = await read(member, next)
  assert.equal(fresh.copy.heading, 'Studio')
  assert.equal(fresh.base, latest.revision)
  assert.equal((await read(member, first)).copy.heading, 'Private idea')
  await assert.rejects(as(member, first, (ref, c) => ref.draft({ id: brief.id }, c)),
    'bound sessions cannot edit another website')
  console.log('PASS two people, latest shared base, isolated sessions and websites')
}
