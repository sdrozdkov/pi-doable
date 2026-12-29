import assert from 'node:assert/strict'

export async function removeSessionBinding(page) {
  await page.getByRole('button', { name: 'Edit personal draft', exact: true }).click()
  await page.getByText('Preview integrations', { exact: true }).click()
  const remove = page.getByRole('button', { name: 'Remove Client analytics' })
  await remove.waitFor()
  const scope = page.getByRole('combobox', { name: 'Integration draft' })
  assert.equal(await scope.count(), 1, 'no way to choose the Session binding')
  assert.equal(await scope.inputValue(), 'personal')
  await scope.selectOption({ label: 'Session draft' })
  await remove.click()
  await page.getByRole('button', { name: 'Bind Client analytics' }).waitFor()
  await scope.selectOption({ label: 'Personal draft' })
  await remove.waitFor()
}
