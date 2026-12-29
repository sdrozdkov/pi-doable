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
