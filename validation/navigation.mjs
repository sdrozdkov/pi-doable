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

export async function createWebsite(page, name, brief) {
  await page.getByRole('button', { name: 'Create from brief', exact: true }).click()
  await page.getByLabel('Website name').fill(name)
  await page.getByLabel('Campaign brief').fill(brief)
  await page.getByRole('button', { name: 'Create website', exact: true }).click()
  await page.getByRole('heading', { name, exact: true }).waitFor()
}
