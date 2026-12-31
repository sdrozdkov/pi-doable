import { seedWebsite } from './seed.ts'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { it, type TestContext } from 'node:test'
import { websiteFixture } from './website-fixture.ts'

async function workspace(t: TestContext) {
  const { repo, git, creator } = await websiteFixture(t)
  const create = (name: string) =>
    seedWebsite(repo, creator.person, { name, goal: 'A weekend for local makers' })
  await create('Studio')
  return { repo, git, create }
}

it('creating another website preserves the first shared website revision', async (t) => {
  const { git, create } = await workspace(t)
  const studio = git('rev-parse', 'HEAD:sites/studio')
  await create('Field')
  assert.deepEqual(git('rev-parse', 'HEAD:sites/studio'), studio)
})

it('rejects an unrecognized standalone lock before merging website dependencies', async (t) => {
  const { repo, git, create } = await workspace(t)
  git('reset', '--hard', 'HEAD')
  writeFileSync(join(repo, 'sites/studio/pnpm-lock.yaml'), 'unexpected lock')
  git('-c', 'user.name=Demo', '-c', 'user.email=test@example.org', 'commit', '-am', 'custom lock')
  const before = git('rev-parse', 'HEAD')
  await assert.rejects(create('Field'), /Unsupported website lock/)
  assert.deepEqual(git('rev-parse', 'HEAD'), before)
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

it('a frozen checkout verifies snapshots, builds one website at a time and supports standalone builds', {
  skip: process.env.WORKSPACE_SMOKE !== '1',
}, async (t) => {
  const { repo, git, create } = await workspace(t)
  await create('Field')
  git('reset', '--hard', 'HEAD')
  const isolated = mkdtempSync(join(tmpdir(), 'standalone-'))
  t.after(() => rmSync(isolated, { recursive: true, force: true }))
  cpSync(join(repo, 'sites/studio'), isolated, { recursive: true })
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, TURBO_TELEMETRY_DISABLED: '1' }
  const pnpm = (cwd: string, ...args: string[]) =>
    execFileSync('pnpm', args, {
      cwd,
      stdio: 'inherit',
      env,
      timeout: 120000,
    })
  pnpm(repo, 'install', '--ignore-scripts', '--frozen-lockfile')
  const projects: { name: string }[] = JSON.parse(
    execFileSync('pnpm', ['list', '-r', '--depth', '-1', '--json'], {
      cwd: repo,
      env,
      encoding: 'utf8',
      timeout: 30000,
    }),
  )
  const names = projects.map((project) => project.name)
  for (const name of ['landing-studio', 'landing-field', '@landing/tooling']) {
    assert(names.includes(name), `pnpm did not discover ${name}`)
  }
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
