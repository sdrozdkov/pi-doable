import { git, isReference, validate } from './catalog.ts'
import { mockConnections } from './integrations.ts'

// Owner configuration is scoped to the server's single project, never the draft.
// v1 pins the complete contract: client track(visit) or server submit(contact).
const registry = mockConnections()
function policy(): unknown[] {
  try {
    const grants = JSON.parse(process.env.PI_DOABLE_RELEASE_BINDINGS ?? '[]')
    return Array.isArray(grants) ? grants : []
  } catch {
    return []
  }
}

export async function checkBindings(repo: string, revision: string, site: string, target: string) {
  const manifest = JSON.parse(await git(repo, ['show', `${revision}:sites/${site}/landing.json`]))
  if (!Array.isArray(manifest?.bindings)) return { error: 'Missing or invalid bindings list.' }
  const invalid = manifest.bindings.findIndex((value: unknown) => !isReference(value))
  if (invalid >= 0)
    return { error: `Invalid binding #${invalid + 1}. Use a connection reference only.` }
  validate(manifest, site)
  const grants = policy()
  const refs: string[] = manifest.bindings
  const seen = new Set<string>()
  for (const ref of refs) {
    if (seen.has(ref)) return { error: `Duplicate binding for ${ref}. Keep one reference.` }
    seen.add(ref)
    const config = registry.get(ref)
    if (
      !config ||
      !grants.some((value) => {
        if (!value || typeof value !== 'object' || Object.keys(value).length !== 5) return false
        const grant = value as Record<string, unknown>
        return (
          grant.version === config.version &&
          grant.site === site &&
          grant.target === target &&
          grant.connection === ref &&
          grant.operation === config.integration.operation
        )
      })
    )
      return { error: `${ref} is not approved for ${target}. Remove it or ask the host owner.` }
  }
  return { check: ['Bindings', ...refs].join(' · ') }
}
