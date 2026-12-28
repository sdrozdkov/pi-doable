import { assertViewerCatalog } from '../plugins/pi-doable/test/viewer.ts'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { Catalog } from '../plugins/pi-doable/contract.ts'

export async function reviewFlow({
  previews: [participant, viewer],
  server,
  store,
  pi,
  path,
  session,
  thing,
  ctx,
  workspace,
  by,
  sessionOf,
  sessions: { AgentConversation, ROOT_MAIN },
}) {
  const shot = async (page, name) => {
    if (!process.env.EVIDENCE) return
    mkdirSync('../evidence/4', { recursive: true })
    await page.screenshot({ path: `../evidence/4/${name}.png` })
  }
  const author = participant.page,
    page = viewer.page
  const button = (page, name) => page.getByRole('button', { name, exact: true })
  const waitForVisibleRevision = (sha) =>
    page.getByText(sha.slice(0, 12), { exact: true }).filter({ visible: true }).waitFor()
  const message = 'Could we add the workshop start time under the headline?'
  await author.goto(pi + path)
  await button(author, 'New website').click()
  await author.getByLabel('Website name').fill('Open Studio')
  await author
    .getByLabel('Campaign brief')
    .fill('Join our Saturday workshop in paper, ink and hand-bound books.')
  await button(author, 'Create website').click()
  await author.getByRole('heading', { name: 'Open Studio' }).waitFor()
  const head = () =>
    execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: process.env.PI_DOABLE_REPO,
      encoding: 'utf8',
    }).trim()
  const revision = head()
  await page.goto(pi + path)
  await button(page, 'Review comments').click()
  await button(page, 'Refresh comments').waitFor()
  const history = page.getByLabel('Shared revision history')
  assert.equal(await history.count(), 1, 'Missing shared revision history before deployment')
  await history.locator('summary').click()
  await history.getByText('Latest 50 changes to this website').waitFor()
  assert.equal(await history.locator('span').innerText(), participant.person)
  assert.equal(await history.locator('code').getAttribute('title'), revision)
  assert.ok(Date.parse(await history.locator('time').getAttribute('datetime')))
  await shot(page, 'revision-history')
  await button(page, 'Hide comments').click()
  await button(page, 'Prepare preview').click()
  const link = page.getByRole('link', { name: 'Open preview in new tab' })
  await link.waitFor({ timeout: 90000 })
  const [preview] = await Promise.all([viewer.context.waitForEvent('page'), link.click()])
  await preview.getByRole('heading', { name: 'Open Studio' }).waitFor()
  await preview.waitForLoadState('networkidle')
  await shot(preview, 'shared-preview')
  await waitForVisibleRevision(revision)
  await page.getByLabel('Comment').fill(message)
  await button(page, 'Post comment').click()
  await page.getByText('This revision', { exact: true }).waitFor()
  await page.reload()
  await button(page, 'Review comments').click()
  await page.getByText(message).waitFor()
  await page.locator('article').getByText('viewer', { exact: true }).waitFor()
  assert.equal(await button(page, 'Resolve').count(), 0)
  assert.equal(await button(page, 'Edit session draft').count(), 0)
  await shot(page, 'viewer-reloaded')
  const principal = { kind: 'person', person: viewer.person }
  const target = { session: sessionOf(session), conversation: ROOT_MAIN }
  await server.host.root(
    async (c) => {
      const conversation = await c.get(AgentConversation, target)
      assert.equal(typeof conversation.entries, 'function')
      assert.equal(conversation.submit, undefined)
      const ref = await c.get(Catalog.contract, { workspace: session, thing })
      assertViewerCatalog(ref)
      const { comments } = await ref.review({ id: 'open-studio' }, c)
      assert.equal(comments[0].author, viewer.person)
      assert.equal(comments[0].revision, revision)
    },
    ctx,
    { principal },
  )
  await button(author, 'Review comments').click()
  await button(author, 'Resolve').click()
  await author.getByText('Resolved', { exact: true }).waitFor()
  await author.getByText(message).evaluate((el) => el.scrollIntoView({ block: 'center' }))
  assert(await author.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await shot(author, 'participant-resolved')
  await button(page, 'Refresh comments').click()
  await page.getByText('Resolved', { exact: true }).waitFor()
  assert.equal(head(), revision)
  // Do not retarget in-progress feedback when HEAD advances in another session.
  await page.getByLabel('Comment').fill('A note about the old preview')
  await button(author, 'New website').click()
  await author.getByLabel('Website name').fill('Workshop calendar')
  await author.getByLabel('Campaign brief').fill('Monthly events')
  await button(author, 'Create website').click()
  await author.getByRole('heading', { name: 'Workshop calendar' }).waitFor()
  await button(page, 'Post comment').click()
  await page.getByText(/Review unavailable/).waitFor()
  await button(page, 'Prepare preview').click()
  await link.waitFor()
  await page.getByText(/The shared revision changed/).waitFor()
  assert(await button(page, 'Post comment').isDisabled())
  await button(page, 'Use current revision').click()
  await waitForVisibleRevision(head())
  assert.equal(await page.getByLabel('Comment').inputValue(), 'A note about the old preview')
  // A one-use preview link disappears, then search unmounts the reviewed card.
  const reviewed = head()
  await page.getByLabel('Comment').fill('')
  await Promise.all([viewer.context.waitForEvent('page'), link.click()])
  await button(page, 'Prepare preview').waitFor()
  const search = page.getByLabel('Search websites')
  await search.fill('unmatched')
  await page.getByText('No matching websites.').waitFor()
  await button(author, 'New website').click()
  await author.getByLabel('Website name').fill('Art fair')
  await author.getByLabel('Campaign brief').fill('Summer events')
  await button(author, 'Create website').click()
  await author.getByRole('heading', { name: 'Art fair' }).waitFor()
  assert.notEqual(head(), reviewed)
  await search.fill('Open Studio')
  await button(page, 'Review comments').click()
  await page.getByLabel('Comment').fill('Feedback on the open preview')
  assert(await button(page, 'Post comment').isDisabled(), 'would post against newer HEAD')
  await waitForVisibleRevision(reviewed)
  // Keep a callable Pi reference across a role change: a fresh Viewer reference
  // omits submit, so invoking that would only test JavaScript's TypeError.
  const party = { kind: 'person', person: participant.person }
  await server.host.root(
    async (c) => {
      const conversation = await c.get(AgentConversation, target)
      const submit = conversation.submit
      assert.equal(typeof submit, 'function')
      await store.setRole({ workspace, party, role: 'viewer', source: { kind: 'manual' }, by }, ctx)
      for (let i = 0; conversation.submit && i < 100; i++)
        await new Promise((resolve) => setTimeout(resolve, 25))
      assert.equal(conversation.submit, undefined)
      assert.equal(typeof conversation.entries, 'function')
      assert((await store.rolesOf(party, ctx)).some((r) => r.at === workspace && r.role === 'viewer'))
      await assert.rejects(
        submit({ parts: ['Reply with hello'], whenBusy: 'followUp', requestId: 'review' }, c),
        { code: 'forbidden' },
      )
    },
    ctx,
    { principal: party },
  )
  console.log('PASS shared preview, Viewer comments, native restrictions, reload and resolution')
}
