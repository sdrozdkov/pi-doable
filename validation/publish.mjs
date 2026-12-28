import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync, copyFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { Catalog } from '../plugins/pi-doable/contract.ts'
import { existingWebsite, openWebsite } from './navigation.mjs'

async function run({
  previews: [a, b, v],
  server,
  store,
  by,
  workspace,
  thing,
  pi,
  ctx,
  targetPath,
  sessionOf,
}) {
  const bindings = process.env.PUBLISH_FLOW === 'bindings'
  const evidence = bindings ? '../evidence/8' : '../evidence/7'
  const refs = () =>
    execFileSync('git', ['show-ref'], { cwd: process.env.PI_DOABLE_REPO, encoding: 'utf8' })
  const shot = async (tab, name) => {
    if (!process.env.EVIDENCE) return
    mkdirSync(evidence, { recursive: true })
    await tab.screenshot({ path: `${evidence}/${name}.png` })
  }
  for (const p of [a, b, v]) {
    p.page.setDefaultTimeout(12000)
    p.workspace = await store.makeWorkspace(
      { workspace, kind: 'pi.sessions.session', name: 'Studio notes', input: { shared: true }, by },
      ctx,
    )
    p.path =
      pi +
      targetPath([store.pi, workspace, p.workspace], {
        kind: 'thing',
        thing,
        workspace: p.workspace,
      })
  }
  const button = (p, name) => p.page.getByRole('button', { name, exact: true })
  if (bindings)
    process.env.PI_DOABLE_RELEASE_BINDINGS = JSON.stringify([
      {
        site: 'open-studio',
        target: 'staging',
        connection: 'mock-analytics',
        operation: 'track',
        version: 1,
      },
    ])
  await a.page.goto(a.path)
  await existingWebsite(
    a.page,
    'Open Studio',
    'A Saturday workshop in paper, ink and hand-bound books.',
  )
  const base = refs()
  console.log('Website created')
  await server.host.root(
    async (c) => {
      const ref = await c.get(Catalog.contract, { workspace: a.workspace, thing })
      assert.equal(ref.publish, undefined)
      assert.equal(ref.checkRelease, undefined)
    },
    ctx,
    { principal: { kind: 'worker', session: sessionOf(a.workspace) } },
  )
  const edit = button(a, 'Edit personal draft')
  await edit.click()
  const heading = a.page.getByLabel('Headline', { exact: true })
  await heading.fill('Saturday print club', { timeout: 90000 })
  await button(a, 'Save draft').click({ timeout: 90000 })
  await a.page.getByText('Draft saved.').waitFor()
  if (bindings) {
    await a.page.getByText('Preview integrations', { exact: true }).click()
    await a.page.getByText(/Preview access does not approve a release/).waitFor()
    await button(a, 'Bind Client analytics').click()
    await button(a, 'Remove Client analytics').waitFor()
  }
  await a.page.getByRole('combobox', { name: 'Target' }).selectOption('staging')
  await button(a, 'Check release').click({ timeout: 30000 })
  const confirm = button(a, 'Confirm publish')

  await confirm.waitFor({ timeout: 100000 })
  if (bindings) await a.page.getByText(/✓ Bindings · mock-analytics/).waitFor()
  assert.equal(refs(), base)
  await confirm.scrollIntoViewIfNeeded()
  await shot(a.page, 'confirm-phone')
  await confirm.click()
  await a.page.getByText('Published to staging.').waitFor({ timeout: 30000 })
  assert.notEqual(refs(), base)
  const revision = refs().split(' ')[0]
  await a.page.getByText(revision, { exact: true }).first().waitFor()
  await a.page.getByText('Published to staging.').scrollIntoViewIfNeeded()
  await shot(a.page, 'released-phone')
  await v.page.goto(v.path)
  await openWebsite(v.page, 'Open Studio')
  await button(v, 'Prepare staging').waitFor()
  assert.equal(await button(v, 'Edit personal draft').count(), 0)
  assert.equal(await button(v, 'Check release').count(), 0)
  await button(v, 'Prepare staging').click()
  const link = v.page.getByRole('link', { name: 'Open staging in new tab' })
  const [tab] = await Promise.all([v.context.waitForEvent('page'), link.click()])
  await tab.getByRole('heading', { name: 'Saturday print club' }).waitFor()
  await tab.waitForLoadState('networkidle')
  assert.match(tab.url(), /https:\/\/s-/)
  assert.equal((await b.page.goto(tab.url())).status(), 403)
  if (process.env.PUBLISH_FLOW === 'identity') {
    const route = tab.url()
    const published = refs()
    await server.host.root(async c => {
      const sites = await c.get(Catalog.contract, { workspace: a.workspace, thing })
      const id = 'open-studio'
      const history = () => sites.releases({ id, target: 'staging' }, c)
      const live = await history()
      assert.equal(live.length, 1)
      assert(live[0].routed)
      const site = await sites.renameWebsite({ id, version: '', name: 'Book arts' }, c)
      await sites.select({ id }, c)
      assert.equal(await sites.focus(c), id)
      await sites.archiveWebsite({ id, version: site.version, action: 'confirmArchive' }, c)
      assert.deepEqual(await history(), live)
      assert.equal(await sites.focus(c), '', 'temporary selection must not reopen an archived website')
    }, ctx, { principal: { kind: 'person', person: a.person, name: a.role } })
    await v.page.reload()
    await button(v, 'Archived websites').click()
    await button(v, 'Open Book arts · open-studio').click()
    await button(v, 'Staging releases').click()
    await v.page.getByText('Current route', { exact: true }).waitFor()
    assert.equal(refs(), published)
    await tab.reload()
    await tab.getByRole('heading', { name: 'Saturday print club' }).waitFor()
    assert.equal(tab.url(), route)
    process.env.PI_DOABLE_STAGING = 'off'
    await v.page.reload()
    await button(v, 'Archived websites').click()
    const card = button(v, 'Open Book arts · open-studio')
    for (const view of ['Grid', 'List']) {
      await button(v, view).click()
      await card.getByText(/Shared /).waitFor()
      const summary = await card.innerText()
      assert.doesNotMatch(summary, /Not published/i)
      assert.match(summary, /Staging: routed \(disabled\) · Production: no route \(unconfigured\)/)
    }
    console.log('PASS archived Viewer Grid and List retain observed staging route while disabled')
    await card.click()
    await v.page.getByText('Deployment targets', { exact: true }).waitFor()
    assert.equal(await button(v, 'Staging releases').count(), 1, 'Viewer lost disabled staging history')
    await button(v, 'Staging releases').click()
    await v.page.getByText('Current route', { exact: true }).waitFor()
    await v.page.getByText(revision, { exact: true }).first().waitFor()
    for (const name of ['Prepare staging', 'Roll back', 'Retry image'])
      assert.equal(await button(v, name).count(), 0)
    if (process.env.REDESIGN_EVIDENCE === '24') {
      await button(v, 'Staging releases').evaluate(e => e.scrollIntoView({ block: 'start' }))
      await v.page.screenshot({ path: '../evidence/24/disabled-history.png', animations: 'disabled' })
    }
    console.log('PASS disabled staging retains read-only Viewer history')
    console.log('PASS archived website retains exact staging route, release history and shared source')
    return
  }
  if (bindings) {
    const published = refs()
    await heading.fill('Not ready for staging')
    await button(a, 'Save draft').click()
    await a.page.getByText('Draft saved.').waitFor()
    await button(a, 'Bind Mock CRM').click()
    await button(a, 'Remove Mock CRM').waitFor()
    await a.page.getByRole('combobox', { name: 'Target' }).selectOption('staging')
    await button(a, 'Check release').click({ timeout: 30000 })
    const error = a.page.getByText(/mock-crm is not approved for staging/)
    await error.waitFor()
    await error.scrollIntoViewIfNeeded()
    assert.equal(await confirm.count(), 0)
    assert.equal(refs(), published)
    await shot(a.page, 'blocked-phone')
    await tab.reload({ waitUntil: 'networkidle' })
    await tab.getByRole('heading', { name: 'Saturday print club' }).waitFor()
    await shot(tab, 'still-live-desktop')
    console.log('PASS: approval, denied CRM, unchanged refs and live staging')
    return
  }
  await shot(tab, 'live-desktop')
  await tab.getByRole('link', { name: /Find out more/ }).click()
  await tab.waitForURL(/\/details$/)
  await tab.goto(new URL('/', tab.url()).href)
  // Exercise navigation while Vite is invalidating the previous JSON module.
  // A 500 on first render leaves no HMR client to recover the page.
  for (let i = 1; i <= 5; i++) {
    const copy = `Only in my draft ${i}`
    await heading.fill(copy)
    await button(a, 'Save draft').click()
    await a.page.getByText('Draft saved.').waitFor({ timeout: 90000 })
    await a.page.locator('fieldset:not([disabled])').first().waitFor({ timeout: 90000 })
    const draftLink = a.page.getByRole('link', { name: 'Open personal draft in new tab', exact: true })
    const [draft] = await Promise.all([
      a.context.waitForEvent('page'),
      draftLink.click({ timeout: 30000 }),
    ])
    await draft.getByRole('heading', { name: copy, exact: true }).waitFor({ timeout: 25000 })
    await draft.close()
  }
  await tab.reload()
  await tab.getByRole('heading', { name: 'Saturday print club' }).waitFor()
  assert.equal(refs().split(' ')[0], revision)
  await a.page.getByRole('combobox', { name: 'Target' }).selectOption('staging')
  await button(a, 'Check release').click()
  await confirm.waitFor({ timeout: 100000 })
  // Fault only the next rollout's relay, never the existing live project.
  const failed = process.env.PI_DOABLE_REPO + '.failed'
  mkdirSync(failed)
  copyFileSync(join(process.env.PI_DOABLE_STARTER, 'compose.yaml'), join(failed, 'compose.yaml'))
  writeFileSync(
    join(failed, 'relay.mjs'),
    `import {createServer} from 'node:http';createServer((_,res)=>res.writeHead(503).end()).listen(5174)`,
  )
  process.env.PI_DOABLE_STARTER = failed
  await confirm.click()
  await a.page.getByText(/staging health check failed/).waitFor({ timeout: 60000 })
  await shot(a.page, 'health-phone')
  assert.notEqual(refs().split(' ')[0], revision)
  await tab.reload()
  await tab.getByRole('heading', { name: 'Saturday print club' }).waitFor()
  console.log('PASS: failed replacement preserved live staging')
  console.log('PASS: confirmed exact Git revision, authenticated staging, separate live draft')
}
export async function draftFlow(input) {
  try {
    await run(input)
  } catch (error) {
    console.error(error.message.split('\n')[0])
    throw error
  } finally {
    const { dispose } = await import('../plugins/pi-doable/test/dispose.ts')
    dispose(process.env.PI_DOABLE_REPO)
  }
}
