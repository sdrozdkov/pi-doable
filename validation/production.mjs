import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { Catalog } from '../plugins/pi-doable/contract.ts'
import { dispose } from '../plugins/pi-doable/test/dispose.ts'

export async function draftFlow({
  previews: [participant, editor, viewer],
  store,
  workspace,
  thing,
  by,
  ctx,
  server,
  pi,
  targetPath,
  sessionOf,
  restart,
}) {
  const repo = process.env.PI_DOABLE_REPO
  const head = () =>
    execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim()
  const shot = async (page, name) => {
    if (!process.env.EVIDENCE) return
    mkdirSync('../evidence/9', { recursive: true })
    await page.screenshot({ path: `../evidence/9/${name}.png` })
  }
  const button = (page, name) => page.getByRole('button', { name, exact: true })
  const { page } = editor
  const open = async (name, heading) => {
    const { page, context } = viewer
    await page.goto(viewer.path)
    await page.getByRole('searchbox', { name: 'Search websites' }).fill(name)
    await button(page, 'Prepare production').click()
    const link = page.getByRole('link', { name: 'Open production in new tab' })
    const [tab] = await Promise.all([context.waitForEvent('page'), link.click()])
    await tab.getByRole('heading', { name: heading }).waitFor()
    assert.match(tab.url(), /^https:\/\/p-/)
    return tab
  }
  const publish = async (name, heading) => {
    await page.goto(editor.path)
    await button(page, 'New website').click()
    await page.getByLabel('Website name').fill(name)
    await page
      .getByLabel('Campaign brief')
      .fill('Small group workshops every Saturday. Materials included.')
    await button(page, 'Create website').click()
    await page.getByRole('heading', { name, exact: true }).waitFor()
    await page.getByRole('searchbox', { name: 'Search websites' }).fill(name)
    const base = head()
    await button(page, 'Edit session draft').click()
    await page.getByLabel('Headline', { exact: true }).fill(heading, { timeout: 90000 })
    await button(page, 'Save draft').click({ timeout: 90000 })
    await page.getByText('Draft saved.').waitFor()
    await page.getByRole('combobox', { name: 'Target' }).selectOption('production')
    await button(page, 'Check release').click({ timeout: 30000 })
    const confirm = button(page, 'Confirm publish')
    await confirm.waitFor({ timeout: 110000 })
    const candidate = await page
      .locator('code')
      .filter({ hasText: /^[a-f0-9]{40}$/ })
      .textContent()
    assert.equal(head(), base)
    await confirm.scrollIntoViewIfNeeded()
    if (name === 'Open Studio') await shot(page, 'confirmation')
    await confirm.click()
    await page.getByText('Published to production.').waitFor({ timeout: 30000 })
    assert.equal(head(), candidate)
    console.log('Confirmed', name, candidate)
    return candidate
  }
  try {
    for (const p of [participant, editor, viewer]) {
      p.page.setDefaultTimeout(12000)
      p.workspace = await store.makeWorkspace(
        {
          workspace,
          kind: 'pi.sessions.session',
          name: 'Saturday workshops',
          input: { shared: true },
          by,
        },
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
    await server.host.root(
      async (c) => {
        const ref = await c.get(Catalog.contract, { workspace: editor.workspace, thing })
        assert.equal(ref.publish, undefined)
        assert.equal(ref.checkRelease, undefined)
        assert.equal(ref.productionEnabled, undefined)
      },
      ctx,
      { principal: { kind: 'worker', session: sessionOf(editor.workspace) } },
    )
    const name = 'Open Studio',
      heading = 'Saturday print club'
    const first = await publish(name, heading)
    const tab = await open(name, heading)
    assert.equal((await participant.page.goto(tab.url())).status(), 403)
    const other = await publish('Field Notes', 'Sketching the shoreline')
    assert.notEqual(other, first)
    await tab.reload({ waitUntil: 'networkidle' })
    await tab.getByRole('heading', { name: heading }).waitFor()
    await open('Field Notes', 'Sketching the shoreline')
    server = await restart()
    const restored = await open(name, heading)
    await restored.waitForLoadState('networkidle')
    await shot(restored, 'after-restart')
    await button(viewer.page, 'Production releases').click()
    await viewer.page.getByText(first, { exact: true }).waitFor()
    await viewer.page.getByText(editor.person, { exact: true }).waitFor()
    await viewer.page.getByText(/^sha256:[a-f0-9]{64}$/).waitFor()
    await viewer.page.getByText(/^Request ·/).scrollIntoViewIfNeeded()
    await shot(viewer.page, 'receipt')
    await server.host.root(
      async (c) => {
        const ref = await c.get(Catalog.contract, { workspace: editor.workspace, thing })
        const site = { id: 'open-studio', target: 'production' }
        const rows = await ref.releases(site, c)
        assert.equal(rows.length, 1)
        const { result } = rows[0]
        assert.equal(result.candidate, first)
        const running = () =>
          execFileSync('docker', ['ps', '-q', '--filter', 'ancestor=' + result.artifact], {
            encoding: 'utf8',
          }).trim()
        const container = running()
        assert.match(container, /^[a-f0-9]{12}$/)
        assert.deepEqual(
          await ref.publish({ ...site, request: result.request, candidate: first }, c),
          result,
        )
        assert.deepEqual(await ref.releases(site, c), rows)
        assert.equal(running(), container)
      },
      ctx,
      { principal: { kind: 'person', person: editor.person } },
    )
    assert.equal(head(), other)
    console.log('PASS: worker denied, Viewer recovered production and receipt after Pi restart')
  } catch (error) {
    console.error(error.message.split('\n')[0])
    throw error
  } finally {
    dispose(repo)
  }
}
