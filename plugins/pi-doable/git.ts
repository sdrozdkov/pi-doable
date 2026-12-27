import type { PersonId } from '@earendil-works/pi-roam/v1'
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

export const memberEmail = 'member@pi-roam.invalid'
export function commitTree(person: PersonId) {
  // Role-specific repository settings take precedence over user.name and user.email.
  return [
    '-c',
    `author.name=${person}`,
    '-c',
    `author.email=${memberEmail}`,
    '-c',
    `committer.name=${person}`,
    '-c',
    `committer.email=${memberEmail}`,
    'commit-tree',
  ]
}
