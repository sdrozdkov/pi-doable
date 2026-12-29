import assert from 'node:assert/strict'
import { it } from 'node:test'
import { BACKGROUND_CONTEXT as context, uuidv7, type ThingId } from '@earendil-works/pi-roam/v1'
import { ids, Place } from '@earendil-works/pi-roam/v1/testing'
import { websiteFixture } from './website-fixture.ts'

it('contextual Edit actions require a person and cannot grant authority in an unbound Session', async t => {
  const { k, project, creator, reader, thing } = await websiteFixture(t)
  const workspace = await k.things.makeWorkspace({ workspace: project, kind: Place.name,
    name: 'Unbound Website session', input: {}, by: { kind: 'plugin', plugin: ids.plugin('test.maker') } }, context)
  const selector = { identity: { pane: uuidv7() as ThingId, widget: uuidv7() as ThingId, checkpoint: 'a'.repeat(40), version: 1 },
    purpose: 'text' as const, route: '/', key: 'heading' }
  await k.holding(creator, workspace, thing, async (ref, c) => {
    assert.equal(typeof ref.openEditTarget, 'function')
    await assert.rejects(ref.openEditTarget!(selector, c), { code: 'forbidden' })
  })
  for (const { who, where } of [
    { who: reader, where: workspace },
    { who: { kind: 'worker' as const, session: ids.session('team') }, where: project },
  ]) {
    await k.holding(who, where, thing, async ref => {
      assert.equal(typeof ref.sessionInfo, 'function')
      assert.equal(ref.openEditTarget, undefined)
      assert.equal(ref.commitEditText, undefined)
      assert.equal(ref.submitEditPrompt, undefined)
    })
  }
})
