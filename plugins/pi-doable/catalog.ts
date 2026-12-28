import { readable } from './compose.ts'
import { stageWorkspace } from './workspace.ts'
import { commitTree, git } from './git.ts'
export { git } from './git.ts'
import { theme, validateDesignPin } from './designs.ts'
import { cp, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { PersonId, Static } from '@earendil-works/pi-roam/v1'
import type { Brief } from './contract.ts'

const slug = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/
export const independentDesign = 'Independent'
const warning = 'Check placeholder copy and unverified claims before release.'
type Manifest = {
  id: string
  name: string
  brand: string
  designSystem: string | null
  language: string
  bindings: string[]
  domains: string[]
  targets: string[]
}
export function isReference(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 80 && /^[a-z0-9][a-z0-9.-]*$/.test(value)
}
export const label = (v: unknown) =>
  typeof v === 'string' && v.length <= 80 && v.trim() && !/[\x00-\x1f]/.test(v)

export function validate(m: Manifest, id: string) {
  if (
    !m ||
    Object.keys(m).length !== 8 ||
    id !== m.id ||
    !slug.test(id) ||
    id.length > 48 ||
    !label(m.name) ||
    !label(m.brand) ||
    m.language !== 'en' ||
    (m.designSystem !== null && !label(m.designSystem)) ||
    ![m.bindings, m.targets, m.domains].every(
      (a) => Array.isArray(a) && a.every(isReference),
    )
  )
    throw Error('Invalid manifest')
  if (m.designSystem && m.designSystem !== 'starter@1.0.0') validateDesignPin(m.designSystem)
  return { id, name: m.name, brand: m.brand, designSystem: m.designSystem ?? independentDesign, warning }
}
// Discovery reads one visible card at a time. Validate the same manifest as
// listWebsites without scanning every site again for each card in the grid.
export async function sharedCardRevision(repo: string, id: string) {
  if (!slug.test(id) || id.length > 48) throw Error('Invalid website')
  const revision = await git(repo, ['rev-parse', 'HEAD'])
  validate(JSON.parse(await git(repo, ['show', `${revision}:sites/${id}/landing.json`])), id)
  return revision
}

export async function listWebsites(repo: string, revision?: string) {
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
      /* Ignore malformed manifests without hiding healthy websites. */
    }
  }
  return cards
}

async function commitShared(
  run: (...args: string[]) => Promise<string>,
  tree: string,
  base: string,
  message: string,
  person: PersonId,
) {
  const sha = await run(...commitTree(person), tree, '-p', base, '-m', message)
  await run('update-ref', 'HEAD', sha, base)
}

export function identifier(brief: Static<typeof Brief>) {
  return brief.id?.trim() || brief.name.trim().toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').replace(/^(?=[0-9])/, 'site-')
    .slice(0, 48).replace(/-$/, '')
}

export function createWebsite(repo: string, brief: Static<typeof Brief>, person: PersonId) {
  return scaffold(repo, brief, async (card, tree, base, run) => {
    await commitShared(run, tree, base, `Create ${card.id}`, person)
    return card
  })
}

export class DesignFailure extends Error {}

export async function scaffold<T>(repo: string, brief: Static<typeof Brief>,
  finish: (card: ReturnType<typeof validate>, tree: string, base: string,
    run: (...args: string[]) => Promise<string>) => Promise<T>,
  compose?: (src: string, brand: string) => Promise<void>,
) {
  const name = brief.name.trim()
  const id = identifier(brief)
  if (!name || !brief.goal.trim() || !slug.test(id) || id.length > 48) throw Error('Invalid brief')
  const designSystem = brief.designSystem?.trim() || (compose ? null : 'starter@1.0.0')
  const mismatch = 'Check the design pin and brand against available versions.'
  const design = !designSystem || designSystem === 'starter@1.0.0' ? undefined :
    await theme(repo, designSystem).catch(() => { throw new DesignFailure(mismatch) })
  const brand = brief.brand?.trim() || design?.brand || name
  if (design && design.brand !== brand) throw new DesignFailure(mismatch)
  if (compose && design && !readable(design.colors))
    throw new DesignFailure('Insufficient text or action contrast. Choose another design pin or use an independent design.')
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
  let tree: string, base: string
  const root = await mkdtemp(join(tmpdir(), 'create-'))
  try {
    const app = join(root, 'sites', id)
    await mkdir(app, { recursive: true })
    const starter = process.env.PI_DOABLE_STARTER!
    const env = { GIT_INDEX_FILE: join(root, 'index'), GIT_WORK_TREE: root }
    const run = (...args: string[]) => git(repo, args, env)
    base = await run('rev-parse', 'HEAD')
    if (await run('ls-tree', base, `sites/${id}`)) throw Error('Identifier taken')
    await run('read-tree', base)
    await stageWorkspace(run, base, root, starter, `sites/${id}`)
    for (const file of [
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
      cta: brief.cta?.trim() || 'Find out more',
    })
    if (design) await writeFile(join(app, 'src/design.css'), design.css)
    await put('landing.json', manifest)
    if (compose) await compose(join(app, 'src'), brand)
    else await put('brief.json', brief)
    await run('add', '--', `sites/${id}`)
    // Only the final CAS makes the complete website discoverable. A second
    // creator racing on this base can never overwrite the winner's tree.
    tree = await run('write-tree')
    if (!(await listWebsites(repo, tree)).some((website) => website.id === id))
      throw Error('Invalid scaffold')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
  // Validation may run for minutes or be interrupted. It only needs Git
  // objects, so release the private staging copy and index first.
  return finish(card, tree, base, (...args) => git(repo, args))
}

// Update only the manifest and reserved generated stylesheet. Never check out,
// follow links, overwrite layout or promote a stale selection.
export async function adoptDesign(
  repo: string,
  { id, from, to }: { id: string; from: string; to: string },
  person: PersonId,
) {
  const base = await git(repo, ['rev-parse', 'HEAD'])
  const current = (await listWebsites(repo, base)).find((s) => s.id === id)
  if (
    !current ||
    current.designSystem !== from ||
    from === to ||
    from.split('@')[0] !== to.split('@')[0]
  )
    throw Error('Stale or incompatible pin')
  const design = await theme(repo, to)
  if (design.brand !== current.brand) throw Error('Brand mismatch')
  const path = `sites/${id}`
  const manifest = JSON.parse(await git(repo, ['show', `${base}:${path}/landing.json`]))
  manifest.designSystem = to
  const card = validate(manifest, id)
  const root = await mkdtemp(join(tmpdir(), 'adopt-'))
  try {
    const run = (...args: string[]) => git(repo, args, { GIT_INDEX_FILE: join(root, 'index') })
    await run('read-tree', base)
    for (const [file, data] of [
      ['landing.json', JSON.stringify(manifest, null, 2) + '\n'],
      ['src/design.css', design.css],
    ] as const) {
      const temp = join(root, 'data')
      await writeFile(temp, data)
      const hash = await run('hash-object', '-w', '--no-filters', temp)
      await run('update-index', '--cacheinfo', '100644', hash, `${path}/${file}`)
    }
    await commitShared(run, await run('write-tree'), base, `Adopt ${to} on ${id}`, person)
    return card
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}
