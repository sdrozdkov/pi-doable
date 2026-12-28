import assert from 'node:assert/strict'
import { writeFile, unlink } from 'node:fs/promises'
import { Catalog } from '../plugins/pi-doable/contract.ts'

let phone
export async function discover({ sessionOf, page, role, url, member, server, ctx, workspace, thing, besideChat }) {
  await page.goto(url)
  const viewer = role === 'viewer'
  await page.getByText(viewer ? 'No shared websites yet.' : 'Create your first website', { exact: true }).waitFor()
  if (!viewer) await page.getByRole('button', { name: 'New website', exact: true }).waitFor()
  console.log('PASS empty catalog', role)
  if (viewer) { phone = page; return }
  // Temporarily disconnect only this synthetic server's repository.
  const repo = process.env.PI_DOABLE_REPO
  try {
    delete process.env.PI_DOABLE_REPO
    await page.getByRole('button', { name: 'Refresh', exact: true }).press('Enter')
    await page.getByRole('button', { name: 'Retry', exact: true }).waitFor()
    assert(await page.getByRole('button', { name: 'Retry', exact: true }).evaluate(el => el === document.activeElement))
    assert.equal(await page.getByText('Create your first website').count(), 0)
  } finally {
    process.env.PI_DOABLE_REPO = repo
  }
  await page.getByRole('button', { name: 'Retry', exact: true }).press('Enter')
  await page.getByText('Create your first website', { exact: true }).waitFor()
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--semantic-color-background-fill-primary', '#6143ac')
    document.documentElement.style.setProperty('--semantic-color-text-primary', '#112859')
  })
  const create = page.getByRole('button', { name: 'New website', exact: true })
  assert.equal(await create.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(97, 67, 172)')
  const brief = page.getByRole('button', { name: 'Create from brief', exact: true })
  const name = page.getByLabel('Website name')
  const goal = page.getByLabel('Campaign brief')
  await brief.press('Enter')
  await name.fill('Pier workshop')
  await goal.fill('Hands-on demo')
  async function leaveBrief(action) {
    let prompt = ''
    page.once('dialog', async dialog => {
      prompt = dialog.message()
      await dialog[action]()
    })
    await create.press('Enter')
    assert.match(prompt, /brief/i)
  }
  async function expectCleanBriefExit() {
    await create.press('Enter')
    await page.getByText('This draft is visible in this session, not in the shared catalog.').waitFor()
  }
  await leaveBrief('dismiss')
  assert.equal(await name.inputValue(), 'Pier workshop')
  assert.equal(await goal.inputValue(), 'Hands-on demo')
  await page.getByRole('button', { name: 'Cancel', exact: true }).press('Enter')
  await brief.press('Enter')
  assert.equal(await name.inputValue(), '')
  assert.equal(await goal.inputValue(), '')
  await page.getByRole('button', { name: 'Cancel', exact: true }).press('Enter')
  const editor = { principal: { kind: 'person', person: member.person, name: member.name } }
  await server.host.root(async c => {
    const sites = await c.get(Catalog.contract, { workspace, thing })
    await sites.create({ id: 'city', name: 'Studio', goal: 'Urban makers', brand: 'North' }, c)
    await sites.archiveWebsite({ id: 'city', version: '', action: 'confirmArchive' }, c)
  }, ctx, editor)
  await onlyArchived(page, phone)
  // Block access to both routes in this disposable, never-published project.
  // Exclusive creation protects any existing deployment directory.
  const directory = repo + '.staging'
  await writeFile(directory, '', { flag: 'wx' })
  try {
    await phone.reload()
    const city = button(phone, 'Open Studio · city')
    for (const view of ['Grid', 'List']) {
      await button(phone, view).click()
      await city.getByText(/Shared /).waitFor()
      const summary = await city.innerText()
      assert.doesNotMatch(summary, /Not published|no route/i)
      assert.match(summary, /Staging: route unknown · Production: route unknown \(unconfigured\)/)
    }
    console.log('PASS failed route observations in Viewer Grid and List')
  } finally {
    await unlink(directory)
  }
  await phone.reload()
  await button(phone, 'Open Studio · city').waitFor()
  const citySession = await server.host.root(async c => {
    const sites = await c.get(Catalog.contract, { workspace, thing })
    await sites.create({ id: 'rural', name: 'Studio', goal: 'Country makers', brand: 'South' }, c)
    const id = 'city'
    const session = await sites.startSession({ id }, c)
    const drafts = await c.get(Catalog.contract, { workspace: session, thing })
    const draft = await drafts.draft({ id }, c)
    const saved = await drafts.saveDraft({ id, version: draft.version, copy: { ...draft.copy, heading: 'Private title' } }, c)
    assert.deepEqual(await drafts.thumbnail({ id, revision: saved.version }, c), {})
    return session
  }, ctx, editor)
  for (const tab of [page, phone]) {
    const button = name => tab.getByRole('button', { name, exact: true })
    await button('Refresh').click()
    await button('Open Studio · city').waitFor()
    await button('Open Studio · rural').waitFor()
    assert.equal(await button('Edit personal draft').count(), 0)
    const city = button('Open Studio · city')
    if (tab === page) assert.equal(await city.evaluate(el => getComputedStyle(el).color), 'rgb(17, 40, 89)')
    const checkSummary = async () => {
      await city.getByText(/Staging: no route · Production: no route \(unconfigured\)/).waitFor()
      await city.focus()
      const cdp = await tab.context().newCDPSession(tab)
      const { nodes } = await cdp.send('Accessibility.getFullAXTree')
      await cdp.detach()
      const tile = nodes.find(node => node.role.value === 'button' && node.name.value === 'Open Studio · city')
      assert.match(tile.description?.value ?? '', /North.*Shared \d.*Staging: no route · Production: no route \(unconfigured\)/)
    }
    await checkSummary()
    const bounds = await city.boundingBox()
    assert(bounds.x >= 0 && bounds.x + bounds.width <= tab.viewportSize().width)
    const rural = await button('Open Studio · rural').boundingBox()
    if (tab === page) assert(rural.x > bounds.x && rural.y === bounds.y)
    else assert(rural.y > bounds.y && rural.x === bounds.x)
    assert(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    assert.match(await city.innerText(), /Shared/)
    async function capture(view) {
      if (process.env.REDESIGN_EVIDENCE !== '21') return
      const second = button('Open Studio · rural').locator('img')
      await second.waitFor({ timeout: 35000 })
      await second.evaluate(el => el.decode())
      await tab.screenshot({ path: `../evidence/21/${view}-${tab.viewportSize().width}.png` })
    }
    const image = city.locator('img')
    if (process.env.CAPTURE === '1') {
      await image.waitFor({ timeout: 35000 })
      const pixels = await image.evaluate(async el => {
        await el.decode()
        const canvas = document.createElement('canvas')
        canvas.width = 32
        canvas.height = 20
        const context = canvas.getContext('2d')
        context.drawImage(el, 0, 0, 32, 20)
        const colors = new Set(new Uint32Array(context.getImageData(0, 0, 32, 20).data.buffer))
        return { width: el.naturalWidth, height: el.naturalHeight, colors: colors.size }
      })
      assert(pixels.width === 512 && pixels.height === 320 && pixels.colors > 10)
      await capture('grid')
    } else await city.getByText('No screenshot').waitFor()
    const input = tab.getByLabel('Search websites')
    await city.press('Enter')
    await button('Switch website').press('Enter')
    const focusedItem = name => tab.getByRole('menuitem', { name }).and(tab.locator(':focus'))
    await focusedItem('Studio · rural').waitFor()
    await tab.keyboard.press('ArrowDown')
    await focusedItem('Search websites').waitFor()
    await tab.keyboard.press('Enter')
    await button('Grid').waitFor()
    assert(await input.evaluate(el => el === document.activeElement))
    await tab.keyboard.type('rural')
    assert.equal(await input.inputValue(), 'rural')
    await input.fill('STUDIO')
    await button('List').press('Space')
    assert.equal(await button('List').getAttribute('aria-pressed'), 'true')
    if (process.env.CAPTURE === '1') {
      await image.waitFor()
      assert.equal(await image.evaluate(async el => { await el.decode(); return el.naturalWidth }), 24)
      await capture('list')
    }
    await checkSummary()
    await input.fill(' NORTH ')
    assert.equal(await city.count(), 1)
    assert.equal(await button('Open Studio · rural').count(), 0)
    await input.fill('absent')
    await button('Clear search').press('Enter')
    assert(await input.evaluate(el => el === document.activeElement))
    await input.fill('cit')
    await button('Open Studio · city').press('Enter')
    await tab.getByText('Website sessions', { exact: true }).waitFor()
    await button('All websites').press('Enter')
    assert.equal(await input.inputValue(), 'cit')
    assert(await button('Open Studio · city').evaluate(el => el === document.activeElement))
    assert.equal(await button('List').getAttribute('aria-pressed'), 'true')
    const more = button('Actions for Studio · city')
    await more.press('Enter')
    await tab.getByRole('menuitem', { name: 'Comments and history' }).waitFor()
    await tab.keyboard.press('Escape')
    await tab.getByRole('menuitem', { name: 'Comments and history' }).waitFor({ state: 'hidden' })
    await more.press('Enter')
    await tab.getByRole('menuitem', { name: 'Comments and history' }).press('Enter')
    await tab.getByRole('textbox', { name: 'Comment' }).fill('Keep my note')
    await button('Switch website').click()
    await tab.getByRole('menuitem', { name: 'All websites' }).waitFor()
    assert.equal(await tab.getByRole('menuitem', { name: 'New website' }).count(), tab === page ? 1 : 0)
    await tab.getByRole('menuitem', { name: 'Studio · rural' }).click()
    if (tab === page) {
      await button('Switch website').press('Enter')
      let warning = ''
      tab.once('dialog', async dialog => {
        warning = dialog.message()
        await dialog.dismiss()
      })
      await tab.getByRole('menuitem', { name: 'New website' }).press('Enter')
      assert.match(warning, /unsent comment/i)
    }
    await button('Switch website').click()
    await tab.getByRole('menuitem', { name: 'Studio · city' }).click()
    assert.equal(await tab.getByRole('textbox', { name: 'Comment' }).inputValue(), 'Keep my note')
    if (tab === page) assert.equal(await tab.getByText('Website idea', { exact: true }).count(), 0)
    await button('Staging releases').click()
    await tab.getByText('No releases recorded.').waitFor()
    if (tab === page) {
      await tab.getByRole('textbox', { name: 'Comment' }).fill('')
      await button('Switch website').press('Enter')
      await tab.getByRole('menuitem', { name: 'New website' }).press('Enter')
      await tab.getByText('This draft is visible in this session, not in the shared catalog.').waitFor()
      assert.equal(await tab.getByText('Website idea', { exact: true }).count(), 1)
    }
    console.log('PASS search, list and return', tab.viewportSize())
  }
  await page.goto(url)
  await brief.press('Enter')
  await name.fill('Workshop')
  await leaveBrief('accept')
  await page.getByText('This draft is visible in this session, not in the shared catalog.').waitFor()
  await page.goto(url)
  await brief.press('Enter')
  assert.equal(await name.inputValue(), '')
  const design = page.getByLabel('Design system version')
  const initialPin = await design.inputValue()
  await design.selectOption('cove@1.0.0')
  await leaveBrief('dismiss')
  assert.equal(await design.inputValue(), 'cove@1.0.0')
  await design.selectOption(initialPin)
  await expectCleanBriefExit()
  console.log('PASS leave brief: changed and reverted design pin')
  await page.goto(url)
  await brief.press('Enter')
  const brand = page.getByLabel('Brand')
  await brand.fill('Bay')
  await design.selectOption('cove@1.0.0')
  await design.selectOption(initialPin)
  assert.equal(await brand.inputValue(), 'Bay')
  await leaveBrief('dismiss')
  assert.equal(await brand.inputValue(), 'Bay')
  await brand.fill('')
  await expectCleanBriefExit()
  console.log('PASS custom Brand survives design change and guards exit until cleared')
  await page.goto(url)
  await brief.press('Enter')
  await goal.fill('Temporary')
  await goal.fill('')
  await expectCleanBriefExit()
  console.log('PASS leave brief: dismiss, Cancel, confirm')
  await rename(page, phone, url, besideChat(citySession))
  await archive(page, phone, url, server, ctx, workspace, thing, editor, sessionOf)
}

const button = (tab, name) => tab.getByRole('button', { name, exact: true })
const menu = (tab, name) => tab.getByRole('menuitem', { name, exact: true })

async function archivedMenu(tab, actions, role) {
  await button(tab, 'Archived websites').click()
  await button(tab, actions).click()
  await menu(tab, 'Website sessions').waitFor()
  const restore = menu(tab, 'Restore website')
  if (role === 'viewer') assert.equal(await restore.count(), 0)
  return restore
}

async function lifecycleShot(tab, state) {
  if (process.env.REDESIGN_EVIDENCE === '22') {
    if (state === 'archived') await tab.waitForTimeout(400) // Allow the native menu to fade in before capture.
    await tab.screenshot({ path: `../evidence/22/${state}-${tab.viewportSize().width}.png` })
  }
}

async function rename(page, phone, url, split) {
  for (const tab of [phone, page]) {
    if (tab === page) {
      await tab.goto(split)
      await button(tab, 'Website: Studio · city').waitFor()
    } else await tab.reload()
    await button(tab, 'Actions for Studio · city').click()
    const rename = menu(tab, 'Rename')
    if (tab === phone) {
      assert.equal(await rename.count(), 0)
      await tab.keyboard.press('Escape')
      continue
    }
    const stale = await page.context().newPage()
    await stale.goto(url)
    await stale.getByRole('button', { name: 'Actions for Studio · city' }).waitFor()
    await rename.press('Enter')
    await tab.getByLabel('Display name').fill('Downtown')
    await tab.getByRole('button', { name: 'Save name' }).click()
    await tab.getByRole('button', { name: 'Open Downtown · city' }).waitFor()
    await button(tab, 'Website: Studio · city').waitFor({ state: 'hidden', timeout: 3000 })
    await button(tab, 'Website: Downtown · city').waitFor()
    await lifecycleShot(tab, 'renamed')
    console.log('PASS rename updates mounted composer beside Catalog')
    await stale.getByRole('button', { name: 'Actions for Studio · city' }).click()
    stale.once('dialog', dialog => dialog.accept())
    await stale.getByRole('menuitem', { name: 'Archive website' }).click()
    await stale.getByText(/Website changed.*Refresh/).waitFor()
    await lifecycleShot(stale, 'stale')
    await stale.close()
    await tab.goto(url)
    await tab.reload()
    await tab.getByRole('button', { name: 'Open Downtown · city' }).click()
    await tab.getByText('Website sessions', { exact: true }).click()
    await tab.getByRole('button', { name: 'Studio', exact: true }).waitFor()
    await lifecycleShot(tab, 'session')
    console.log('PASS renamed website retains session title after reload')
  }
}

async function archive(page, phone, url, server, ctx, workspace, thing, editor, sessionOf) {
  const [own, sibling] = await server.host.root(async c => {
    const sites = await c.get(Catalog.contract, { workspace, thing })
    const { session } = (await sites.websiteSessions(c)).find(row => row.id === 'city')
    return [session, await sites.startSession({ id: 'rural' }, c)]
  }, ctx, editor)
  const worker = (session, run) => server.host.root(async c => {
    const sites = await c.get(Catalog.contract, { workspace: session, thing })
    return run(sites, c)
  }, ctx, { principal: { kind: 'worker', session: sessionOf(session) } })
  for (const session of [own, sibling]) await worker(session, async (sites, c) => {
    await assert.rejects(sites.guidance(c), { code: 'forbidden' })
    await sites.select({ id: 'city' }, c)
    await sites.guidance(c)
  })
  const actions = 'Actions for Downtown · city'
  await button(page, 'All websites').click()
  for (const accept of [false, true]) {
    await button(page, actions).click()
    let message
    page.once('dialog', async dialog => {
      message = dialog.message()
      await (accept ? dialog.accept() : dialog.dismiss())
    })
    await menu(page, 'Archive website').press('Enter')
    assert.match(message, /Downtown.*city.*remain live/i)
  }
  await button(page, actions).waitFor({ state: 'hidden' })
  await worker(sibling, async (sites, c) => {
    assert.equal(await sites.focus(c), 'rural')
    await assert.rejects(sites.guidance(c), { code: 'forbidden' })
  })
  await worker(own, async (sites, c) => {
    assert.equal(await sites.focus(c), 'city')
    await sites.guidance(c)
  })
  console.log('PASS archived guidance only for explicitly selected bound website, not sibling')
  for (const tab of [phone, page]) {
    await tab.reload()
    await button(tab, 'Open Studio · rural').waitFor()
    assert.equal(await button(tab, actions).count(), 0)
    await tab.getByLabel('Search websites').fill('city')
    await tab.getByText('No matching websites.').waitFor()
  }
  await archivedMenu(phone, actions, 'viewer')
  await lifecycleShot(phone, 'archived')
  await menu(phone, 'Preview and releases').click()
  await button(phone, 'Staging releases').click()
  await phone.getByText('No releases recorded.').waitFor()
  const restore = await archivedMenu(page, actions, 'editor')
  await lifecycleShot(page, 'archived')
  await server.host.root(async c => {
    const sites = await c.get(Catalog.contract, { workspace, thing })
    const { session } = (await sites.websiteSessions(c)).find(row => row.id === 'city')
    assert.equal(session, own)
    const other = await c.get(Catalog.contract, { workspace: sibling, thing })
    assert.equal((await other.sessionInfo(c)).selected, undefined)
    const drafts = await c.get(Catalog.contract, { workspace: session, thing })
    assert.equal((await drafts.sessionInfo(c)).name, 'Downtown')
    assert.equal((await drafts.draft({ id: 'city' }, c)).copy.heading, 'Private title')
  }, ctx, editor)
  await restore.click()
  await button(page, 'Archived websites').waitFor({ state: 'hidden' })
  await button(page, 'Open Downtown · city').waitFor()
  await page.goto(url)
  await page.reload()
  await button(page, 'Open Downtown · city').waitFor()
  await lifecycleShot(page, 'restored')
  console.log('PASS cancel, archive, reload, archived Viewer history, saved session draft and restore')
}

async function onlyArchived(page, phone) {
  const states = await Promise.all([phone, page].map(async tab => {
    await button(tab, 'Refresh').click()
    await button(tab, 'Archived websites').waitFor()
    return tab.getByText(/No shared websites yet|Create your first website|No active websites/).innerText()
  }))
  assert.deepEqual(states, ['No active websites. See Archived websites.', 'No active websites. See Archived websites.'])
  const actions = 'Actions for Studio · city'
  await archivedMenu(phone, actions, 'viewer')
  const restore = await archivedMenu(page, actions, 'editor')
  await restore.click()
  await button(page, 'Open Studio · city').waitFor()
  await phone.reload()
  await button(phone, 'Open Studio · city').waitFor()
  console.log('PASS only archived website and recovery for Viewer and Editor')
}
