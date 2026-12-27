import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { Catalog } from '../plugins/pi-doable/contract.ts'

export async function reviewFlow({
  previews: [editor, reader],
  server,
  store,
  pi,
  path,
  session,
  thing,
  ctx,
  Things,
  callerKeyOf,
}) {
  const shot = async (page, name) => {
    if (!process.env.EVIDENCE) return
    mkdirSync('../evidence/4', { recursive: true })
    await page.screenshot({ path: `../evidence/4/${name}.png` })
  }
  const author = editor.page,
    viewer = reader.page
  const button = (page, name) => page.getByRole('button', { name, exact: true })
  const message = 'Could we add the workshop start time under the headline?'
  await author.goto(pi + path)
  await button(author, 'New site').click()
  await author.getByLabel('Site name').fill('Open Studio')
  await author
    .getByLabel('Campaign brief')
    .fill('Join our Saturday workshop in paper, ink and hand-bound books.')
  await button(author, 'Create site').click()
  await author.getByRole('heading', { name: 'Open Studio' }).waitFor()
  const head = () =>
    execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: process.env.PI_DOABLE_REPO,
      encoding: 'utf8',
    }).trim()
  const revision = head()
  await viewer.goto(pi + path)
  await button(viewer, 'Review comments').waitFor()
  await button(viewer, 'Prepare preview').click()
  const link = viewer.getByRole('link', { name: 'Open preview in new tab' })
  await link.waitFor({ timeout: 90000 })
  const [preview] = await Promise.all([reader.context.waitForEvent('page'), link.click()])
  await preview.getByRole('heading', { name: 'Open Studio' }).waitFor()
  await preview.waitForLoadState('networkidle')
  await shot(preview, 'shared-preview')
  await viewer.getByText(revision.slice(0, 12), { exact: true }).waitFor()
  await viewer.getByLabel('Comment').fill(message)
  await button(viewer, 'Post comment').click()
  await viewer.getByText('This revision', { exact: true }).waitFor()
  await viewer.reload()
  await button(viewer, 'Review comments').click()
  await viewer.getByText(message).waitFor()
  await viewer.locator('article').getByText('viewer', { exact: true }).waitFor()
  assert.equal(await button(viewer, 'Resolve').count(), 0)
  assert.equal(await button(viewer, 'Edit session draft').count(), 0)
  await shot(viewer, 'viewer-reloaded')
  const principal = { kind: 'person', person: reader.person }
  const agent = (await store.placesIn(session, ctx)).find((p) => p.kind === 'pi.sessions.agent')
  assert(agent)
  await server.host.root(async (c) => {
    const access = await (
      await c.get(Things, {})
    ).answerOf({ workspace: session, thing: agent.thing, callerKey: callerKeyOf(principal) }, ctx)
    assert(access?.ticks.includes('read') && !access.ticks.includes('send'))
  }, ctx)
  await server.host.root(
    async (c) => {
      const ref = await c.get(Catalog.contract, { workspace: session, thing })
      for (const method of [
        'draft',
        'saveDraft',
        'previewDraft',
        'create',
        'suggestEdit',
        'checkRelease',
        'publish',
        'resolveComment',
      ])
        assert.equal(ref[method], undefined, method)
      const { comments } = await ref.review({ id: 'open-studio' }, c)
      assert.equal(comments[0].author, reader.person)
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
  await button(viewer, 'Refresh comments').click()
  await viewer.getByText('Resolved', { exact: true }).waitFor()
  assert.equal(head(), revision)
  // Do not retarget in-progress feedback when HEAD advances in another session.
  await viewer.getByLabel('Comment').fill('A note about the old preview')
  await button(author, 'New site').click()
  await author.getByLabel('Site name').fill('Workshop calendar')
  await author.getByLabel('Campaign brief').fill('Monthly events')
  await button(author, 'Create site').click()
  await author.getByRole('heading', { name: 'Workshop calendar' }).waitFor()
  await button(viewer, 'Post comment').click()
  await viewer.getByText(/Review unavailable/).waitFor()
  await button(viewer, 'Prepare preview').click()
  await link.waitFor()
  await viewer.getByText(/The shared revision changed/).waitFor()
  assert(await button(viewer, 'Post comment').isDisabled())
  await button(viewer, 'Use current revision').click()
  await viewer.getByText(head().slice(0, 12), { exact: true }).waitFor()
  assert.equal(await viewer.getByLabel('Comment').inputValue(), 'A note about the old preview')
  // A one-use preview link disappears, then search unmounts the reviewed card.
  const reviewed = head()
  await viewer.getByLabel('Comment').fill('')
  await Promise.all([reader.context.waitForEvent('page'), link.click()])
  await button(viewer, 'Prepare preview').waitFor()
  const search = viewer.getByLabel('Search sites')
  await search.fill('unmatched')
  await viewer.getByText('No matching sites.').waitFor()
  await button(author, 'New site').click()
  await author.getByLabel('Site name').fill('Art fair')
  await author.getByLabel('Campaign brief').fill('Summer events')
  await button(author, 'Create site').click()
  await author.getByRole('heading', { name: 'Art fair' }).waitFor()
  assert.notEqual(head(), reviewed)
  await search.fill('Open Studio')
  await button(viewer, 'Review comments').click()
  await viewer.getByLabel('Comment').fill('Feedback on the open preview')
  assert(await button(viewer, 'Post comment').isDisabled(), 'would post against newer HEAD')
  await viewer.getByText(reviewed.slice(0, 12), { exact: true }).waitFor()
  console.log('PASS shared preview, Viewer comments, native restrictions, reload and resolution')
}
