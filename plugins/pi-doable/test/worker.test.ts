import assert from 'node:assert/strict'
import { it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { BACKGROUND_CONTEXT as context } from '@earendil-works/pi-roam/v1'
import { TEST_MODEL_PROVIDER, testHarness, testServer } from '@earendil-works/pi-roam/v1/testing'
import { fauxAssistantMessage, fauxText, fauxToolCall } from '@earendil-works/pi-roam/v1/worker'

it('agents discover session generation and suggestions but no sharing or Preview tools', async () => {
  const root = fileURLToPath(new URL('../', import.meta.url))
  const server = await testServer({ plugins: [root, TEST_MODEL_PROVIDER] }, context)
  try {
    const agent = await testHarness(server, { plugins: [root] }, context)
    try {
      const call = fauxToolCall('codemode', { code: 'return await api("doable__sites__catalog")' })
      agent.respond([
        fauxAssistantMessage([call], { stopReason: 'toolUse' }),
        fauxAssistantMessage([fauxText('Done.')]),
      ])
      assert.equal((await agent.ask('List the catalog tools.', context)).status, 'done')
      const result = agent.results()[0]!
      assert.equal(result.isError, false)
      assert.match(result.text, /one website ID/)
      assert.match(result.text, /tools\.doable__sites__catalog__current\(/)
      assert.match(result.text, /tools\.doable__sites__catalog__generate\(/)
      assert.match(result.text, /tools\.doable__sites__catalog__creation_guidance\(/)
      assert.doesNotMatch(result.text, /tools\.doable__sites__catalog__(share_first|preview_draft|publish)\(/)
      assert.match(result.text, /tools\.doable__sites__catalog__suggest_hook\(/)
      assert.match(result.text, /tools\.doable__sites__catalog__suggest_edit\(/)
    } finally {
      await agent.close(context)
    }
  } finally {
    await server.close(context)
  }
})
