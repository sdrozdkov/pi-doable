import { promisify } from 'node:util'
import { execFile } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import {
  unresolved,
  switchRoute,
  uncertain,
  coordinated,
  published,
  record,
  recover,
  type Journal,
} from './releases.ts'
import { missing, unsupported, identity, type Target, type Provider } from './deployment.ts'
import { build, links } from './staging.ts'
import { mkdtemp, rm, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { PersonId, WorkspaceId, Static } from '@earendil-works/pi-roam/v1'
import type { Release } from './contract.ts'
import { Confirmations } from './confirmations.ts'
import { checkBindings } from './release-bindings.ts'
import { commitTree, git } from './git.ts'
import { draftLocation, personalBase, withDraftLock } from './drafts.ts'

export type Scope = {
  repo: string
  workspace: WorkspaceId
  person: PersonId
  id: string
  target: Target
  provider: Provider
  journal?: Journal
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
const materializationFailure =
  'Possible secret or unsupported file. Remove credentials and check website files and dependencies.'
export const secret =
  /(?:-----BEGIN [A-Z ]*PRIVATE KEY-----|AKIA[A-Z0-9]{16}|gh[pousr]_[\w]{20,}|sk-[\w-]{20,}|(?:api[_-]?key|secret|password|access[_-]?token)["']?\s*[:=]\s*["']?[^\s'",;]{8,})/i
// Websites scaffolded before b958490 retain starter/vite.config.ts from 40315e7.
const priorViteSha256 = '27ed66b58da642359b8a7f3500002ec3b04a131cf643dc455a859f4c1dab2aa7'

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
      const original = await readFile(join(starter, path))
      const trusted =
        path === 'package.json'
          ? JSON.stringify(JSON.parse(data)) ===
            JSON.stringify({ ...JSON.parse(original.toString('utf8')), name: `landing-${id}` })
          : stdout.equals(original) ||
            (path === 'vite.config.ts' &&
              createHash('sha256').update(stdout).digest('hex') === priorViteSha256)
      if (!trusted) throw Error('Unsupported dependencies')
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
  person: PersonId,
  id: string,
  { tree, shared, base, key }: Awaited<ReturnType<typeof snapshot>>,
) {
  const commit = (...args: string[]) => git(repo, [...commitTree(person), ...args])
  // Chain snapshots via second parents so repeat publishes merge only changes
  // since this session's last release. Never reset or advance the worktree.
  const label = `Publish ${id} from ${key}`
  const parent = await personalBase(repo, id, key, shared, base)
  const draft = await commit(tree, '-p', parent, '-m', `Snapshot ${id}`)
  const merged = await git(repo, ['merge-tree', '--write-tree', shared, draft])
  return commit(merged, '-p', shared, '-p', draft, '-m', label)
}
const pending = new Confirmations<{
  previous?: string
  result: Result & { request: string }
  tree: string
  bindingCheckIndex: number
}>()
export async function release(scope: Scope, candidate?: string, request?: string) {
  const result: Result = {
    state: 'blocked',
    candidate: '',
    artifact: '',
    message: 'Confirmation expired. Run checks again.',
    shared: '',
    checks: [],
  }
  const { repo, id, authorize, provider } = scope
  const root = await mkdtemp(join(tmpdir(), 'publish-'))
  try {
    result.message = 'Open a valid session draft first.'
    const { dir, key: draft } = draftLocation(repo, scope.workspace, scope.person, id)
    const key = JSON.stringify([draft, scope.target])
    if (candidate !== undefined) {
      result.message = 'Confirmation expired. Run checks again.'
      return await coordinated(scope, async () => {
        const { journal, person: actor, target } = scope
        if ((await authorize()) !== repo) return result
        if (target === 'production' && !request) return result
        const blocker = unsupported(provider)
        if (journal) {
          const rows = await recover(journal, scope)
          const receipt = rows.find(
            (row) =>
              !row.result.action &&
              row.actor === actor &&
              row.result.candidate === candidate &&
              (request === undefined || request === row.result.request),
          )
          if (receipt)
            return receipt.result.state === 'promoting'
              ? uncertain(receipt.result, blocker)
              : receipt.result
          if (rows.some((row) => row.result.state === 'promoting'))
            return { ...result, message: blocker ?? unresolved }
        }
        if (blocker) return { ...result, message: blocker }
        const job = pending.get(key)
        if (
          !job ||
          job.result.candidate !== candidate ||
          job.expired() ||
          (request !== undefined && request !== job.result.request)
        )
          return result
        pending.delete(key)
        const at = new Date().toISOString()
        const save = async (value: Result) => {
          if (journal) await record(journal, { id, target, actor, at, result: value })
        }
        await save({ ...job.result, state: 'promoting', message: 'Promotion in progress.' })
        Object.assign(result, job.result, {
          state: 'blocked',
          message: 'Draft, live or shared revision changed. Run checks again.',
        })
        try {
          const merged = await withDraftLock(dir, async () => {
            const { tree, shared } = await snapshot(scope, root)
            if (
              job.tree !== tree ||
              job.result.shared !== shared ||
              job.expired() ||
              identity(await provider.observe()) !== job.previous
            )
              return false
            if (!(await provider.available(job.result.artifact).catch(() => false))) {
              result.message = missing
              return false
            }
            const bindings = await checkBindings(repo, candidate, id, target)
            if (bindings.error !== undefined) {
              result.message = bindings.error
              result.checks = result.checks.filter((_, index) => index !== job.bindingCheckIndex)
              return false
            }
            if ((await authorize()) !== repo) return false
            await git(repo, ['update-ref', 'HEAD', candidate, shared])
            return true
          })
          if (merged) {
            // A stale or refused confirmation must never become a retryable artifact.
            result.merged = true
            await save({ ...result, state: 'promoting', message: 'Merged. Promotion in progress.' })
            const { artifact, request } = job.result
            const outcome = await switchRoute(
              provider,
              'promote',
              { artifact, revision: candidate, request },
              async () => {
                if ((await authorize()) !== repo) throw Error('Access changed')
              },
            )
            if (outcome === 'unknown') return uncertain(result)
            if (outcome === 'live') {
              Object.assign(result, published(result, target))
            } else {
              result.message = {
                route: `Merged, but the ${target} route could not be updated. Check server storage and permissions.`,
                access: `Merged, but ${target} access changed. Previous release kept. Verify publishing access and run checks again.`,
                startup: `Merged, but ${target} could not start. Previous release kept. Check Docker and the Compose configuration.`,
                health: `Merged, but ${target} health check failed. Previous release kept. Check server rendering and Docker, then retry.`,
              }[outcome]
            }
          }
        } catch {
          // Keep the current phase's safe message, never expose Git/Docker stderr.
        }
        await save(result)
        return result
      })
    }
    const blocker = unsupported(provider)
    if (blocker) return { ...result, message: blocker }
    result.message = unresolved
    const previous = identity(await provider.observe())
    const snap = await withDraftLock(dir, () => snapshot(scope, root))
    const { tree, shared, isolated } = snap
    result.shared = shared
    // Check both parents' new content, even if the merge drops a draft change.
    result.message = materializationFailure
    await materialize(isolated, id, tree, join(root, 'snapshot'))
    result.message =
      'Merge conflict. Compare your draft with the latest shared website before retrying.'
    const revision = await merge(isolated, scope.person, id, snap)
    result.candidate = revision
    result.checks.push('Merge')
    result.message = 'Invalid website manifest. Check the integration references.'
    const bindings = await checkBindings(isolated, revision, id, scope.target)
    if (bindings.error !== undefined) return { ...result, message: bindings.error }
    const bindingCheckIndex = result.checks.length
    result.checks.push(bindings.check)
    result.message = materializationFailure
    await materialize(isolated, id, revision, root)
    await git(repo, ['fetch', '--no-write-fetch-head', '--no-tags', isolated, revision])
    result.checks.push('Secrets')
    result.message = 'Build failed. Check Vite source, dependencies and Docker.'
    result.artifact = await build(root, revision, (name) => {
      result.checks.push(name)
      result.message = 'Type check failed. Fix TypeScript errors.'
    })
    result.message = 'Check internal links, SSR and Docker. A page did not load.'
    await links(repo, result.artifact, revision, id, scope.target)
    result.checks.push('Links')
    result.message = missing
    if (!(await provider.available(result.artifact))) return result
    result.message = 'Access or revision changed. Run checks again.'
    await authorize()
    if (shared !== (await git(repo, ['rev-parse', 'HEAD']))) return result
    const ready = { ...result, request: randomUUID(), state: 'ready', message: 'Ready to publish.' }
    pending.set(key, {
      previous,
      result: ready,
      tree,
      bindingCheckIndex,
    })
    return ready
  } catch {
    return result
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}
