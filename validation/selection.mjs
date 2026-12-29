import { checkDisclosure } from './session-options.mjs'
import assert from 'node:assert/strict'

export async function selection({editorPage: tab, current}) {
  await checkDisclosure(tab)
  const pane = tab.getByRole('region', {name: 'Website Edit'})
  await pane.waitFor()
  const before = await current()
  const heading = pane.getByRole('heading', {name: 'River Assembly', exact: true})
  // The before-contract path still performs the real old gesture on the real Widget.
  if (!(await heading.isVisible())) {
    const oldHeading = pane.frameLocator('[data-html-widgets-view] iframe').getByRole('heading', {name: 'River Assembly', exact: true})
    await oldHeading.click({position: {x: 8, y: 20}, timeout: 6000})
  } else await heading.click({position: {x: 8, y: 20}})
  const field = pane.getByRole('textbox', {name: 'Edit Hero · Heading', exact: true})
  await field.waitFor({timeout: 3000})
  assert.equal(await field.inputValue(), 'River Assembly')
  assert.ok(await field.evaluate(el => el.matches(':focus') && el.selectionStart < 5), 'Caret follows click on first word')
  assert.equal(await pane.getByRole('textbox', {name: 'Instruction for Pi'}).count(), 0)
  await field.fill('Should not be saved')
  await field.press('Escape')
  await field.waitFor({state: 'hidden'})
  assert.ok(await heading.evaluate(el => el.matches(':focus')))
  assert.equal((await current()).checkpoint, before.checkpoint)
  assert.equal(await tab.getByText('Should not be saved').count(), 0)
  console.log('PASS single-click inline caret, Escape discards without a Checkpoint or message')
}
