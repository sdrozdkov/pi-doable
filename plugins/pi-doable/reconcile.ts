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

// A reversal replaces the base relation for that pair only. Additions have
// no base relation, so every observed placement must survive. Opposite
// placements and longer cycles both leave no eligible next sibling.
function siblingOrder(base: string[], mine: string[], shared: string[]) {
  function precedes(list: string[], a: string, b: string) {
    const index = list.indexOf(a)
    return index >= 0 && index < list.indexOf(b)
  }
  // Break ties between unrelated additions by stable ID, not editor role.
  const ids = [...new Set([...mine, ...shared])].sort()
  const pending = new Map(ids.map(id => [id, new Set<string>()]))
  for (const [list, other] of [[mine, shared], [shared, mine]]) {
    for (const [index, id] of list.entries()) {
      for (const prior of list.slice(0, index)) {
        if (precedes(base, prior, id) && precedes(other, id, prior)) continue
        pending.get(id)!.add(prior)
      }
    }
  }
  const result: string[] = []
  while (pending.size) {
    const next = [...pending].find(([, predecessors]) => !predecessors.size)
    if (!next) return undefined
    result.push(next[0])
    pending.delete(next[0])
    for (const predecessors of pending.values()) predecessors.delete(next[0])
  }
  return result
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
      const localOrder = order(mine), sharedOrder = order(shared)
      const label = `${path} order`
      const merged = siblingOrder(order(before), localOrder, sharedOrder)
      if (!merged) plan.conflicts.push(`${label}: ${describe(sharedOrder)} vs ${describe(localOrder)}`)
      const result = merged ?? localOrder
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
  if (!input.source && !input.pages.length) plan.conflicts.push('Home · navigation requires at least one page')
  for (const { slug, sections } of [...input.pages, { slug: 'Home', sections: input.home ?? [] }]) {
    if (!input.source && !sections.length && slug !== 'Home') plan.conflicts.push(`Page ${slug} requires at least one section`)
    for (const section of sections) {
      if (!section.items.length) plan.conflicts.push(`Page ${slug} · ${section.id} requires at least one item`)
    }
  }
  if (checkValue(RevisionInput, input)) plan.conflicts.push('Page or section limits')
  return input
}
