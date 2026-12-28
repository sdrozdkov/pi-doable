import { createHash, randomUUID } from 'node:crypto'
import { mkdir, lstat, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { PersonId, Static, WorkspaceId } from '@earendil-works/pi-roam/v1'
import type { DraftChange } from './contract.ts'
import { git, listWebsites } from './catalog.ts'

const digest = (value: string) => createHash('sha256').update(value).digest('hex')

function draftScope(repo: string, workspace: WorkspaceId, person: PersonId | null) {
  return [resolve(repo), process.env.PI_DOABLE_PROJECT, workspace, person] as const
}

// The first request exists before a collision-free website ID has been chosen.
export function firstRequest(repo: string, workspace: WorkspaceId, person: PersonId | null) {
  return digest(JSON.stringify(draftScope(repo, workspace, person)))
}

export function draftLocation<T extends PersonId | null>(repo: string, workspace: WorkspaceId, person: T, id: string) {
  if (!/^[a-z][a-z0-9-]{0,47}$/.test(id)) throw Error('Bad website')
  // null is a separate session-owned namespace, never a personal fallback.
  const key = digest(JSON.stringify([...draftScope(repo, workspace, person), id]))
  const dir = join(resolve(repo) + '.drafts', key)
  return { repo, person, id, key, dir, src: join(dir, 'sites', id, 'src') }
}

const busy = new Map<string, Promise<unknown>>()
export async function withDraftLock<T>(dir: string, run: () => Promise<T>) {
  const pending = (busy.get(dir) ?? Promise.resolve()).catch(() => {}).then(run)
  busy.set(dir, pending)
  try {
    return await pending
  } finally {
    if (busy.get(dir) === pending) busy.delete(dir)
  }
}

// Read only the supported copy file. Apply must never create or refresh a checkout.
export async function readDraftCopy({ dir, id, src }: { dir: string; id: string; src: string }) {
  const file = join(src, 'hero.en.json')
  for (const p of [dir, join(dir, 'sites'), join(dir, 'sites', id), src])
    if (!(await lstat(p)).isDirectory()) throw Error('Unsafe directory')
  if (!(await lstat(file)).isFile()) throw Error('Unsafe copy')
  return { file, raw: await readFile(file, 'utf8') }
}

export async function editDraft(
  repo: string,
  workspace: WorkspaceId,
  person: PersonId | null,
  id: string,
  save?: { change: Static<typeof DraftChange>; authorize: () => Promise<string> },
  checkpoint?: string,
) {
  const { dir, src } = draftLocation(repo, workspace, person, id)
  return withDraftLock(dir, async () => {
    const shared = await git(repo, ['rev-parse', 'HEAD'])
    if (!(await listWebsites(repo, checkpoint ?? shared)).some((s) => s.id === id)) throw Error('Unknown website')
    if (!(await lstat(dir).catch(() => undefined))) {
      await mkdir(join(dir, '..'), { recursive: true, mode: 0o700 })
      await git(repo, ['worktree', 'add', '--detach', dir, checkpoint ?? shared])
    }
    let base = await git(dir, ['rev-parse', 'HEAD'])
    if (person === null && checkpoint && checkpoint !== base) {
      // Late Preview requests must not roll a live worktree backwards.
      // Refresh only source; binding references belong to the person action.
      await git(dir, ['merge-base', '--is-ancestor', base, checkpoint])
      await git(dir, ['restore', `--source=${checkpoint}`, '--staged', '--worktree', '--', `sites/${id}/src`])
      await git(dir, ['update-ref', 'HEAD', checkpoint, base])
      base = checkpoint
    }
    let { file, raw } = await readDraftCopy({ dir, id, src })
    let copy = JSON.parse(raw)
    if (save) {
      const { change } = save
      if (change.version !== digest(raw)) throw Error('Stale edit')
      copy = { ...copy, ...change.copy }
      raw = JSON.stringify(copy, null, 2) + '\n'
      const temp = join(src, '.edit-' + randomUUID())
      await writeFile(temp, raw, { flag: 'wx' })
      try {
        if ((await save.authorize()) !== repo) throw Error('Draft repository changed')
        await rename(temp, file)
      } catch (error) {
        await rm(temp, { force: true })
        throw error
      }
    }
    return { base, shared, version: digest(raw), copy }
  })
}

// Both Personal actions put the accepted draft snapshot in parent two.
// Continue that chain across Apply and direct Publish, never the worktree.
export async function personalBase(repo: string, id: string, key: string, head: string, original: string) {
  const last = await git(repo, ['log', head, '--first-parent', '-1', '--format=%H', '--fixed-strings',
    `--grep=Apply ${id} from ${key}`, `--grep=Publish ${id} from ${key}`])
  return last ? git(repo, ['rev-parse', last + '^2']) : original
}
