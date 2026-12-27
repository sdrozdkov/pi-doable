import { execFileSync } from 'node:child_process'
import { test } from 'vitest'

test.skipIf(process.env.ROLLBACK_SMOKE !== '1')(
  'Editor rolls back local production by digest and Viewer verifies history after restart',
  () => {
    execFileSync('sh', ['live.sh', '..'], {
      env: { ...process.env, CATALOG: '1', DRAFTS: '1', PUBLISH_FLOW: 'rollback' },
      stdio: 'inherit',
      timeout: 300000,
    })
  },
  310000,
)
