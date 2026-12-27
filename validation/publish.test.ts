import { execFileSync } from 'node:child_process'
import { test } from 'vitest'

test.skipIf(process.env.PUBLISH_SMOKE !== '1')(
  'Participant publishes a checked revision to local staging',
  () => {
    execFileSync('sh', ['live.sh', '..'], {
      env: { ...process.env, CATALOG: '1', DRAFTS: '1', PUBLISH_FLOW: '1' },
      stdio: 'inherit',
      timeout: 300000,
    })
  },
  310000,
)
