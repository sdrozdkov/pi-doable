import { execFileSync } from 'node:child_process'
import { test } from 'vitest'

test.skipIf(process.env.BINDINGS_SMOKE !== '1')(
  'An unapproved second integration preserves live staging',
  () => {
    execFileSync('sh', ['live.sh', '..'], {
      env: { ...process.env, CATALOG: '1', DRAFTS: '1', PUBLISH_FLOW: 'bindings' },
      stdio: 'inherit',
      timeout: 300000,
    })
  },
  310000,
)
