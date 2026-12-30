import { execFile } from 'node:child_process'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { pluginFile } from '@earendil-works/chord/plugins'
import { checkValue, type Static } from '@earendil-works/pi-roam/v1'
import { VisualReport } from './contract.ts'

type Report = Static<typeof VisualReport>
export const blockedCheck = (issue: string): Report => ({ passed: false, issues: [issue], captures: [] })

// A child exiting zero is not enough. Partial runs, unrelated routes, or
// missing screenshots must never become successful verification receipts.
export function checkedReport(paths: string[], value: unknown): Report {
  if (checkValue(VisualReport, value)) throw Error('Invalid browser result')
  const report = value as Report
  const expected = new Set(paths.flatMap(path => [1440,390].map(width => `${path}:${width}`)))
  for (const capture of report.captures) {
    if (!expected.delete(`${capture.route}:${capture.width}`)) throw Error('Unexpected browser capture')
    if (!capture.images.length || !capture.checks.length) report.passed = false
  }
  if (expected.size || report.issues.length) report.passed = false
  if (!report.passed && !report.issues.length) report.issues.push('Incomplete browser evidence. Retry verification.')
  return report
}

// A broken import/context can prevent the canvas ever appearing. Even then
// mark the checkpoint for independent review. A fallback is not 3D evidence.
export function checkModels(app: string, report: Report) {
  const views = report.captures.filter(c => c.checks.includes('WebGL model rendered'))
  const usesModels = /["'`](?:three(?:\/[^"'`]*)?|\.\/model-viewer(?:\.tsx)?|webgl2?)["'`]/.test(app)
  if (!usesModels && !views.length) return report
  const routes = new Set(views.map(c => c.route))
  if (report.passed && (!routes.size || views.length !== routes.size * 2)) {
    return { ...report, modelReview: true, passed: false,
      issues: ['Missing rendered WebGL evidence at desktop or phone width.'] }
  }
  return { ...report, modelReview: true }
}

// Only the private server-side relay grant goes over stdin. Nothing from
// the site's working directory is used to choose or configure the verifier.
export async function runVisualCheck(dir: string, route: { target: URL; authorization: string }, paths: string[], signal?: AbortSignal) {
  const cache = process.env.PLAYWRIGHT_BROWSERS_PATH || (process.platform === 'darwin'
    ? join(homedir(), 'Library', 'Caches', 'ms-playwright')
    : join(process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'ms-playwright'))
  const output = await new Promise<string>((resolve, reject) => {
    const child = execFile(process.execPath, [pluginFile('verify.mjs')], {
      cwd:dir, signal, timeout: 90_000, killSignal:'SIGKILL', maxBuffer: 1500000, encoding:'utf8',
      env: { PATH: process.env.PATH, HOME: dir, PLAYWRIGHT_BROWSERS_PATH: cache, PI_DOABLE_CHROME: process.env.PI_DOABLE_CHROME },
    }, (error, stdout) => error ? reject(Error('Browser unavailable')) : resolve(stdout))
    child.stdin!.on('error', () => reject(Error('Browser unavailable')))
    child.stdin!.end(JSON.stringify({ paths, target:route.target.href, authorization:route.authorization }))
  })
  return checkedReport(paths, JSON.parse(output))
}
