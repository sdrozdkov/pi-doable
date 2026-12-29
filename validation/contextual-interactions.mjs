import assert from 'node:assert/strict'

// Supply three exposed targets in the current native Edit scene. Each
// block has a clear upper-left corner; the field is an actual text run.
export async function checkSelection(pane, text, first, second) {
  const prompt = pane.getByRole('dialog',{name:'Ask Pi'})
  const instruction = prompt.getByRole('textbox',{name:'Instruction for Pi'})
  const inline = pane.locator('textarea[data-inline-copy]')
  const corner = {position:{x:6,y:6}}
  const selected = async target => {
    await prompt.waitFor()
    assert.equal(await pane.locator('[data-edit-selected]').count(),1)
    assert.ok(await target.evaluate(el=>el.hasAttribute('data-edit-selected')))
    assert.equal(await instruction.inputValue(),'')
    assert.ok(await instruction.evaluate(el=>el.matches(':focus')))
    assert.ok(await prompt.getByRole('button',{name:'Send instruction to Pi'}).isDisabled())
  }
  const hover = async (target, options) => {
    await target.hover(options)
    assert.equal(await pane.locator('[data-edit-hover]').count(),1)
    assert.equal(await target.evaluate(el=>getComputedStyle(el).outlineStyle),'dashed')
  }
  // Start outside the targets: keyboard focus takes priority over hover.
  await pane.getByLabel('Page snapshot',{exact:true}).focus()
  await hover(text)
  await hover(first,corner)
  await first.click(corner)
  await selected(first)
  await instruction.fill('Do not send or transfer this')
  await second.dispatchEvent('click')
  assert.equal(await instruction.inputValue(),'Do not send or transfer this')
  await hover(second,corner)
  await second.click(corner)
  await selected(second)
  await instruction.fill('Do not copy into the field')
  const original = await text.textContent()
  await text.click()
  assert.equal(await inline.inputValue(),original)
  assert.equal(await prompt.count(),0)
  await first.click(corner)
  await selected(first)
  await text.click()
  await inline.fill('Keep my edits')
  await first.click(corner)
  assert.equal(await inline.inputValue(),'Keep my edits')
  assert.equal(await prompt.count(),0)
  await inline.press('Escape')
  assert.equal(await text.textContent(),original)
  await text.press('Alt+Enter')
  await instruction.press('Escape')
  assert.ok(await text.evaluate(el=>el.matches(':focus')))
  console.log('PASS native hover, trusted prompt replacement, inline switching and modified copy protection')
}

// Chromium touch emulation, not a script-generated (untrusted) DOM click.
export async function checkTouch(page, text, first) {
  const instruction = page.getByRole('textbox',{name:'Instruction for Pi'})
  const inline = page.locator('textarea[data-inline-copy]')
  const original = await text.textContent()
  await first.tap({position:{x:6,y:6}})
  await instruction.fill('Never send')
  await text.tap()
  assert.equal(await inline.inputValue(),original)
  await inline.press('Escape')
  await text.scrollIntoViewIfNeeded()
  const box = await text.boundingBox()
  const client = await page.context().newCDPSession(page)
  try {
    const point = {x:box.x+box.width/2,y:box.y+box.height/2}
    await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]})
    await instruction.waitFor({timeout:3000})
    await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    await page.getByRole('button',{name:'Dismiss prompt'}).tap()
    assert.equal(await inline.count(),0,'The release after a hold must not open the field')
    assert.ok(await text.evaluate(el=>el.matches(':focus')))
  } finally { await client.detach() }
  console.log('PASS touch prompt replacement, long press and focus restoration')
}
