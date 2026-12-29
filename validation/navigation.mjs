import assert from 'node:assert/strict'

// Chromium can reject a navigation to an empty HTTP error response.
// Require the actual 403, not just a failed navigation.
export async function expectForbidden(page, url, navigate) {
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.url() === url && r.request().isNavigationRequest()),
    navigate().catch((error) => {
      if (!error.message.includes('ERR_HTTP_RESPONSE_CODE_FAILURE')) throw error
    }),
  ])
  assert.equal(response.status(), 403)
}

// A fast load can finish before click/press returns. Observe the status
// before activation so the previous ready state cannot satisfy this check.
export async function refreshCatalog(page, activate) {
  const refresh = page.getByRole('button', { name: 'Refresh', exact: true, disabled: false })
  await refresh.waitFor()
  const load = await page.evaluateHandle(() => {
    let started = false
    const observer = new MutationObserver(() => {
      started = [...document.querySelectorAll('[role="status"]')]
        .some(status => status.textContent === 'Loading websites…')
      if (started) observer.disconnect()
    })
    observer.observe(document.body, { childList: true, subtree: true })
    return { started: () => started, stop: () => observer.disconnect() }
  })
  try {
    await activate(refresh)
    await page.waitForFunction(load => load.started(), load, { timeout: 5000 })
    await page.getByText('Loading websites…', { exact: true }).waitFor({ state: 'hidden' })
    assert(await refresh.isVisible(), 'Catalog refresh failed: expected enabled Refresh, not Retry')
  } finally {
    await load.evaluate(load => load.stop())
    await load.dispose()
  }
}

// Existing-project fixtures only. Production creation is exercised by the native
// chat, generation and Share first draft replays, not by these seed commits.
const people = new WeakMap()
export function fixtureActor(context, person) { people.set(context, person) }
export async function existingWebsite(page, name, goal, designSystem) {
  const { seedWebsite } = await import('../plugins/pi-doable/test/seed.ts')
  const person = people.get(page.context())
  assert(person && process.env.PI_DOABLE_REPO)
  await seedWebsite(process.env.PI_DOABLE_REPO, person, { name, goal, designSystem })
  await page.getByRole('button', { name: 'Refresh', exact: true }).click()
  await openWebsite(page, name)
  await page.getByRole('heading', { name, exact: true }).waitFor()
}

// Advance the page clocks after the native action starts, before the async
// result can arrive. Leave cleanup timers suspended until after the click.
export async function checkPreviewExpiry(prepare, link, scenario) {
  if (scenario === 'transit') await prepare.evaluate(() => {
    window.addEventListener('click', () => {
      const now = performance.now.bind(performance)
      performance.now = () => now() + 10_000
    }, { once: true })
  })
  await prepare.click()
  await link.waitFor({ timeout: 90000 })
  const cancelled = await link.evaluate((anchor, mode) => {
    const wall = Date.now
    const before = performance.now()
    if (mode === 'sleep') Date.now = () => wall() + 32_000
    else performance.now = () => before + (mode === 'transit' ? 22_000 : 32_000)
    try {
      return !anchor.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    } finally {
      delete performance.now
      Date.now = wall
    }
  }, scenario)
  console.log('Expired Preview click cancelled:', scenario, cancelled)
  assert(cancelled, 'Expired Preview must not navigate')
  await link.waitFor({ state: 'hidden' })
}

// Simulate waking before cleanup runs, using a real browser middle button.
export async function checkExpiredMiddleClick(prepare, link) {
  await prepare.click()
  await link.waitFor({ timeout: 90000 })
  const context = link.page().context()
  const tabs = context.pages().length
  const result = await link.evaluateHandle(anchor => {
    const now = Date.now
    Date.now = () => now() + 32_000
    let activation
    anchor.addEventListener('auxclick', event => { activation = event }, { once: true })
    return () => {
      Date.now = now
      return activation?.defaultPrevented
    }
  })
  await link.click({ button: 'middle' })
  const cancelled = await result.evaluate(finish => finish())
  await result.dispose()
  console.log('Expired Preview middle-click cancelled:', cancelled)
  assert(cancelled, 'Expired Preview middle-click must not navigate')
  await link.waitFor({ state: 'hidden' })
  assert.equal(context.pages().length, tabs)
}

export async function openWebsite(page, name) {
  const search = page.getByRole('searchbox', { name: 'Search websites' })
  await search.waitFor()
  const all = page.getByRole('button', { name: 'All websites', exact: true })
  if (await all.isVisible()) await all.click()
  await search.fill(name)
  await page.getByRole('button', { name: `Open ${name} · ` }).click()
}
