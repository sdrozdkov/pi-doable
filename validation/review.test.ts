import { execFileSync } from 'node:child_process'
import { test } from 'vitest'

test.skipIf(process.env.REVIEW_SMOKE !== '1')(
  'Viewer reviews a shared preview and Participant resolves feedback',
  () => {
    execFileSync('sh', ['live.sh', '..'], {
      env: { ...process.env, CATALOG: '1', REVIEW_FLOW: '1' },
      stdio: 'inherit',
      timeout: 300000,
    })
  },
  310000,
)
