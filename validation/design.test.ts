import { execFileSync } from 'node:child_process'
import { test } from 'vitest'

test.skipIf(process.env.DESIGN_SMOKE !== '1')(
  'Editor publishes two designs, two websites preview a pin and one opts into an update',
  () =>
    execFileSync('sh', ['catalog.sh'], {
      stdio: 'inherit',
      env: { ...process.env, DESIGN_FLOW: '1' },
      timeout: 290000,
    }),
  300000,
)
