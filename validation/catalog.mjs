import { createWebsite, expectForbidden } from './navigation.mjs'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { mkdirSync } from 'node:fs'

export async function catalogFlow({ page, context, width, pi, path, origin, role }) {
  const shot = async (tab, label) => {
    if (!process.env.EVIDENCE) return
    mkdirSync(resolve('../evidence/2'), { recursive: true })
    await tab.screenshot({ path: resolve(`../evidence/2/${label}-${width}.png`) })
  }
  page.setDefaultTimeout(12000)
  await page.goto(pi + path)
  const heading = page.getByRole('heading', { level: 1, name: 'Websites', exact: true })
  await heading.waitFor()
  const checkWidth = async (control) => {
    await control.waitFor()
    const box = await control.boundingBox()
    assert(box && box.width > 0 && box.x >= 0 && box.x + box.width <= width)
    console.log('Catalog viewport', width, 'control width', box.width)
  }
  const create = page.getByRole('button', { name: 'New website' })
  if (role === 'participant') {
    for (const [name, goal] of [
      ['Field Notes', 'A monthly journal of quiet places and wild trails.'],
      ['Open Studio', 'Spend a Saturday learning to print, bind and share your own books.'],
    ]) {
      if (name === 'Field Notes') {
        await page.getByText(/Suggested in chat/).waitFor()
        assert.equal(await page.getByLabel('Website name').inputValue(), name)
        assert.equal(await page.getByLabel('Campaign brief').inputValue(), goal)
        await page.getByLabel('Call to action').fill('   ')
        await checkWidth(page.getByLabel('Website name'))
        await shot(page, 'brief')
        await page.getByRole('button', { name: 'Create website' }).click()
        await page.getByRole('heading', { name }).waitFor()
      } else {
        await createWebsite(page, name, goal)
      }
    }
    await page
      .getByText(/unverified/)
      .first()
      .waitFor()
    await shot(page, 'catalog')
  } else {
    await page.waitForFunction(
      () => document.querySelector('input[type=search]')?.value === 'open-studio',
    )
    assert.equal(await create.count(), 0)
    const count = await page.getByRole('button', { name: 'Prepare preview' }).count()
    console.log('Focused website count', count)
    assert.equal(count, 1)
    await page.getByRole('heading', { name: 'Open Studio' }).waitFor()
    await shot(page, 'catalog')
  }
  const name = width < 500 ? 'Field Notes' : 'Open Studio'
  const search = page.getByRole('searchbox', { name: 'Search websites' })
  await checkWidth(search)
  await search.fill(name)
  const prepare = page.getByRole('button', { name: 'Prepare preview' })
  await prepare.click()
  const open = page.getByRole('link', { name: 'Open preview in new tab' })
  await Promise.race([
    open.waitFor({ timeout: 90000 }),
    page
      .getByText(/Preview unavailable/)
      .waitFor({ timeout: 90000 })
      .then(() => {
        throw Error('Preview denied')
      }),
  ])
  assert(await page.getByText(/^Preview shared revision · [a-f0-9]{8}$/).isVisible(), 'Identify the prepared Shared revision')
  if (role === 'participant') {
    // Simulate a suspended tab receiving the click before its cleanup timer.
    const cancelled = await open.evaluate((link) => {
      const before = performance.now()
      performance.now = () => before + 31_000
      try {
        return !link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
      } finally {
        delete performance.now
      }
    })
    assert(cancelled, 'Expired Shared preview must not navigate')
    await prepare.click()
    await open.waitFor()
    console.log('PASS expired Shared link cancelled and prepared again')
  }
  const parent = new URL(origin).host
  origin = new URL(await open.getAttribute('href')).origin
  assert(origin.endsWith('.' + parent))
  const probe = await context.newPage()
  await expectForbidden(probe, origin + '/', () => probe.goto(origin))
  await probe.close()
  const [tab] = await Promise.all([context.waitForEvent('page'), open.click()])
  await tab.getByRole('heading', { name }).waitFor()
  await tab.waitForLoadState('networkidle')
  assert.equal(tab.url(), origin + '/')
  assert(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  const ssr = await tab.reload()
  assert.match(ssr.headers()['x-robots-tag'], /noindex/)
  assert((await ssr.text()).includes(`>${name}</h1>`))
  await shot(tab, 'preview')
  const action = tab.getByRole('link', { name: 'Find out more' })
  console.log('Named action links', await action.count())
  assert.equal(await action.count(), 1)
  await action.click()
  await tab.waitForURL(origin + '/details')
  await tab.getByRole('link', { name: 'Back to home' }).waitFor()
  const read = (path) => tab.evaluate(async (path) => (await fetch(path)).text(), path)
  assert.match(await read('/robots.txt'), /Disallow: \//)
  assert.match(await read('/sitemap.xml'), /<urlset/)
  if (role === 'viewer') {
    await page.getByRole('searchbox', { name: 'Search websites' }).fill('Field Notes')
    await prepare.click()
    await open.waitFor({ timeout: 90000 })
    const [other] = await Promise.all([context.waitForEvent('page'), open.click()])
    await other.getByRole('heading', { name: 'Field Notes' }).waitFor()
    await tab.reload()
    await tab.getByRole('link', { name: 'Back to home' }).click()
    await tab.getByRole('heading', { name, exact: true }).waitFor()
    await other.reload()
    await other.getByRole('link', { name: 'Find out more' }).click()
    await other.getByRole('link', { name: 'Back to home' }).click()
    await other.getByRole('heading', { name: 'Field Notes' }).waitFor()
  }
  console.log('PASS', role, width, name)
  return tab
}
