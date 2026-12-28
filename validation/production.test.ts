import { execFileSync } from 'node:child_process'
import { test } from 'vitest'

test.skipIf(process.env.PRODUCTION_SMOKE !== '1')(
  'Editor publishes independent websites to local production and recovers after Pi restart',
  () => {
    execFileSync('sh', ['live.sh', '..'], {
      env: { ...process.env, CATALOG: '1', DRAFTS: '1', PUBLISH_FLOW: 'production' },
      stdio: 'inherit',
      timeout: 300000,
    })
  },
  310000,
)
