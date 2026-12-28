import { invalid, type Static } from '@earendil-works/pi-roam/v1'
import type { Checkpoint, FailedEdit, RevisionInput } from './contract.ts'

type Failure = Static<typeof FailedEdit>
type Revision = { record: Static<typeof Checkpoint>; input: Static<typeof RevisionInput>; restore?: string }
type Draft = {
  checkpoint?: string
  failedBase?: string
  failed?: Failure
  budgets?: Omit<Failure, 'input'>[]
  revisions?: Revision[]
}

const exhausted = 'Repair limit reached. Last working version retained. Ask for a new request.'

// Decide against the locked base; apply to the reauthorized, current row so
// unrelated session metadata (including Widget updates) survives either path.
export function revisionTransitions<T extends Draft>(row: T, base: string, request: string) {
  // Before the first checkpoint, a moving Shared revision starts afresh.
  const budgets = (row.failedBase ?? row.checkpoint) === base ? row.budgets ?? [] : []
  const failed = budgets.find(b => b.request === request)
  if (failed?.remaining === 0) throw invalid('args', exhausted)
  const others = budgets.filter(b => b.request !== request)

  return {
    sourceFailure(input: Failure['input'], message: string, limit: number) {
      const attempts = (failed?.attempts ?? 0) + 1
      const repairs = Number.isInteger(limit) && limit >= 0 && limit <= 3 ? limit : 1
      const remaining = Math.max(0, repairs + 1 - attempts)
      const budget = { request, attempts, remaining }
      return {
        problem: remaining ? `${message} Repairs remaining: ${remaining}.` : `${message} ${exhausted}`,
        apply(current: T) {
          if (!failed && budgets.length >= 128)
            throw invalid('args', 'Too many unresolved requests. Submit a corrected edit.')
          return { ...current, failedBase: base, budgets: [...others, budget], failed: { input, ...budget } }
        },
      }
    },
    checkpoint(current: T, revision: Revision, fromShared: boolean) {
      const { failedBase, failed, ...rest } = current
      return {
        ...rest, ...(fromShared ? { sharedBase: base } : {}), sessionDraft: true,
        checkpoint: revision.record.checkpoint, assumptions: revision.input.assumptions,
        budgets: others, revisions: [...(current.revisions ?? []), revision],
      }
    },
  }
}
