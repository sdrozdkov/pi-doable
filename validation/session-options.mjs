import assert from 'node:assert/strict'

export async function sidebar(page) {
  const rail = page.getByRole('navigation', { name:'Websites in Team' })
  if (page.viewportSize().width < 500 && !await rail.isVisible())
    await page.getByRole('button',{name:'Projects and sessions',exact:true}).click()
  await rail.waitFor({timeout:5000})
  return rail
}

export async function options(page) {
  const rail = await sidebar(page)
  const toggle = rail.getByText(/^Session draft · Preview/)
  await toggle.waitFor({timeout:5000})
  if (!await toggle.evaluate(el=>el.parentElement.open)) await (page.viewportSize().width < 500 ? toggle.tap() : toggle.click())
  await rail.getByText(/Session draft by Pi:/).waitFor({timeout:3000})
  assert.equal(await rail.getByRole('button',{name:'Review selection'}).count(),0)
  return rail
}

// Check the entire native below-input slot, including sibling contributions.
export async function checkDisclosure(page) {
  const below = page.locator('[data-composer-below]')
  await below.getByText(/Current and future session readers and agents/).waitFor({timeout:5000})
  await below.getByText(/writers may replace.*membership changes/i).waitFor({timeout:5000})
  assert.equal(await below.getByRole('button').or(below.getByRole('link')).count(), 0,
    'Unexpected action below chat')
}

export async function dismissSidebar(page) {
  await page.keyboard.press('Escape')
  // The phone drawer can still look visible on its way off screen.
  await page.getByRole('navigation', { name:'Websites in Team' }).waitFor({state:'hidden', timeout:5000})
}
