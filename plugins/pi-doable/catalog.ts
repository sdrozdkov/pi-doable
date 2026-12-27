import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { cp, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { Static } from '@earendil-works/pi-roam/v1'
import type { Brief } from './contract.ts'

export async function git(repo: string, args: string[], env = {}) {
  return (
    await promisify(execFile)('git', ['-c', 'core.hooksPath=/dev/null', ...args], {
      cwd: repo,
      env: { PATH: process.env.PATH, ...env },
      timeout: 15000,
    })
  ).stdout.trim()
}
const slug = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/
const warning = 'Check placeholder copy and unverified claims before release.'
type Manifest = {
  id: string
  name: string
  brand: string
  designSystem: string
  language: string
  bindings: string[]
  domains: string[]
  targets: string[]
}
function validate(m: Manifest, id: string) {
  const label = (v: unknown) =>
    typeof v === 'string' && v.length <= 80 && v.trim() && !/[\x00-\x1f]/.test(v)
  if (
    !m ||
    Object.keys(m).length !== 8 ||
    id !== m.id ||
    !slug.test(id) ||
    id.length > 48 ||
    !label(m.name) ||
    !label(m.brand) ||
    m.language !== 'en' ||
    !label(m.designSystem) ||
    !/^[a-z][a-z0-9-]*@\d+\.\d+\.\d+$/.test(m.designSystem) ||
    ![m.bindings, m.targets, m.domains].every(
      (a) => Array.isArray(a) && a.every((v) => label(v) && /^[a-z0-9][a-z0-9.-]*$/.test(v)),
    )
  )
    throw Error('Invalid manifest')
  return { id, name: m.name, brand: m.brand, designSystem: m.designSystem, warning }
}
export async function listSites(repo: string, revision?: string) {
  revision ??= await git(repo, ['rev-parse', 'HEAD'])
  const paths = await git(repo, ['ls-tree', '-r', '--name-only', revision, 'sites/'])
  const cards = []
  for (const path of paths.split('\n')) {
    if (!/^sites\/[a-z0-9-]+\/landing\.json$/.test(path)) continue
    try {
      cards.push(
        validate(JSON.parse(await git(repo, ['show', `${revision}:${path}`])), path.split('/')[1]),
      )
    } catch {
      /* Ignore malformed manifests without hiding healthy sites. */
    }
  }
  return cards
}

export async function createSite(repo: string, brief: Static<typeof Brief>) {
  const name = brief.name.trim()
  const id =
    brief.id?.trim() ||
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
  if (!name || !brief.goal.trim() || !slug.test(id) || id.length > 48) throw Error('Invalid brief')
  const brand = brief.brand?.trim() || name,
    designSystem = brief.designSystem?.trim() || 'starter@1.0.0'
  const manifest = {
    id,
    name,
    brand,
    designSystem,
    language: 'en',
    bindings: [],
    domains: [],
    targets: [],
  }
  const card = validate(manifest, id)
  const root = await mkdtemp(join(tmpdir(), 'create-'))
  try {
    const app = join(root, 'sites', id)
    await mkdir(app, { recursive: true })
    const starter = process.env.PI_DOABLE_STARTER!
    for (const file of [
      'src',
      'package.json',
      'tsconfig.json',
      'pnpm-lock.yaml',
      'vite.config.ts',
      '.gitignore',
    ])
      await cp(join(starter, file), join(app, file), { recursive: true })
    const put = (file: string, value: unknown) =>
      writeFile(join(app, file), JSON.stringify(value, null, 2) + '\n')
    await put('package.json', {
      ...JSON.parse(await readFile(join(app, 'package.json'), 'utf8')),
      name: `landing-${id}`,
    })
    await put('src/hero.en.json', {
      heading: name,
      description: brief.goal,
      brand,
      audience: brief.audience || 'Everyone is welcome.',
      cta: brief.cta || 'Find out more',
    })
    await put('landing.json', manifest)
    await put('brief.json', brief)
    const env = { GIT_INDEX_FILE: join(root, 'index'), GIT_WORK_TREE: root }
    const run = (...args: string[]) => git(repo, args, env)
    const base = await run('rev-parse', 'HEAD')
    if (await run('ls-tree', base, `sites/${id}`)) throw Error('Identifier taken')
    await run('read-tree', base)
    await run('add', '--', `sites/${id}`)
    // Only the final CAS makes the complete site discoverable. A second
    // creator racing on this base can never overwrite the winner's tree.
    const tree = await run('write-tree')
    if (!(await listSites(repo, tree)).some((site) => site.id === id))
      throw Error('Invalid scaffold')
    const sha = await run(
      '-c',
      'user.name=Landing sites',
      '-c',
      'user.email=sites@example.invalid',
      'commit-tree',
      tree,
      '-p',
      base,
      '-m',
      `Create ${id}`,
    )
    await run('update-ref', 'HEAD', sha, base)
    return card
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}
