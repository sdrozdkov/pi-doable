import { arr, invalid, type Static } from '@earendil-works/pi-roam/v1'
import { Catalog, messages, ReleaseHistory, ReleaseRecord } from './contract.ts'
import { websites } from './plugin.ts'
import { type Destination, type Provider, type Pin, type Route, type Target } from './deployment.ts'

export const ReleaseLog = websites.thingValue(Catalog, 'releases', {
  version: 1,
  schema: arr(ReleaseRecord),
  empty: [],
})
type Log = ReturnType<typeof ReleaseLog.at>
export type Journal = { log: Log; ctx: Parameters<Log['update']>[1] }
type Bound = Destination & { provider: Provider }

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
  live: Route | undefined,
  { request, candidate, artifact }: Static<typeof ReleaseRecord>['result'],
) {
  return !!request && samePin(live, { request, revision: candidate, artifact })
}

function samePin(route: Route | undefined, pin: Pin) {
  return (
    route?.request === pin.request &&
    route.revision === pin.revision &&
    route.artifact === pin.artifact
  )
}

// Status is target-scoped: even a restored, empty journal can have a live route.
export function history(journal: Journal, destination: Bound) {
  return coordinated(destination, async (): Promise<Static<typeof ReleaseHistory>> => {
    const rows = await recover(journal, destination)
    const { provider } = destination
    if (!provider.guarantees.reconcile) return { rows, status: { state: 'unsupported' } }
    const live = await provider.observe().catch(() => null)
    if (!live) return { rows, status: { state: live === null ? 'unknown' : 'absent' } }
    const health = await provider.healthy(live).then(
      (ok) => (ok ? 'healthy' : 'unhealthy'),
      () => 'unknown',
    )
    const receipt = rows.find((row) => live.request && row.result.request === live.request)
    const routed = !!receipt && matches(live, receipt.result)
    return {
      rows: rows.map((row) => {
        if (row !== receipt) return row
        return routed ? { ...row, routed: true } : { ...row, mismatch: true }
      }),
      status: {
        state: 'observed',
        revision: /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(live.revision) ? live.revision : undefined,
        artifact: /^sha256:[a-f0-9]{64}$/.test(live.artifact) ? live.artifact : undefined,
        health,
        mismatch: !routed,
      },
    }
  })
}

// Keep the original array operation for older clients. New clients read the
// independent target status instead of attributing skew to a historical row.
export function legacyRows({ rows, status }: Static<typeof ReleaseHistory>) {
  if (status.state === 'absent') return rows
  if (!rows.length && status.mismatch)
    throw invalid('args', 'Live route mismatch', { message: messages.message('routeMismatch') })
  const anchor = rows.find((row) => row.routed || row.mismatch) ?? rows[0]
  return rows.map((row) => row !== anchor ? row : {
    ...row,
    health: status.health ?? 'unknown',
    observedRevision: status.revision,
    mismatch: status.mismatch || undefined,
  })
}

// Only under coordinated(). A durable intent precedes Git CAS. A descriptor
// rename commits the switch even if Pi stopped before recording its receipt.
export async function recover(journal: Journal, destination: Bound) {
  const { id, target, provider } = destination
  const { log } = journal
  const rows = log.value.value.filter((row) => row.id === id && row.target === target)
  if (!provider.guarantees.reconcile) return rows
  for (const row of rows) {
    if (row.result.state !== 'promoting') continue
    const live = await provider.observe().catch(() => null)
    if (live === null) return rows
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

// An exception may mean that the acknowledgement was lost *after* switching.
// Leave the durable intent intact. Only a definitive observation can resolve it.
export async function switchRoute(
  provider: Provider,
  operation: 'promote' | 'restore',
  pin: Pin,
  authorize: () => Promise<void>,
) {
  try {
    const outcome = await provider[operation](pin, authorize)
    if (outcome !== 'live') return outcome
    const route = await provider.observe()
    if (samePin(route, pin)) return outcome
  } catch {
    // Do not pass provider diagnostics across the operation boundary.
  }
  return 'unknown' as const
}

export function replayReceipt({ result }: Static<typeof ReleaseRecord>, blocker?: string) {
  return result.state === 'promoting' ? uncertain(result, blocker) : result
}

export function uncertain(result: Static<typeof ReleaseRecord>['result'], blocker?: string) {
  return {
    ...result,
    state: 'promoting',
    message: blocker ?? 'Switch not verified. Refresh release history to reconcile.',
  }
}

export const unresolved =
  'Target status unknown. Refresh release history to reconcile before deploying.'
