// Only for the synthetic rollback flow. Never copy these private backups into evidence.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const copy = (from, to) => cpSync(from, to, { recursive: true, verbatimSymlinks: true })

export function recoveryDrill(root, data) {
  const repo = join(root, 'sites.git')
  assert.equal(repo, process.env.PI_DOABLE_REPO)
  const stage = repo + '.staging'
  const older = join(root, 'older')
  const docker = (...args) =>
    execFileSync('docker', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  return {
    earlier: () => copy(data, older),
    recover(revisions) {
      const routes = ['garden-club', 'open-studio'].map((site) => {
        const path = join(stage, site + '.production.json')
        const live = JSON.parse(readFileSync(path, 'utf8'))
        assert.match(live.project, /^stage-[a-f0-9]{20}$/)
        const compose = (...args) =>
          docker(
            'compose',
            '-f',
            join(stage, live.project, 'compose.yaml'),
            '-p',
            live.project,
            '--profile',
            'gateway',
            ...args,
          )
        return { path, live, compose }
      })
      const tags = revisions.map((revision) => 'doable-release:' + revision)
      const ids = () => tags.map((tag) => docker('image', 'inspect', '--format', '{{.Id}}', tag))
      const expected = ids()
      const archive = join(root, 'images.tar')
      docker('image', 'save', '-o', archive, ...tags)
      const paths = [repo, repo + '.drafts', stage, data]
      for (const path of paths) copy(path, path + '.snapshot')
      for (const { compose } of routes) compose('down', '-t', '1')
      for (const tag of tags) {
        docker('image', 'rm', tag)
        assert.equal(docker('image', 'ls', '-q', tag), '')
      }
      for (const digest of expected)
        assert.throws(() => docker('image', 'inspect', '--format', '{{.Id}}', digest))
      for (const path of paths) renameSync(path, path + '.offline')
      for (const path of paths) copy(path === data ? older : path + '.snapshot', path)
      execFileSync('git', ['fsck', '--full'], { cwd: repo, stdio: 'ignore' })
      docker('image', 'load', '-i', archive)
      assert.deepEqual(ids(), expected)
      for (const { path, live, compose } of routes) {
        compose('up', '-d', '--no-build', 'relay')
        // Dynamic loopback ports need not survive a cold Compose recreation.
        live.address = compose('port', 'relay', '5174')
        assert.match(live.address, /^127\.0\.0\.1:\d+$/)
        writeFileSync(path, JSON.stringify(live))
        const container = compose('ps', '-q', 'site')
        assert.equal(docker('inspect', '--format', '{{.Image}}', container), live.artifact)
      }
      console.log('PASS: Git fsck, image save/remove/load IDs', expected.join(' '))
    },
    align() {
      renameSync(data, data + '.skew')
      copy(data + '.snapshot', data)
    },
  }
}
