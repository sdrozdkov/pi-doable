import type { PersonId, WorkspaceId } from '@earendil-works/pi-roam/v1'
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
export function commitTree(author: PersonId | { session: WorkspaceId }) {
  const person = typeof author === 'string' ? author : `Pi session agent ${author.session}`
  const email = typeof author === 'string' ? memberEmail : 'agent@pi-roam.invalid'
  // Role-specific repository settings take precedence over user.name and user.email.
  return [
    '-c',
    `author.name=${person}`,
    '-c',
    `author.email=${email}`,
    '-c',
    `committer.name=${person}`,
    '-c',
    `committer.email=${email}`,
    'commit-tree',
  ]
}
