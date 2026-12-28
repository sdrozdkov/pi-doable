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
