import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { BACKGROUND_CONTEXT as context } from '@earendil-works/pi-roam/v1'
import { type TestHarness, type TestServer, owner, thingsStore, TEST_MODEL_PROVIDER, testHarness, testServer } from '@earendil-works/pi-roam/v1/testing'
import { fauxAssistantMessage, fauxText, fauxToolCall } from '@earendil-works/pi-roam/v1/worker'
import { Catalog } from '../contract.ts'

async function withWorker(run: (server: TestServer, agent: TestHarness) => Promise<void>) {
  const root = fileURLToPath(new URL('../', import.meta.url))
  const server = await testServer({ plugins: [root, TEST_MODEL_PROVIDER] }, context)
  try {
    const agent = await testHarness(server, { plugins: [root] }, context)
    try {
      await run(server, agent)
    } finally {
      await agent.close(context)
    }
  } finally {
    await server.close(context)
  }
}

async function query(agent: TestHarness, prompt: string, code: string) {
  agent.respond([
    fauxAssistantMessage([fauxToolCall('codemode', { code })], { stopReason: 'toolUse' }),
    fauxAssistantMessage([fauxText('Done.')]),
  ])
  assert.equal((await agent.ask(prompt, context)).status, 'done')
  const result = agent.results().at(-1)
  assert.ok(result, 'Expected a codemode result')
  assert.equal(result.isError, false, result.text)
  return result.text
}

it('agents discover session generation and suggestions but no sharing or Preview tools', async () => {
  await withWorker(async (_, agent) => {
    const discover = (code: string) => query(agent, 'List the catalog tools.', code)
    // Large namespaces list bare names instead of full signatures.
    const listing = await discover('return await api("doable__sites__catalog")')
    assert.match(listing, /(?:^|__|[\s,])generate(?=[\s,(]|$)/)
    assert.doesNotMatch(listing, /(?:^|__|[\s,])(suggest|share_first|preview_draft|publish)(?=[\s,(]|$)/)
    const details = await discover('return await api("current", "generate", "creation_guidance", "suggest_hook", "suggest_edit")')
    const generation = await discover('return await api("generate", "revise")')
    assert.match(generation, /source: /)
    assert.doesNotMatch(generation, /illustration:|sections:|composition:/)
    const choice = await discover('return await api("designs")')
    assert.match(choice, /ambiguous/i)
    assert.match(choice, /explicit pin/i)
    const policy = await discover('return await describeNamespace("doable__sites__catalog")')
    assert.match(policy, /Leave routine visibility and retention notices to the UI/)
    assert.match(policy, /call frontend_design/)
    const skill = await discover('return (await tools.doable__sites__catalog__frontend_design({})).skill')
    assert.ok(skill.includes(readFileSync('skills/frontend-design/SKILL.md', 'utf8').trim()))
    assert.match(policy, /truncated/i)
    assert.match(policy, /Design System.*original files/i)
    assert.match(policy, /one-off.*unpinned/i)
    assert.match(details, /one website ID/)
    assert.match(details, /tools\.doable__sites__catalog__current\(/)
    assert.match(details, /tools\.doable__sites__catalog__generate\(/)
    assert.match(details, /tools\.doable__sites__catalog__creation_guidance\(/)
    assert.match(details, /tools\.doable__sites__catalog__suggest_hook\(/)
    assert.match(details, /tools\.doable__sites__catalog__suggest_edit\(/)
  })
})

it('finds every version by Brand including @, preferring exact pins over Brand names', async () => {
  await withWorker(async (server, agent) => {
    const workspace = agent.workspace
    const store = await thingsStore(server.host, context)
    const principal = await owner(server, context)
    const by = { kind: 'person' as const, person: principal.person }
    const repo = join(server.home, 'designs')
    execFileSync('git', ['init', '-q', repo])
    Object.assign(process.env, { PI_DOABLE_PROJECT: workspace, PI_DOABLE_REPO: repo })
    const thing = await store.make({ workspace, kind: Catalog.name, name: 'Websites', input: {}, by }, context)
    const sample = JSON.parse(readFileSync('../../validation/fixtures/cove.json', 'utf8'))
    await server.host.root(async c => {
      const ref = await c.get(Catalog.contract, { workspace, thing })
      for (const [pin, brand] of [
        ['studio@1.0.0', 'Studio@Home'],
        ['studio@2.0.0', 'Studio@Home'],
        ['other@1.0.0', 'studio@1.0.0'],
      ]) {
        const source = JSON.stringify({ ...sample, pin, brand })
        await ref.publishDesign!({ reviewedRights: true, source }, c)
      }
    }, context, { principal })
    const code = `const catalog = ${JSON.stringify(thing)}
      const lookup = async query => (await tools.doable__sites__catalog__designs({catalog, query})).map(d => d.pin).sort()
      return JSON.stringify([await lookup('Studio@Home'), await lookup('studio@1.0.0')])`
    const text = await query(agent, 'Find published versions.', code)
    assert.ok(text.includes('[["studio@1.0.0","studio@2.0.0"],["studio@1.0.0"]]'), text)
  })
})
