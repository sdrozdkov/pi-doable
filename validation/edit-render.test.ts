import { expect, test } from 'vitest'
import { execFileSync } from 'node:child_process'

test.skipIf(process.env.EDIT_RENDER !== '1')(
  'static snapshots reproduce both isolated SSR routes after edits',
  () => {
    const report = execFileSync(process.execPath, ['edit-render.mjs'], {
      encoding: 'utf8',
      timeout: 150000,
    })
    console.log(report)
    expect(report).toContain('asset-heavy / over budget')
    expect(report).toContain('18 authenticated Preview comparisons')
  },
  160000,
)
