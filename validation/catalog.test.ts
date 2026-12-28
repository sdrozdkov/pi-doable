import { execFileSync } from 'node:child_process'
import { test } from 'vitest'

test.skipIf(process.env.CATALOG_SMOKE !== '1')(
  'Participant opens two existing websites; a Viewer discovers the shared preview from a fresh session',
  () => {
    execFileSync('sh', ['catalog.sh'], { stdio: 'inherit', timeout: 230000 })
  },
  240000,
)
