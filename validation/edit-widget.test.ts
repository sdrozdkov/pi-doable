import { expect, test } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test.skipIf(process.env.EDIT_WIDGET !== '1')(
  'shared session exposes a Participant’s widget to a Viewer: block private Edit',
  () => {
    if (!process.env.PI_ROAM_ROOT) throw Error('Set PI_ROAM_ROOT to the trusted installed package')
    const home = mkdtempSync(join(tmpdir(), 'widget-'))
    try {
      const report = execFileSync(process.execPath, ['edit-widget.mjs'], {
        env: {
          PATH: process.env.PATH,
          HOME: home,
          ROAM_ROOT: process.env.PI_ROAM_ROOT,
          CHROME_BIN: process.env.CHROME_BIN,
        },
        encoding: 'utf8',
        timeout: 80000,
      })
      console.log(report)
      expect(report).toContain('same agent read,source,write')
      expect(report).toContain('parallel agent none')
      expect(report).toContain('older completion replaced newer')
      expect(report).toContain('independent parallel update')
      expect(report).toContain('fixture assets decoded; refusal and failure stayed local')
      expect(report).toContain('creator after project removal read,write')
    } finally {
      rmSync(home, { recursive: true, force: true })
    }
  },
  90000,
)
