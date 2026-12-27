import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { it, type TestContext } from 'node:test'
import { siteFixture } from './site-fixture.ts'

async function workspace(t: TestContext) {
  const { repo, git, k, project, creator, thing } = await siteFixture(t)
  const create = (name: string) =>
    k.holding(creator, project, thing, (ref, c) =>
      ref.create!({ name, goal: 'A weekend for local makers' }, c),
    )
  await create('Studio')
  return { repo, git, create }
}

it('creating sites commits a pnpm workspace and Turbo graph without rewriting earlier sites', async (t) => {
  const { git, create } = await workspace(t)
  const files = git('ls-tree', '--name-only', 'HEAD').toString().split('\n')
  for (const file of ['pnpm-workspace.yaml', 'turbo.json', 'package.json', 'pnpm-lock.yaml']) {
    assert(files.includes(file), `missing ${file} after creating Studio`)
  }
  const studio = git('rev-parse', 'HEAD:sites/studio')
  await create('Field')
  assert.deepEqual(git('rev-parse', 'HEAD:sites/studio'), studio)
  const lock = git('show', 'HEAD:pnpm-lock.yaml').toString()
  assert.match(lock, /  sites\/field:/)
  assert.match(lock, /  sites\/studio:/)
})

it('creation cannot overwrite a modified shared package', async (t) => {
  const { repo, git, create } = await workspace(t)
  git('reset', '--hard', 'HEAD')
  writeFileSync(join(repo, 'packages/design/tokens.css'), '/* custom */')
  git('-c', 'user.name=Demo', '-c', 'user.email=test@example.org', 'commit', '-am', 'custom')
  const before = git('rev-parse', 'HEAD')
  await assert.rejects(create('Field'))
  assert.deepEqual(git('rev-parse', 'HEAD'), before)
})

it('a frozen checkout verifies snapshots, builds one site at a time and supports standalone builds', {
  skip: process.env.WORKSPACE_SMOKE !== '1',
}, async (t) => {
  const { repo, git, create } = await workspace(t)
  await create('Field')
  git('reset', '--hard', 'HEAD')
  const isolated = mkdtempSync(join(tmpdir(), 'standalone-'))
  t.after(() => rmSync(isolated, { recursive: true, force: true }))
  cpSync(join(repo, 'sites/studio'), isolated, { recursive: true })
  const pnpm = (cwd: string, ...args: string[]) =>
    execFileSync('pnpm', args, {
      cwd,
      stdio: 'inherit',
      env: { PATH: process.env.PATH, HOME: process.env.HOME, TURBO_TELEMETRY_DISABLED: '1' },
      timeout: 120000,
    })
  pnpm(repo, 'install', '--ignore-scripts', '--frozen-lockfile')
  for (const id of ['studio', 'field']) {
    pnpm(repo, 'pins', id)
    pnpm(repo, 'exec', 'turbo', 'run', 'typecheck', `--filter=landing-${id}`)
    assert(existsSync(join(repo, 'sites', id, 'dist/server/server.js')))
    if (id === 'studio') assert(!existsSync(join(repo, 'sites/field/dist')))
  }
  assert.equal(git('status', '--porcelain').toString(), '')
  pnpm(isolated, 'install', '--ignore-scripts', '--frozen-lockfile')
  pnpm(isolated, 'build')
  pnpm(isolated, 'typecheck')
})
