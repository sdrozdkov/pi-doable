import { randomUUID } from 'node:crypto'
import type { Static } from '@earendil-works/pi-roam/v1'
import type { Release } from './contract.ts'
import type { Scope } from './publish.ts'
import { coordinated, matches, published, record, recover, type Journal } from './releases.ts'
import { current, deploy, retained } from './staging.ts'
import { checkBindings } from './release-bindings.ts'

type Result = Static<typeof Release>
const pending = new Map<string, { scope: string; previous?: string; expires: number }>()

// The browser selects a receipt, never a Docker reference or a Git revision.
export function redeploy(scope: Scope & { journal: Journal }, source: string, request?: string) {
  return coordinated(scope, async (): Promise<Result> => {
    const { repo, workspace, person: actor, id, target, journal, authorize } = scope
    const denied: Result = {
      state: 'blocked',
      message: 'Review the release again. Confirmation expired or invalid.',
      checks: [],
      artifact: '',
      candidate: '',
      shared: '',
    }
    if ((await authorize()) !== repo) return denied
    const rows = await recover(journal, scope)
    const key = JSON.stringify([repo, workspace, actor, id, target, source])
    const job = request === undefined ? undefined : pending.get(request)
    if (request !== undefined) {
      const receipt = rows.find(
        (row) =>
          row.actor === actor && row.result.source === source && row.result.request === request,
      )
      if (receipt) return receipt.result
      if (!job || job.scope !== key || job.expires < Date.now()) return denied
    }
    const prior = rows.find((row) => row.result.request === source)?.result
    const retry = prior?.state === 'blocked' && prior.merged
    if (!prior || (prior.state !== 'live' && !retry))
      return { ...denied, message: 'Not an eligible release for this target.' }
    const live = await current(repo, id, target).catch(() => null)
    if (live === null)
      return {
        ...denied,
        message: 'Cannot read the target route. Check server storage before retrying.',
      }
    if (request === undefined && matches(live, prior))
      return { ...denied, message: 'This release is already routed.' }
    const previous = live && JSON.stringify([live.project, live.request, live.revision, live.artifact])
    const warning = live && !rows.some((row) => matches(live, row.result))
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
    const missing =
      'Local image missing or unavailable. Check Docker and restore the original image by digest.'
    if (request === undefined) {
      if (!(await retained(repo, artifact)))
        return { ...result, state: 'blocked', message: missing }
      if (pending.size >= 128) pending.delete(pending.keys().next().value!)
      pending.set(result.request!, { scope: key, previous, expires: Date.now() + 600000 })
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
    if (!(await retained(repo, artifact))) return block(missing)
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
    const outcome = await deploy(
      { repo, id, target, revision: candidate, artifact, request },
      async () => {
        revoked = (await approvals()).error
        if (revoked !== undefined) throw Error('Approval changed')
        return authorize()
      },
    )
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
