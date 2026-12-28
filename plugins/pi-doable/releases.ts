import { arr, invalid, type Static } from '@earendil-works/pi-roam/v1'
import { Catalog, messages, ReleaseRecord } from './contract.ts'
import { websites } from './plugin.ts'
import { current, type Target } from './staging.ts'

export const ReleaseLog = websites.thingValue(Catalog, 'releases', {
  version: 1,
  schema: arr(ReleaseRecord),
  empty: [],
})
type Log = ReturnType<typeof ReleaseLog.at>
export type Journal = { log: Log; ctx: Parameters<Log['update']>[1] }
type Destination = { repo: string; id: string; target: Target }

// One Pi server owns the repository. Serialize both promotions and recovery
// against the same route switch, without blocking unrelated websites or builds.
const tails = new Map<string, Promise<unknown>>()
export async function coordinated<T>({ repo, id, target }: Destination, work: () => Promise<T>) {
  const key = JSON.stringify([repo, id, target])
  const next = (tails.get(key) ?? Promise.resolve()).catch(() => {}).then(work)
  tails.set(key, next)
  try {
    return await next
  } finally {
    if (tails.get(key) === next) tails.delete(key)
  }
}

export async function record({ log, ctx }: Journal, row: Static<typeof ReleaseRecord>) {
  await log.update(
    (rows) => [row, ...rows.filter((old) => old.result.request !== row.result.request)],
    ctx,
  )
}

export function published(result: Static<typeof ReleaseRecord>['result'], target: Target) {
  return {
    ...result,
    state: 'live',
    message: result.action === 'rollback' ? `Restored to ${target}.` : `Published to ${target}.`,
    checks: [...result.checks, 'Health'],
  }
}

export function matches(
  live: Awaited<ReturnType<typeof current>>,
  { request, candidate, artifact }: Static<typeof ReleaseRecord>['result'],
) {
  return (
    !!request &&
    live?.request === request &&
    live.revision === candidate &&
    live.artifact === artifact
  )
}

// Route identity is a read-time annotation, never persisted as a health claim.
export function history(journal: Journal, destination: Destination) {
  return coordinated(destination, async () => {
    const rows = await recover(journal, destination)
    const { repo, id, target } = destination
    const live = await current(repo, id, target).catch(() => undefined)
    if (!live) return rows
    if (!rows.length)
      throw invalid('args', 'Live route mismatch', { message: messages.message('routeMismatch') })
    // When a restored journal predates the switch there is no receipt to
    // annotate. Carry the target warning on the newest row, never invent one.
    const receipt = rows.find((row) => live.request && live.request === row.result.request)
    return rows.map((row) => {
      if (row !== (receipt ?? rows[0])) return row
      return matches(live, row.result) ? { ...row, routed: true } : { ...row, mismatch: true }
    })
  })
}

// Only under coordinated(). A durable intent precedes Git CAS. A descriptor
// rename commits the switch even if Pi stopped before recording its receipt.
export async function recover(journal: Journal, { repo, id, target }: Destination) {
  const { log } = journal
  const rows = log.value.value.filter((row) => row.id === id && row.target === target)
  for (const row of rows) {
    if (row.result.state !== 'promoting') continue
    const live = await current(repo, id, target)
    const result = matches(live, row.result)
      ? published(row.result, target)
      : {
          ...row.result,
          state: 'blocked',
          message:
            row.result.action || row.result.merged
              ? 'Deployment interrupted. Check the current route and review the original image again.'
              : 'Publish interrupted. Review shared and run checks again.',
        }
    await record(journal, { ...row, result })
  }
  return log.value.value.filter((row) => row.id === id && row.target === target)
}
