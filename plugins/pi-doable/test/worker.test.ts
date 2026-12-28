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
      const discover = async (code: string) => {
        const call = fauxToolCall('codemode', { code })
        agent.respond([
          fauxAssistantMessage([call], { stopReason: 'toolUse' }),
          fauxAssistantMessage([fauxText('Done.')]),
        ])
        assert.equal((await agent.ask('List the catalog tools.', context)).status, 'done')
        const result = agent.results().at(-1)!
        assert.equal(result.isError, false)
        return result.text
      }
      // Large namespaces list bare names instead of full signatures.
      const listing = await discover('return await api("doable__sites__catalog")')
      assert.match(listing, /(?:^|__|[\s,])generate(?=[\s,(]|$)/)
      assert.doesNotMatch(listing, /(?:^|__|[\s,])(suggest|share_first|preview_draft|publish)(?=[\s,(]|$)/)
      const details = await discover('return await api("current", "generate", "creation_guidance", "suggest_hook", "suggest_edit")')
      const choice = await discover('return await api("designs")')
      assert.match(choice, /ambiguous/i)
      assert.match(choice, /explicit pin/i)
      const policy = await discover('return await describeNamespace("doable__sites__catalog")')
      assert.match(policy, /truncated/i)
      assert.match(policy, /Design System.*original files/i)
      assert.match(policy, /one-off.*unpinned/i)
      assert.match(details, /one website ID/)
      assert.match(details, /tools\.doable__sites__catalog__current\(/)
      assert.match(details, /tools\.doable__sites__catalog__generate\(/)
      assert.match(details, /tools\.doable__sites__catalog__creation_guidance\(/)
      assert.match(details, /tools\.doable__sites__catalog__suggest_hook\(/)
      assert.match(details, /tools\.doable__sites__catalog__suggest_edit\(/)
    } finally {
      await agent.close(context)
    }
  } finally {
    await server.close(context)
  }
})
