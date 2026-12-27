import { execFileSync } from 'node:child_process'
import { test } from 'vitest'

test.skipIf(process.env.DRAFT_SMOKE !== '1')(
  'Private concurrent session drafts, HMR, idle and restart',
  () => {
    execFileSync('sh', ['live.sh', '..'], {
      env: { ...process.env, CATALOG: '1', DRAFTS: '1' },
      stdio: 'inherit',
      timeout: 300000,
    })
  },
  310000,
)
