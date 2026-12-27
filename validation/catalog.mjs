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
  const create = page.getByRole('button', { name: 'New site' })
  if (role === 'participant') {
    for (const [name, goal] of [
      ['Field Notes', 'A monthly journal of quiet places and wild trails.'],
      ['Open Studio', 'Spend a Saturday learning to print, bind and share your own books.'],
    ]) {
      if (name === 'Field Notes') {
        await page.getByText(/Suggested in chat/).waitFor()
        assert.equal(await page.getByLabel('Site name').inputValue(), name)
        assert.equal(await page.getByLabel('Campaign brief').inputValue(), goal)
        await shot(page, 'brief')
      } else {
        await create.click()
        await page.getByLabel('Site name').fill(name)
        await page.getByLabel('Campaign brief').fill(goal)
      }
      await page.getByRole('button', { name: 'Create site' }).click()
      await page.getByRole('heading', { name }).waitFor()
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
    await page.getByRole('heading', { name: 'Open Studio' }).waitFor()
    await shot(page, 'catalog')
  }
  const name = width < 500 ? 'Field Notes' : 'Open Studio'
  await page.getByRole('searchbox').fill(name.slice(0, 4))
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
  assert.equal((await context.request.get(origin)).status(), 403)
  const [tab] = await Promise.all([context.waitForEvent('page'), open.click()])
  await tab.getByRole('heading', { name }).waitFor()
  await tab.waitForLoadState('networkidle')
  assert.equal(tab.url(), origin + '/')
  assert(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  const ssr = await context.request.get(origin)
  assert.match(ssr.headers()['x-robots-tag'], /noindex/)
  assert((await ssr.text()).includes(`>${name}</h1>`))
  await shot(tab, 'preview')
  await tab.getByRole('link', { name: 'Find out more' }).click()
  await tab.waitForURL(origin + '/details')
  await tab.getByRole('link', { name: 'Back to home' }).waitFor()
  assert.match(await (await context.request.get(origin + '/robots.txt')).text(), /Disallow: \//)
  assert.match(await (await context.request.get(origin + '/sitemap.xml')).text(), /<urlset/)
  console.log('PASS', role, width, name)
}
