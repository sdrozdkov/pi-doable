import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

// Only for fresh disposable repositories.
export function dispose(repo: string) {
  const root = repo + '.staging'
  if (existsSync(root))
    for (const project of readdirSync(root)) {
      if (/^stage-[a-f0-9]{20}$/.test(project))
        execFileSync(
          'docker',
          ['compose', '-p', project, '--profile', 'gateway', 'down', '-t', '1'],
          { cwd: join(root, project), stdio: 'ignore' },
        )
    }
  const revisions = execFileSync('docker', ['images', 'doable-release', '--format', '{{.Tag}}'], {
    encoding: 'utf8',
  })
    .trim()
    .split('\n')
  for (const revision of revisions) {
    if (!/^[a-f0-9]{40}$/.test(revision)) continue
    try {
      execFileSync('git', ['cat-file', '-e', revision], { cwd: repo, stdio: 'ignore' })
    } catch {
      continue
    }
    execFileSync('docker', ['image', 'rm', 'doable-release:' + revision], { stdio: 'ignore' })
  }
}
