import { execFileSync } from 'node:child_process'
import { test } from 'vitest'

test.skipIf(process.env.INTEGRATION_SMOKE !== '1')(
  'Admin-reviewed webhooks and scoped preview operations',
  () => {
    execFileSync('sh', ['live.sh', '..'], {
      env: { ...process.env, CATALOG: '1', DRAFTS: '1', INTEGRATIONS: '1' },
      stdio: 'inherit',
      timeout: 180000,
    })
  },
  190000,
)
