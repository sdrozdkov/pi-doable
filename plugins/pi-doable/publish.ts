import { promisify } from 'node:util'
import { execFile } from 'node:child_process'
import { build, links, deploy } from './staging.ts'
import { mkdtemp, rm, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { PersonId, WorkspaceId, Static } from '@earendil-works/pi-roam/v1'
import type { Release } from './contract.ts'
import { checkBindings } from './release-bindings.ts'
import { git } from './catalog.ts'
import { draftLocation, withDraftLock } from './drafts.ts'

type Scope = {
  repo: string
  workspace: WorkspaceId
  person: PersonId
  id: string
  target: 'staging'
  authorize: () => Promise<string>
}
type Result = Static<typeof Release>

async function snapshot({ repo, workspace, person, id }: Scope, root: string) {
  const { dir, key } = draftLocation(repo, workspace, person, id)
  const base = await git(dir, ['rev-parse', 'HEAD'])
  const shared = await git(repo, ['rev-parse', 'HEAD'])
  // A private index alone still writes blobs to the shared object store.
  const isolated = join(root, 'candidate.git')
  await git(root, ['clone', '--bare', '--shared', repo, isolated])
  const run = (...args: string[]) =>
    git(isolated, args, { GIT_INDEX_FILE: join(root, 'index'), GIT_WORK_TREE: dir })
  await run('read-tree', base)
  await run('add', '-A', '--', `sites/${id}`)
  const tree = await run('write-tree')
  return { shared, base, tree, key, isolated }
}
const secret =
  /(?:-----BEGIN [A-Z ]*PRIVATE KEY-----|AKIA[A-Z0-9]{16}|gh[pousr]_[\w]{20,}|sk-[\w-]{20,}|(?:api[_-]?key|secret|password|access[_-]?token)["']?\s*[:=]\s*["']?[^\s'",;]{8,})/i
async function materialize(repo: string, id: string, rev: string, root: string) {
  const tree = await git(repo, ['rev-parse', `${rev}:sites/${id}`])
  const files = await git(repo, ['ls-tree', '-r', '-z', tree])
  const starter = process.env.PI_DOABLE_STARTER!
  const required = new Set(['package.json', 'pnpm-lock.yaml', 'vite.config.ts', 'tsconfig.json'])
  for (const line of files.split('\0').filter(Boolean)) {
    const match = /^100(?:644|755) blob ([a-f0-9]+)\t([a-zA-Z0-9_.$@\[\]/-]+)$/.exec(line)
    if (!match) throw Error('Unsafe file')
    const [, hash, path] = match
    const { stdout } = await promisify(execFile)('git', ['cat-file', 'blob', hash], {
      cwd: repo,
      env: { PATH: process.env.PATH },
      timeout: 15000,
      encoding: 'buffer',
      maxBuffer: 8 * 1024 * 1024,
    })
    const data = stdout.toString('utf8')
    if (secret.test(data)) throw Error('Secret')
    if (['.gitignore', 'landing.json', 'brief.json'].includes(path)) continue
    if (required.delete(path)) {
      const original = await readFile(join(starter, path), 'utf8')
      if (
        path === 'package.json'
          ? JSON.stringify(JSON.parse(data)) !==
            JSON.stringify({ ...JSON.parse(original), name: `landing-${id}` })
          : data !== original
      )
        throw Error('Unsupported dependencies')
    } else if (!path.startsWith('src/') || path.split('/').some((p) => p.startsWith('.')))
      throw Error('Unsupported file')
    const dest = join(root, 'app', path)
    await mkdir(join(dest, '..'), { recursive: true })
    await writeFile(dest, stdout)
  }
  if (required.size) throw Error('Missing build inputs')
}
async function merge(
  repo: string,
  id: string,
  { tree, shared, base, key }: Awaited<ReturnType<typeof snapshot>>,
) {
  const commit = (...args: string[]) =>
    git(repo, [
      '-c',
      'user.name=Landing sites',
      '-c',
      'user.email=sites@example.invalid',
      'commit-tree',
      ...args,
    ])
  // Chain snapshots via second parents so repeat publishes merge only changes
  // since this session's last release. Never reset or advance the worktree.
  const label = `Publish ${id} from ${key}`
  const last = await git(repo, [
    'log',
    shared,
    '--first-parent',
    '-1',
    '--format=%H',
    '--fixed-strings',
    '--grep=' + label,
  ])
  const draft = await commit(tree, '-p', last ? last + '^2' : base, '-m', `Snapshot ${id}`)
  const merged = await git(repo, ['merge-tree', '--write-tree', shared, draft])
  return commit(merged, '-p', shared, '-p', draft, '-m', label)
}
const pending = new Map<
  string,
  { result: Result; tree: string; bindingCheckIndex: number; expires: number }
>()
const promoting = new Set<string>()
export async function release(scope: Scope, candidate?: string) {
  const result: Result = {
    state: 'blocked',
    candidate: '',
    artifact: '',
    message: 'Confirmation expired. Run checks again.',
    shared: '',
    checks: [],
  }
  const { repo, id, authorize } = scope
  const root = await mkdtemp(join(tmpdir(), 'publish-'))
  try {
    result.message = 'Open a valid session draft first.'
    const { dir, key: draft } = draftLocation(repo, scope.workspace, scope.person, id)
    const key = JSON.stringify([draft, scope.target])
    if (candidate !== undefined) {
      result.message = 'Confirmation expired. Run checks again.'
      const job = pending.get(key)
      if (!job || job.result.candidate !== candidate || job.expires < Date.now()) return result
      pending.delete(key)
      result.message = 'Draft or shared revision changed. Run checks again.'
      const lock = JSON.stringify([repo, id, scope.target])
      if (promoting.has(lock))
        return { ...result, message: 'Publish in progress. Retry after it finishes.' }
      promoting.add(lock)
      try {
        Object.assign(result, job.result, {
          state: 'blocked',
          message: 'Access or shared revision changed. Run checks again.',
        })
        if ((await authorize()) !== repo) return result
        result.message = 'Draft or shared revision changed. Run checks again.'
        const merged = await withDraftLock(dir, async () => {
          const { tree, shared } = await snapshot(scope, root)
          if (job.tree !== tree || job.result.shared !== shared || job.expires < Date.now())
            return false
          const bindings = await checkBindings(repo, candidate, id, scope.target)
          if (bindings.error !== undefined) {
            result.message = bindings.error
            result.checks = result.checks.filter((_, index) => index !== job.bindingCheckIndex)
            return false
          }
          await git(repo, ['update-ref', 'HEAD', candidate, shared])
          return true
        })
        if (!merged) return result
        result.message =
          'Merged, but staging health check failed. Previous release kept. Check server rendering and Docker, then retry.'
        await deploy(repo, id, result.artifact, candidate, authorize)
        result.checks.push('Health')
        return { ...result, state: 'live', message: 'Published to staging.' }
      } finally {
        promoting.delete(lock)
      }
    }
    const snap = await withDraftLock(dir, () => snapshot(scope, root))
    const { tree, shared, isolated } = snap
    result.shared = shared
    // Check both parents' new content, even if the merge drops a draft change.
    result.message =
      'Possible secret or unsupported file. Remove credentials and check site files and dependencies.'
    await materialize(isolated, id, tree, join(root, 'snapshot'))
    result.message =
      'Merge conflict. Compare your draft with the latest shared site before retrying.'
    const revision = await merge(isolated, id, snap)
    result.candidate = revision
    result.checks.push('Merge')
    result.message = 'Invalid landing manifest. Check the integration references.'
    const bindings = await checkBindings(isolated, revision, id, scope.target)
    if (bindings.error !== undefined) return { ...result, message: bindings.error }
    const bindingCheckIndex = result.checks.length
    result.checks.push(bindings.check)
    result.message =
      'Possible secret or unsupported file. Remove credentials and check site files and dependencies.'
    await materialize(isolated, id, revision, root)
    await git(repo, ['fetch', '--no-write-fetch-head', '--no-tags', isolated, revision])
    result.checks.push('Secrets')
    result.message = 'Build failed. Check Vite source, dependencies and Docker.'
    result.artifact = await build(root, revision, (name) => {
      result.checks.push(name)
      result.message = 'Type check failed. Fix TypeScript errors.'
    })
    result.message = 'Check internal links, SSR and Docker. A page did not load.'
    await links(repo, result.artifact, revision, id)
    result.checks.push('Links')
    result.message = 'Access or revision changed. Run checks again.'
    await authorize()
    if (shared !== (await git(repo, ['rev-parse', 'HEAD']))) return result
    const ready = { ...result, state: 'ready', message: 'Ready to publish.' }
    if (pending.size >= 128) pending.delete(pending.keys().next().value!)
    pending.set(key, { result: ready, tree, bindingCheckIndex, expires: Date.now() + 600000 })
    return ready
  } catch {
    return result
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}
