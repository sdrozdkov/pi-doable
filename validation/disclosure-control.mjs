// Sensitivity check for the native direct-entry assertion, not a host simulation.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { checkDisclosure } from './session-options.mjs'

const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN })
try {
  const page = await browser.newPage()
  await page.setContent(`<textarea></textarea><div data-composer-below>
    <section>
      <p>Current and future session readers and agents</p>
      <p>Writers may replace versions; access may outlast membership changes</p>
    </section>
    <button hidden>Preview</button><a hidden href="#">Website</a>
  </div>`)
  for (const [index, warning] of [/Session visibility/, /Retained history/].entries()) {
    const notice = page.locator('p').nth(index)
    await notice.evaluate(el => { el.hidden = true })
    await page.getByRole('textbox').waitFor()
    await notice.evaluate(el => { setTimeout(() => { el.hidden = false }, 500) })
    await assert.rejects(checkDisclosure(page), warning, `Accepted late warning ${warning}`)
    await notice.waitFor({ timeout: 2000 })
  }
  await checkDisclosure(page)
  for (const action of [page.locator('button'), page.locator('a')]) {
    await action.evaluate(el => { el.hidden = false })
    await assert.rejects(checkDisclosure(page), /Unexpected action below chat/)
    await action.evaluate(el => { el.hidden = true })
  }
} finally {
  await browser.close()
}
