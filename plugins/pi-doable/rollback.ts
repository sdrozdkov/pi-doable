import { randomUUID } from 'node:crypto'
import type { Static } from '@earendil-works/pi-roam/v1'
import type { Release } from './contract.ts'
import type { Scope } from './publish.ts'
import {
  unresolved,
  switchRoute,
  uncertain,
  coordinated,
  matches,
  published,
  record,
  recover,
  type Journal,
} from './releases.ts'
import { missing, unsupported, identity } from './deployment.ts'
import { Confirmations } from './confirmations.ts'
import { checkBindings } from './release-bindings.ts'

type Result = Static<typeof Release>
const pending = new Confirmations<{ scope: string; previous?: string }>()

// The browser selects a receipt, never a Docker reference or a Git revision.
export function redeploy(scope: Scope & { journal: Journal }, source: string, request?: string) {
  return coordinated(scope, async (): Promise<Result> => {
    const { repo, workspace, person: actor, id, target, journal, authorize, provider } = scope
    const denied: Result = {
      state: 'blocked',
      message: 'Review the release again. Confirmation expired or invalid.',
      checks: [],
      artifact: '',
      candidate: '',
      shared: '',
    }
    if ((await authorize()) !== repo) return denied
    const blocker = unsupported(provider)
    const rows = await recover(journal, scope)
    const key = JSON.stringify([repo, workspace, actor, id, target, source])
    const job = request === undefined ? undefined : pending.get(request)
    if (request !== undefined) {
      const receipt = rows.find(
        (row) =>
          row.actor === actor && row.result.source === source && row.result.request === request,
      )
      if (receipt)
        return receipt.result.state === 'promoting'
          ? uncertain(receipt.result, blocker)
          : receipt.result
      if (!job || job.scope !== key || job.expired()) return denied
    }
    if (rows.some((row) => row.result.state === 'promoting'))
      return { ...denied, message: blocker ?? unresolved }
    if (blocker) return { ...denied, message: blocker }
    const prior = rows.find((row) => row.result.request === source)?.result
    const retry = prior?.state === 'blocked' && prior.merged
    if (!prior || (prior.state !== 'live' && !retry))
      return { ...denied, message: 'Not an eligible release for this target.' }
    const live = await provider.observe().catch(() => null)
    if (live === null)
      return {
        ...denied,
        message: 'Cannot read the target route. Check server storage before retrying.',
      }
    if (request === undefined && matches(live, prior))
      return { ...denied, message: 'This release is already routed.' }
    const previous = identity(live)
    const warning =
      live && !rows.some((row) => matches(live, row.result))
        ? 'Live route mismatch: no matching release receipt. '
        : ''
    const label = retry ? 'Retry' : 'Rollback'
    const { candidate, artifact, shared } = prior
    const result: Result = {
      request: request ?? randomUUID(),
      source,
      action: retry ? 'retry' : 'rollback',
      candidate,
      artifact,
      shared,
      state: 'ready',
      message: live
        ? `${warning}Replace ${target} revision ${live.revision.slice(0, 10)} with this image?`
        : `Deploy this image to ${target}?`,
      checks: [],
    }
    if (request === undefined) {
      if (!(await provider.available(artifact).catch(() => false)))
        return { ...result, state: 'blocked', message: missing }
      pending.set(result.request!, { scope: key, previous })
      return result
    }
    pending.delete(request)
    const at = new Date().toISOString()
    const save = async (receipt: Result) => {
      await record(journal, { id, target, at, actor, result: receipt })
      return receipt
    }
    const block = (message: string) => save({ ...result, state: 'blocked', message })
    if (!job || job.previous !== previous)
      return block('Deployment changed. Review release history again.')
    if (!(await provider.available(artifact).catch(() => false))) return block(missing)
    result.checks.push('Image digest')
    const approvals = () =>
      checkBindings(repo, candidate, id, target).catch(() => ({
        error: 'Cannot verify bindings. Check the stored Git revision before trying again.',
      }))
    const bindings = await approvals()
    if (bindings.error !== undefined) return block(bindings.error)
    result.checks.push(bindings.check)
    await save({ ...result, state: 'promoting', message: `${label} in progress.` })
    let revoked: string | undefined
    const outcome = await switchRoute(
      provider,
      'restore',
      { revision: candidate, artifact, request },
      async () => {
        revoked = (await approvals()).error
        if (revoked !== undefined) throw Error('Approval changed')
        if ((await authorize()) !== repo) throw Error('Access changed')
      },
    )
    if (outcome === 'unknown') return uncertain(result)
    if (outcome === 'live') return save(published(result, target))
    const reason = {
      access: 'Access changed. Verify your project role and target permissions.',
      startup: 'Could not start the image. Check Docker and the Compose template.',
      route: 'Could not switch the route. Check server storage and permissions.',
      health: 'Health check failed. Check server rendering and Docker.',
    }[outcome]
    return block(`${label} failed. Previous route kept. ${revoked ?? reason}`)
  })
}
