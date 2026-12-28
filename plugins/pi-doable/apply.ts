import { createHash } from 'node:crypto'
import { writeFile, mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { checkValue, type PersonId, type WorkspaceId, type ThingId, type Static } from '@earendil-works/pi-roam/v1'
import { DraftCopy, Generation, type ApplyPlan } from './contract.ts'
import { Confirmations } from './confirmations.ts'
import { draftLocation, readDraftCopy, withDraftLock } from './drafts.ts'
import { reconcile } from './reconcile.ts'
import { withIndex, recompose } from './generation.ts'
import { commitTree, git } from './git.ts'
import { secret } from './publish.ts'
import { reviewRevision } from './reviews.ts'

type Scope = {
  repo: string; thing: ThingId; workspace: WorkspaceId; person: PersonId; id: string; sessionDraft: boolean
  candidate?: string; authorize: () => Promise<string>
}
type Plan = Static<typeof ApplyPlan>
const pending = new Confirmations<{ plan: Plan; input?: Model; original?: string }>()

function copy(raw: string): Static<typeof DraftCopy> {
  const data = JSON.parse(raw)
  if (checkValue(DraftCopy, data) || secret.test(raw)) throw Error('Unsupported copy')
  return data
}

type Model = Static<typeof Generation>
type Session = { sharedBase?: string; sessionDraft?: boolean; checkpoint?: string;
  revisions?: { record: { checkpoint: string }; input: Model }[] }
type Models = {
  session?: Session
  model: (rev: string) => Promise<Model | undefined>
  remember: (rev: string, input: Model) => Promise<void>
}

// The repository lock spans preparation OR confirmation, not the review
// interval. Personal callers also hold their edit lock. A concurrent Publish
// can still win, so Git compares the exact head inside the update itself.
async function confirm(scope: Scope & Models, token: string, head: string, draft: string, original?: string) {
  const { repo, candidate, authorize, remember } = scope
  const job = pending.get(token)
  if (!candidate || !job || job.expired() || job.plan.candidate !== candidate || job.plan.head !== head ||
    job.plan.draft !== draft || job.original !== original) throw Error('Stale')
  if (job.input) await remember(candidate, job.input)
  if (await authorize() !== repo || job.expired()) throw Error('Expired')
  await git(repo, ['update-ref', 'HEAD', candidate, head])
  pending.delete(token)
  return job.plan
}

async function applySession(scope: Scope & Models) {
  const { repo, workspace, person, id, candidate, session, model } = scope
  const draft = session?.checkpoint
  const mine = session?.revisions?.at(-1)
  if (!session?.sessionDraft || !session.sharedBase || !draft || mine?.record.checkpoint !== draft) throw Error('No Session draft')
  const { key } = draftLocation(repo, workspace, null, id)
  const token = JSON.stringify([scope.thing, key, person])
  const head = await reviewRevision(repo, id)
  if (candidate !== undefined) return confirm(scope, token, head, draft)
  pending.delete(token)
  // A first-parent marker records the last accepted checkpoint without
  // attaching private Session history or worker messages to shared Git.
  const label = `Apply Session ${id} from ${key}: `
  const last = await git(repo, ['log', head, '--first-parent', '-1', '--format=%s', '--fixed-strings', '--grep=' + label])
  const base = last ? last.slice(label.length) : session.sharedBase
  const before = last ? session.revisions?.find(r => r.record.checkpoint === base)?.input : await model(base)
  const shared = await model(head)
  const plan: Plan = { head, draft, base, changes: [], newer: [], conflicts: [], candidate: '' }
  if (!before || !shared) {
    plan.conflicts.push('Website · shared source or design changed outside this composition')
    return plan
  }
  const input = reconcile(plan, before, mine.input, shared)
  if (plan.conflicts.length || !plan.changes.length) return plan
  if (secret.test(JSON.stringify(input))) throw Error('Unsupported content')
  const tree = await recompose(repo, id, head, input)
  plan.candidate = await git(repo, [...commitTree(person), tree, '-p', head, '-m', label + draft])
  pending.set(token, { plan: structuredClone(plan), input })
  return plan
}

export async function applyChanges(scope: Scope & Models) {
  if (scope.sessionDraft) return applySession(scope)
  const { repo, workspace, person, id, candidate } = scope
  const { key, dir, src } = draftLocation(repo, workspace, person, id)
  const token = JSON.stringify([scope.thing, key, person])
  const path = `sites/${id}/src/hero.en.json`
  return withDraftLock(dir, async () => {
    const head = await reviewRevision(repo, id)
    const { raw } = await readDraftCopy({ dir, id, src })
    const draft = createHash('sha256').update(raw).digest('hex')
    const original = await git(dir, ['rev-parse', 'HEAD'])
    if (candidate !== undefined) return confirm(scope, token, head, draft, original)
    pending.delete(token)
    // Use the most recently shared snapshot as the merge base, never
    // replacing the editor's checkout or staging its Preview bindings.
    const label = `Apply ${id} from ${key}`
    const last = await git(repo, ['log', head, '--first-parent', '-1', '--format=%H', '--fixed-strings',
      '--grep=' + label, `--grep=Publish ${id} from ${key}`])
    const base = last ? await git(repo, ['rev-parse', last + '^2']) : original
    const plan: Plan = { head, draft, base, changes: [], newer: [], conflicts: [], candidate: '' }
    const read = async (rev: string) => copy(await git(repo, ['show', `${rev}:${path}`]))
    const before = await read(base), shared = await read(head), mine = copy(raw)
    const current = await scope.model(head)
    if (original !== head) {
      const prior = await scope.model(original)
      if (current && prior) {
        // Personal editing covers hero fields only, but reviewers must also
        // see intervening structural edits preserved by the candidate.
        const { heading, description, cta } = current
        const other = { ...prior, heading, description, cta }
        reconcile(plan, other, other, current)
      } else {
        const files = await git(repo, ['diff', '--name-only', original, head, '--', `sites/${id}`, `:(exclude)${path}`])
        if (files) plan.newer.push(`Other website updates retained (${files.split('\n').length} files)`)
      }
    }
    const merged = { ...shared }
    for (const field of Object.keys(before) as (keyof typeof before)[]) {
      const name = `Home · Hero · ${field}`
      if (shared[field] !== before[field]) plan.newer.push(`${name}: ${shared[field]}`)
      if (mine[field] === before[field] || mine[field] === shared[field]) continue
      if (shared[field] !== before[field]) plan.conflicts.push(name)
      plan.changes.push(`${name}: ${shared[field]} → ${mine[field]}`)
      merged[field] = mine[field]
    }
    if (!plan.conflicts.length && plan.changes.length) {
      plan.candidate = await withIndex(repo, 'apply-', async (run, root) => {
        const file = join(root, path)
        await mkdir(dirname(file), { recursive: true })
        const stage = async (rev: string, value: typeof mine) => {
          await run('read-tree', rev)
          await writeFile(file, JSON.stringify(value, null, 2) + '\n')
          await run('add', '--', path)
          return run('write-tree')
        }
        const snapshot = await run(...commitTree(person), await stage(base, mine), '-p', base, '-m', `Snapshot ${id}`)
        return run(...commitTree(person), await stage(head, merged), '-p', head, '-p', snapshot, '-m', label)
      })
      const { heading, description, cta } = merged
      const input = current && { ...current, heading, description, cta }
      pending.set(token, { plan: structuredClone(plan), original, input: input && !checkValue(Generation, input) ? input : undefined })
    }
    return plan
  })
}
