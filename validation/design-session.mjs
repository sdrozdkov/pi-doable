import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

export async function designSession({ call, workspace, maker, session, worker, river, editorPage: page, urlFor }) {
  const cove = JSON.parse(readFileSync('fixtures/cove.json', 'utf8'))
  await call(workspace, 'publishDesign', { source: JSON.stringify(cove), reviewedRights: true }, maker)
  await call(session, 'generateSession', { ...river, designSystem: cove.pin }, worker(session))
  await page.goto(urlFor(session))
  await page.getByRole('button', { name: 'Preview session draft', exact: true }).click()
  const link = page.getByRole('link', { name: 'Open session draft in new tab', exact: true })
  await link.waitFor({ timeout: 90000 })
  const [preview] = await Promise.all([page.context().waitForEvent('page'), link.click()])
  await preview.getByRole('heading', { name: river.heading }).waitFor()
  assert.equal(await preview.locator('nav .brand-mark').count(), 1, 'Missing design mark in Preview')
}
