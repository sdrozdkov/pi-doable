import assert from 'node:assert/strict'
import { it } from 'node:test'
import { BACKGROUND_CONTEXT as bg, uuidv7, type ThingId } from '@earendil-works/pi-roam/v1'
import { ids, Place } from '@earendil-works/pi-roam/v1/testing'
import { websiteFixture } from './website-fixture.ts'

it('refuses an Edit scene not bound to this Session draft, even for a Participant', async t => {
  const { k, project, creator, reader, thing } = await websiteFixture(t)
  const session = await k.things.makeWorkspace({
    workspace: project, name: 'Website session', kind: Place.name, input: {},
    by: { kind: 'plugin', plugin: ids.plugin('test.maker') },
  }, bg)
  const identity = {
    pane: uuidv7() as ThingId, widget: uuidv7() as ThingId, version: 1, checkpoint: 'a'.repeat(40),
  }
  await k.holding(creator, session, thing, async (ref, ctx) => {
    assert.ok(ref.editScene, 'Participant can invoke the authenticated Edit scene read')
    await assert.rejects(ref.editScene(identity, ctx), { code: 'forbidden' })
  })
  await k.holding(reader, session, thing, async ref => {
    assert.equal(ref.editScene, undefined, 'Viewer is not granted the contextual scene operation')
  })
})
