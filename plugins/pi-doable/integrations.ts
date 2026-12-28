import { randomUUID, createHash } from 'node:crypto'
import { lstat, mkdir, readFile, rename, writeFile, appendFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { PersonId } from '@earendil-works/pi-roam/v1'
import { validate, listWebsites } from './catalog.ts'
import { eventName, hookConnection } from './hook-event.ts'
import type { draftLocation } from './drafts.ts'

type Phase = 'client' | 'server' | 'hybrid' | 'build'
export type Integration = {
  version: 1
  operation: string
  phase: Phase
  schema: 'visit' | 'contact' | 'empty'
}
// Only these three operation/phase/schema tuples are activatable in preview.
type PreviewIntegration = Integration & (
  | { operation: 'track'; phase: 'client'; schema: 'visit' }
  | { operation: 'submit'; phase: 'server'; schema: 'contact' }
  | { operation: 'send'; phase: 'server'; schema: 'empty'; event: string }
)
type Connection = { version: 1; provider: 'mock' | 'development'; integration: PreviewIntegration }
type Binding = {
  version: 1
  site: string
  draft: string
  target: 'preview'
  connection: string
  operation: string
}
function testPort() {
  const port = Number(process.env.PI_DOABLE_TEST_PORT)
  return Number.isInteger(port) && port >= 1024 && port <= 65535 ? port : undefined
}
const policyPath = (repo: string, id: string) => join(storage(repo), id + '.json')
async function policy(repo: string, id: string): Promise<string[]> {
  const raw = await readFile(policyPath(repo, id), 'utf8').catch((e) => {
    if (e.code !== 'ENOENT') throw e
    return '[]'
  })
  const names = JSON.parse(raw)
  if (!Array.isArray(names) || !names.every((s) => typeof s === 'string' && eventName.test(s)))
    throw Error('Invalid policy')
  return names
}
async function audit(repo: string, person: PersonId, details: object) {
  await mkdir(storage(repo), { recursive: true, mode: 0o700 })
  await appendFile(
    join(storage(repo), 'audit.jsonl'),
    JSON.stringify({ person, time: Date.now(), ...details }) + '\n',
    { mode: 0o600 },
  )
}
async function auditedChange(
  repo: string,
  person: PersonId,
  details: object,
  persist: () => Promise<void>,
) {
  const request = { ...details, requestId: randomUUID() }
  await audit(repo, person, { ...request, status: 'requested' })
  try {
    await persist()
  } catch (error) {
    await audit(repo, person, { ...request, status: 'failed' })
    throw error
  }
  await audit(repo, person, { ...request, status: 'committed' })
}
async function replace(file: string, value: unknown) {
  const temp = file + '.' + randomUUID()
  await writeFile(temp, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' })
  await rename(temp, file)
}
export async function configureHook(
  repo: string,
  person: PersonId,
  { id, event, enabled }: { id: string; event: string; enabled: boolean },
) {
  if (
    !eventName.test(event) ||
    !(await listWebsites(repo)).some((website) => website.id === id) ||
    updating.has(id)
  )
    throw Error('Invalid hook')
  updating.add(id)
  try {
    const events = new Set(await policy(repo, id))
    if (enabled) {
      if (!testPort() || events.size >= 16) throw Error('Unavailable')
      events.add(event)
    } else events.delete(event)
    await auditedChange(repo, person, { site: id, event, enabled }, () =>
      replace(policyPath(repo, id), [...events]),
    )
  } finally {
    updating.delete(id)
  }
}
export function mockConnections() {
  const registry = new Map<string, Connection>([
    [
      'mock-analytics',
      {
        version: 1,
        provider: 'mock',
        integration: { version: 1, operation: 'track', phase: 'client', schema: 'visit' },
      },
    ],
  ])
  registry.set('mock-crm', {
    version: 1,
    provider: 'mock',
    integration: { version: 1, operation: 'submit', phase: 'server', schema: 'contact' },
  })
  return registry
}
async function approved(repo: string, id: string) {
  const registry = mockConnections()
  if (testPort())
    for (const event of await policy(repo, id))
      registry.set(hookConnection(event), {
        version: 1,
        provider: 'development',
        integration: { version: 1, operation: 'send', phase: 'server', schema: 'empty', event },
      })
  return registry
}
const storage = (repo: string) =>
  join(
    resolve(repo) + '.integrations',
    createHash('sha256').update(process.env.PI_DOABLE_PROJECT!).digest('hex'),
  )
async function manifest(src: string, id: string) {
  const file = join(src, '..', 'landing.json')
  const stat = await lstat(file)
  if (!stat.isFile() || stat.size > 16384) throw Error('Unsafe manifest')
  const value = JSON.parse(await readFile(file, 'utf8'))
  validate(value, id)
  return { file, value, refs: value.bindings as string[] }
}
const updating = new Set<string>()
type DraftScope = ReturnType<typeof draftLocation>
async function authorized(scope: DraftScope, refs: string[], registry: Map<string, Connection>) {
  const { repo, key, id } = scope
  const active = new Map<string, PreviewIntegration>()
  for (const [name, config] of registry) {
    if (!refs.includes(name)) continue
    const data = await readFile(join(storage(repo), key + '-' + name + '.json'), 'utf8').catch(
      () => 'null',
    )
    const binding: Binding | null = JSON.parse(data)
    if (
      binding?.version === config.version &&
      binding.site === id &&
      binding.draft === key &&
      binding.target === 'preview' &&
      binding.connection === name &&
      binding.operation === config.integration.operation
    )
      active.set(name, config.integration)
  }
  return active
}

export async function connections(
  scope: DraftScope & { person: PersonId },
  change?: { connection: string; enabled: boolean },
) {
  const { repo, key, src, person, id } = scope
  if (updating.has(key)) throw Error('Busy')
  updating.add(key)
  try {
    const { file, value, refs } = await manifest(src, id)
    const registry = await approved(repo, id)
    const available = [...registry.keys()]
    async function listing(selected: string[]) {
      const active = await authorized(scope, selected, registry)
      return {
        available,
        bound: [...active.keys()],
        inactive: selected.filter((name) => !active.has(name)),
      }
    }
    if (!change) return await listing(refs)
    const { connection, enabled } = change
    const config = registry.get(connection)
    if (!config && (enabled || !refs.includes(connection))) throw Error('Not approved')
    const selected = new Set(refs)
    if (enabled) selected.add(connection)
    else selected.delete(connection)
    value.bindings = [...selected]
    const binding: Binding = {
      version: 1,
      site: id,
      draft: key,
      target: 'preview',
      connection,
      operation: config?.integration.operation ?? 'remove',
    }
    await auditedChange(repo, person, { binding, enabled }, async () => {
      const permission = join(storage(repo), key + '-' + connection + '.json')
      // A crash between writes can leave a reference without permission, never a new live grant.
      if (enabled) await replace(file, value)
      await replace(permission, enabled ? binding : null)
      if (!enabled) await replace(file, value)
    })
    return await listing([...selected])
  } finally {
    updating.delete(key)
  }
}

function exact(value: unknown, fields: string[]): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === fields.length &&
    fields.every((field) => Object.hasOwn(value, field))
  )
}
async function webhook(site: string, event: string) {
  const port = testPort()
  if (!port) throw Error('Not configured')
  const response = await fetch(`http://127.0.0.1:${port}/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ site, event }),
    signal: AbortSignal.timeout(2000),
    redirect: 'error',
  })
  await response.body?.cancel()
  if (!response.ok) throw Error('Not delivered')
}

// Grant closure, never a client-provided project, target, or file path.
export function previewIntegrations(scope: DraftScope) {
  const { repo, src, id } = scope
  const contacts = new Set<string>()
  let requests = 0,
    resetAt = 0
  return async (body: unknown) => {
    if (Date.now() > resetAt) {
      requests = 0
      resetAt = Date.now() + 60000
    }
    if (++requests > 60) throw Error('Limit')
    const { refs } = await manifest(src, id)
    const registry = await approved(repo, id)
    const active = await authorized(scope, refs, registry)
    if (exact(body, ['version', 'operation']) && body.version === 1 && body.operation === 'list')
      return [...active.keys()]
    if (
      !exact(body, ['version', 'connection', 'phase', 'operation', 'input']) ||
      typeof body.connection !== 'string'
    )
      throw Error('Invalid')
    const { connection, input } = body
    const spec = active.get(connection)
    if (
      !spec ||
      body.version !== spec.version ||
      body.operation !== spec.operation ||
      body.phase !== spec.phase
    )
      throw Error('Inactive')
    if (spec.schema === 'contact') {
      if (
        !exact(input, ['email']) ||
        typeof input.email !== 'string' ||
        !/^[a-z0-9._+-]{1,64}@example\.invalid$/i.test(input.email) ||
        contacts.size >= 100
      )
        throw Error('Invalid contact')
      contacts.add(input.email.toLowerCase())
      return { count: contacts.size }
    }
    if (spec.phase === 'client') {
      if (!exact(input, ['event']) || input.event !== 'visit') throw Error('Invalid event')
    } else if (spec.phase === 'server' && exact(input, [])) await webhook(id, spec.event)
    else throw Error('Unexpected phase or input')
    return { ok: true }
  }
}
