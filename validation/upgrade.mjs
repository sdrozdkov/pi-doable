import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, symlinkSync, unlinkSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { existingWebsite, openWebsite } from './navigation.mjs'

// Reviewed pre-rename plugin and template, never participant-supplied source.
const baseline = 'f75263bc4405cf7ea7208ddeabb256134974e274'
const current = resolve('../plugins/pi-doable')
export function previousVersion(dir, variant) {
  // Reviewed integration before #27, then #27 with fixed action padding.
  const revision = variant === 'design-upgrade' ? '0549ce858b79fb9b16265dfc1dc678117a719e19'
    : variant === 'padding-upgrade' ? '642b1a58a83304ee8ce39093698e7de0a62bf808' : baseline
  const archive = execFileSync('git', ['archive', revision, 'plugins/pi-doable', 'starter'], {
    cwd: resolve('..'),
  })
  execFileSync('tar', ['-xf', '-', '-C', dir], { input: archive })
  const old = join(dir, 'plugins/pi-doable')
  cpSync(join(current, 'node_modules'), join(old, 'node_modules'), { recursive: true })
  const plugin = join(dir, 'pi-doable')
  symlinkSync(old, plugin)
  return {
    plugin,
    starter: join(dir, 'starter'),
    update() {
      unlinkSync(plugin)
      symlinkSync(current, plugin)
    },
  }
}

const name = 'Landing sites workshop'
const goal = 'How to write about landing sites.'
const heading = 'Workshop draft'
export async function seed({ server, ctx, session, thing, person, previous }) {
  // The pinned server can only accept its own pre-discovery contract.
  const { Catalog } = await import(pathToFileURL(join(previous.plugin, 'contract.ts')))
  await server.host.root(
    async (c) => {
      const ref = await c.get(Catalog.contract, { workspace: session, thing })
      const { id } = await ref.create({ name, goal }, c)
      const draft = await ref.draft({ id }, c)
      await ref.saveDraft({ id, version: draft.version, copy: { ...draft.copy, heading } }, c)
      await ref.comment({ id, revision: draft.shared, text: 'Keep the workshop title.' }, c)
    },
    ctx,
    { principal: { kind: 'person', person } },
  )
}

export async function reopen({ page, context, role, url }) {
  const capture = async (target, state) => {
    if (process.env.REDESIGN_EVIDENCE !== '13') return
    const width = target.viewportSize().width
    await target.screenshot({ path: `../evidence/13/${state}-${width}.png`, animations: 'disabled' })
  }
  await page.goto(url)
  await page.getByRole('heading', { name: 'Websites', exact: true }).waitFor()
  if (process.env.REDESIGN_EVIDENCE === '13' && role === 'viewer') {
    await page.getByRole('button', { name: `Open ${name} · ` }).waitFor()
    await capture(page, 'catalog')
  }
  await openWebsite(page, name)
  await page.getByRole('heading', { name, exact: true }).waitFor()
  const button = (name) => page.getByRole('button', { name, exact: true })
  const launch = async (label, title) => {
    const link = page.getByRole('link', { name: label, exact: true })
    await link.waitFor({ timeout: 90000 })
    const [tab] = await Promise.all([context.waitForEvent('page'), link.click()])
    assert.notEqual(new URL(tab.url()).origin, new URL(url).origin)
    await tab.getByRole('heading', { name: title, exact: true }).waitFor()
    await tab.getByText(goal, { exact: true }).waitFor()
    await capture(tab, title === name ? 'shared' : 'draft')
    await tab.close()
  }
  await button('Prepare preview').click()
  await launch('Open preview in new tab', name)
  await page.getByText('Keep the workshop title.').waitFor()
  if (role === 'participant') {
    await capture(page, 'workshop')
    await button('Edit personal draft').click()
    await launch('Open personal draft in new tab', heading)
    await existingWebsite(page, 'Another workshop', 'A separate event.')
  } else {
    assert.equal(await button('New').count(), 0)
    assert.equal(await button('Edit personal draft').count(), 0)
  }
  console.log('PASS upgrade', role)
}
