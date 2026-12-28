import { isDeepStrictEqual as equal } from 'node:util'
import { checkValue, type Static } from '@earendil-works/pi-roam/v1'
import { RevisionInput, type ApplyPlan } from './contract.ts'

type Model = Static<typeof RevisionInput>
type Entry = { slug?: string; id?: string }
const key = (row: Entry) => row.slug ?? row.id!
function describe(value: unknown): string {
  if (value === undefined) return 'removed'
  if (Array.isArray(value)) return value.map(describe).join(' · ')
  if (value && typeof value === 'object') {
    return Object.entries(value).map(([field, entry]) => `${field}: ${describe(entry)}`).join('; ')
  }
  return String(value)
}

export function pick<T>(plan: Static<typeof ApplyPlan>, label: string, before: T, mine: T, shared: T): T {
  const changed = !equal(shared, before)
  if (changed) plan.newer.push(`${label}: ${describe(shared)}`)
  if (equal(mine, before) || equal(mine, shared)) return shared
  if (changed) plan.conflicts.push(label)
  plan.changes.push(shared === undefined ? `Add ${label} · ${describe(mine)}` :
    `${label}: ${describe(shared)} → ${describe(mine)}`)
  return mine
}

// Compare stable page, section and item IDs, not compiler output (one new
// page changes every navigation bar). Delete vs edit is never auto-resolved.
export function reconcile(plan: Static<typeof ApplyPlan>, base: Model, local: Model, current: Model) {
  function merge(path: string, before: unknown, mine: unknown, shared: unknown): unknown {
    if (Array.isArray(before) && Array.isArray(mine) && Array.isArray(shared)) {
      const ids = [...new Set([...shared, ...mine, ...before].map(key))]
      const rows = new Map<string, unknown>()
      for (const id of ids) {
        const at = (list: Entry[]) => list.find(row => key(row) === id)
        const value = merge(`${path} ${id}`, at(before), at(mine), at(shared))
        if (value !== undefined) rows.set(id, value)
      }
      const order = (list: Entry[]) => list.map(key).filter(id => rows.has(id))
      const common = (list: Entry[]) => order(list).filter(id => [mine, shared].every(l => l.some(row => key(row) === id)))
      const original = common(before), localOrder = common(mine), sharedOrder = common(shared)
      const existing = (id: string) => original.includes(id)
      const localMove = !equal(localOrder.filter(existing), original)
      const sharedMove = !equal(sharedOrder.filter(existing), original)
      // Both chose a placement for each joint addition. Compare which siblings
      // precede it, not their order: one side may have reordered old rows.
      const preceding = (list: string[], id: string) => new Set(list.slice(0, list.indexOf(id)))
      const placementConflict = localOrder.some(id => !existing(id) &&
        !equal(preceding(localOrder, id), preceding(sharedOrder, id)))
      const label = `${path} order`
      if (placementConflict || (localMove && sharedMove && !equal(localOrder, sharedOrder))) {
        plan.conflicts.push(`${label}: ${describe(sharedOrder)} vs ${describe(localOrder)}`)
      }
      const sequence = localMove || placementConflict ? localOrder : sharedOrder
      // Insert independently added entries beside their preceding sibling.
      const result = [...sequence]
      for (const list of [mine, shared]) {
        let cursor = 0
        for (const id of order(list)) {
          if (!result.includes(id)) result.splice(cursor, 0, id)
          cursor = result.indexOf(id) + 1
        }
      }
      if (!equal(before.map(key), shared.map(key))) plan.newer.push(`${label}: ${describe(shared.map(key))}`)
      if (!equal(shared.map(key), result)) plan.changes.push(`${label}: ${describe(shared.map(key))} → ${describe(result)}`)
      return result.map(id => rows.get(id))
    }
    if ([before, mine, shared].every(v => v && typeof v === 'object' && !Array.isArray(v))) {
      const fields = [before, mine, shared] as Record<string, unknown>[]
      const entries = [...new Set(fields.flatMap(Object.keys))].map(field => {
        const label = path ? `${path} · ${field}` : field === 'pages' ? 'Page' : `Home · ${field}`
        return [field, merge(label, fields[0][field], fields[1][field], fields[2][field])]
      })
      return Object.fromEntries(entries.filter(([,v]) => v !== undefined))
    }
    return pick(plan, path, before, mine, shared)
  }
  const clean = (input: Model) => ({ ...input, assumptions: 'Started from the Shared revision.', home: input.home ?? [] })
  const input = merge('', clean(base), clean(local), clean(current)) as Model
  if (!input.home?.length) delete input.home
  if (!input.pages.length) plan.conflicts.push('Home · navigation requires at least one page')
  for (const { slug, sections } of [...input.pages, { slug: 'Home', sections: input.home ?? [] }]) {
    if (!sections.length && slug !== 'Home') plan.conflicts.push(`Page ${slug} requires at least one section`)
    for (const section of sections) {
      if (!section.items.length) plan.conflicts.push(`Page ${slug} · ${section.id} requires at least one item`)
    }
  }
  if (checkValue(RevisionInput, input)) plan.conflicts.push('Page or section limits')
  return input
}
