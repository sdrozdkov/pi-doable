import assert from 'node:assert/strict'
import { it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { BACKGROUND_CONTEXT } from '@earendil-works/pi-roam/v1'
import { ids, kindServer, Place } from '@earendil-works/pi-roam/v1/testing'
import { Preview } from '../contract.ts'
import server from '../server.ts'

it('only issues a shared starter launch to a person in the enabled project', async (t) => {
  for (const key in process.env) if (key.startsWith('PI_DOABLE_')) delete process.env[key]
  const k = await kindServer(
    { name: 'doable.sites', root: fileURLToPath(new URL('../', import.meta.url)), server },
    Preview,
    BACKGROUND_CONTEXT,
  )
  t.after(() => k.close())
  const project = await k.workspace(ids.session('team'))
  const session = await k.things.makeWorkspace(
    {
      workspace: project,
      name: 'Session',
      kind: Place.name,
      input: {},
      by: { kind: 'plugin', plugin: ids.plugin('test.maker') },
    },
    BACKGROUND_CONTEXT,
  )
  const other = await k.workspace(ids.session('elsewhere'))
  const reviewer = await k.person('Reviewer')
  const party = { kind: 'person', person: reviewer.person } as const
  await k.role(project, project, party, 'viewer')
  const thing = await k.thingIn(project)
  const wrong = await k.thingIn(other)
  await k.holding(reviewer, session, thing, async (ref, ctx) => {
    await assert.rejects(ref.launch!(ctx), { code: 'forbidden' })
  })
  Object.assign(process.env, {
    PI_DOABLE_PROJECT: project,
    PI_DOABLE_ORIGIN: 'https://preview.example.org',
    PI_DOABLE_PORT: '49287',
    PI_DOABLE_PI_ORIGIN: 'https://pi.example.net',
    PI_DOABLE_UPSTREAM: 'http://127.0.0.1:5174',
    PI_DOABLE_RELAY_KEY: 'f'.repeat(64),
  })
  await k.reload()
  const launch = () => k.holding(reviewer, session, thing, (ref, ctx) => ref.launch!(ctx))
  const ticket = await launch()
  assert.equal(ticket.origin, 'https://preview.example.org')
  assert.ok(ticket.code.length >= 32)
  const exchange = (code: string) =>
    fetch('http://127.0.0.1:49287/_preview/open', {
      method: 'POST',
      redirect: 'manual',
      body: new URLSearchParams({ code }),
      headers: { origin: 'https://pi.example.net' },
    })
  assert.equal((await exchange(ticket.code)).status, 303)
  await k.role(project, project, party, 'participant')
  const stale = await launch()
  await k.holding(reviewer, other, wrong, async (ref, ctx) => {
    await assert.rejects(ref.launch!(ctx))
  })
  await k.role(project, project, party, 'none')
  assert.equal((await exchange(stale.code)).status, 403)
  await assert.rejects(launch(), { code: 'forbidden' })
})
