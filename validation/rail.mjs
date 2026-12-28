import assert from 'node:assert/strict'
import { seedWebsite } from '../plugins/pi-doable/test/seed.ts'
import { Catalog } from '../plugins/pi-doable/contract.ts'

async function shot(page, name) {
  if (process.env.REDESIGN_EVIDENCE === '26')
    await page.screenshot({ path: `../evidence/26/${name}.png`, animations: 'disabled' })
}
const button = (scope, name) => scope.getByRole('button', { name, exact:true })
export async function railFlow({ page, url, role, member, server, ctx, workspace, thing }) {
  await page.goto(url)
  if (role !== 'editor') return
  const rail = page.getByRole('navigation', { name:'Websites in Team' })
  const expand = rail.getByText('Websites', { exact:true })
  await expand.press('Enter')
  const more = button(rail, 'Show more')
  await more.press('Enter', { timeout:5000 })
  const create = button(page, 'New')
  await create.waitFor()
  const repo = process.env.PI_DOABLE_REPO
  try {
    delete process.env.PI_DOABLE_REPO
    await create.press('Enter')
    await page.getByText(/Could not start a session/).waitFor({ timeout:3500 })
    assert(await create.isEnabled())
  } finally {
    process.env.PI_DOABLE_REPO = repo
  }
  await create.press('Enter')
  await page.getByText('This draft is visible in this session, not in the shared catalog.').waitFor()
  await page.getByText('Start of conversation', { exact:true }).waitFor()
  assert.equal(await page.getByLabel('Website name').count(), 0)
  await shot(page,'creation')
  await rail.locator('summary').filter({hasText:/^Sessions$/}).press('Enter', {timeout:4500})
  await rail.getByRole('link',{name:'Review',exact:true}).waitFor()
  await rail.locator('summary').filter({hasText:/^Sessions$/}).press('Enter')
  await button(rail,'Design System').press('Enter')
  await page.getByRole('heading',{name:'Design System',exact:true}).waitFor()
  assert.equal(await create.count(),0)
  await page.getByText('Loading versions…').waitFor({ state:'hidden' })
  const previous = page.getByText('Design systems', {exact:true})
  if (await previous.isVisible()) await previous.click()
  await page.getByLabel('Original files').waitFor()
  await shot(page,'library')
  console.log('PASS Sessions and project design library')
  console.log('PASS keyboard Show more → New → empty session')
  const principal = { kind:'person', person:member.person, name:member.name }
  const call = (fn) => server.host.root(async c => fn(await c.get(Catalog.contract, {workspace, thing}), c), ctx, {principal})
  assert.deepEqual(await call((ref,c) => ref.recent(c)), [])
  const seed = (id,name) => seedWebsite(process.env.PI_DOABLE_REPO, member.person, {id,name,goal:'Local events'})
  if (!await more.isVisible()) await expand.press('Enter')
  await more.waitFor()
  await seed('studio','Studio')
  const summary = rail.getByText('Studio · studio', {exact:true})
  await summary.waitFor({ timeout:7000 })
  const before = page.url()
  await summary.press('Enter')
  assert.equal(page.url(), before)
  await button(rail,'Website').press('Enter')
  await page.getByRole('heading', {name:'Studio', exact:true}).waitFor()
  if (!await more.isVisible()) await expand.press('Enter')
  await more.press('Enter')
  await button(page, 'Open Studio · studio').waitFor()
  await button(page,'List').click()
  await page.getByRole('searchbox',{name:'Search websites'}).fill('missing')
  if (!await more.isVisible()) await expand.press('Enter')
  await more.press('Enter')
  await button(page, 'Open Studio · studio').waitFor()
  assert.equal(await button(page,'Grid').getAttribute('aria-pressed'), 'true')
  console.log('PASS Website by ID, repeated Show more resets detail and filters')
}
