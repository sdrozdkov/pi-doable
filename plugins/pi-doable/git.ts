import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
export async function git(repo: string, args: string[], env = {}) {
  return (
    await promisify(execFile)('git', ['-c', 'core.hooksPath=/dev/null', ...args], {
      cwd: repo,
      env: { PATH: process.env.PATH, ...env },
      timeout: 15000,
    })
  ).stdout.trim()
}
