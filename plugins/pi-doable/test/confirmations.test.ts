import assert from 'node:assert/strict'
import { it } from 'node:test'
import { Confirmations } from '../confirmations.ts'

// Exercise capacity without building 129 candidate images at the operation seam.
it('keeps the latest 128 confirmations per queue, including replacements', () => {
  const publish = new Confirmations<{ candidate: string }>()
  const rollback = new Confirmations<{ scope: string }>()
  for (let i = 0; i < 128; i++) {
    publish.set(String(i), { candidate: 'draft' })
    rollback.set(String(i), { scope: 'site' })
  }
  publish.set('0', { candidate: 'updated' })
  assert.ok(publish.get('1'))
  publish.set('128', { candidate: 'new' })
  assert.equal(publish.get('1'), undefined)
  assert.equal(publish.get('0')?.candidate, 'updated')
  assert.ok(rollback.get('0'))
  rollback.set('128', { scope: 'other' })
  assert.equal(rollback.get('0'), undefined)
  assert.equal(rollback.get('1')?.scope, 'site')
})
