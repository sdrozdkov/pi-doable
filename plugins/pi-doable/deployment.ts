export type Target = 'staging' | 'production'

// Owner configuration. Preserve implicit local staging on existing installations.
export function enabled(target: Target) {
  return target === 'production'
    ? process.env.PI_DOABLE_PRODUCTION === 'local'
    : (process.env.PI_DOABLE_STAGING ?? 'local') === 'local'
}

export type Destination = { repo: string; id: string; target: Target }
export type Pin = { request: string; artifact: string; revision: string }
// Older Compose routes may predate request IDs. Never send a provider object to Pi clients.
export type Route = Omit<Pin, 'request'> & { request?: string; instance: string }
export type Outcome = 'live' | 'health' | 'startup' | 'access' | 'route'
export type Switch = (pin: Pin, authorize: () => Promise<void>) => Promise<Outcome>
export interface Provider {
  guarantees: Record<'restore' | 'reconcile' | 'pinned' | 'atomicHealth', boolean>
  // Definitive after a switch, including a thrown/lost acknowledgement. Reject
  // while indeterminate; undefined means no route and no delayed switch possible.
  observe(): Promise<Route | undefined>
  healthy(route: Route): Promise<boolean>
  available(artifact: string): Promise<boolean>
  // Gate the exact image on health, await core authorization immediately before
  // switching, and retain the request as part of the atomic route receipt.
  // Non-live outcomes must leave the previous route untouched.
  promote: Switch
  restore: Switch
  // Optional, server-only private ingress. Not part of a receipt.
  ingress?(route: Route, origin: string): Promise<{ host: URL; address: string; key: string }>
}
export type Resolve = (destination: Destination) => Provider

export function identity(route?: Route) {
  return route && JSON.stringify([route.instance, route.request, route.revision, route.artifact])
}

export function unsupported({ guarantees: g }: Provider) {
  if (!g.reconcile) return 'Reconciliation unsupported. Restore target recovery before deploying.'
  if (!(g.restore && g.pinned && g.atomicHealth))
    return 'Unsupported target. Require pinned artifacts, atomic healthy switches, recovery and rollback.'
}

export const missing = 'Image missing or unavailable. Restore the original artifact by digest.'

// A read cannot recover a promotion or establish health.
export async function observeRoute(provider: Provider) {
  if (!provider.guarantees.reconcile) return { state: 'unsupported' } as const
  try {
    const route = await provider.observe()
    return route === undefined ? { state: 'absent' } as const : { state: 'observed', route } as const
  } catch {
    return { state: 'unknown' } as const
  }
}

// Discovery reads only the route. No recovery, health checks or private ingress.
export async function discoveryRoute(resolve: Resolve, destination: Destination) {
  const { target } = destination
  const configuration = enabled(target) ? 'enabled'
    : target === 'production' && process.env.PI_DOABLE_PRODUCTION === undefined ? 'unconfigured' : 'disabled'
  const summary = { target, configuration } as const
  try {
    const { state } = await observeRoute(resolve(destination))
    return { ...summary, state }
  } catch {
    return { ...summary, state: 'unknown' } as const
  }
}
