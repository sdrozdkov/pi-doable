import type { Static } from '@earendil-works/pi-roam/v1'
import type { RevisionInput } from './contract.ts'
import { homeLabel, itemTags, signupNotice } from './legacy-edit.ts'
import { routePaths } from './website-source.ts'

type Model = Static<typeof RevisionInput>
export type Field = {
  tag: string; key: string; label: string; value: string; limit: number
  change?: (value: string) => void
}

const sectionPrefix = 'section.'
export const sectionKey = (section: string) => sectionPrefix + section
export const sectionIdFromKey = (key: string) => key.startsWith(sectionPrefix) ? key.slice(sectionPrefix.length) : undefined
export const itemBlockKey = (section: string, item: string) => `${sectionKey(section)}.item.${item}`
export const itemFieldKey = (section: string, item: string, run: 'title' | 'text') => `${sectionKey(section)}.${item}.${run}`

// Generator text runs, in source order. Keys use durable section and item
// identities, not array positions or DOM selectors. Never follow a user path.
export function fields(input: Model, index: number) {
  if (input.source && !input.pages.some(p => p.sections.length)) {
    const source = input.source
    const copy: Record<string,string> = JSON.parse(source.copy)
    const choices: Field[] = (['heading','description','cta'] as const).map(key => ({
      key, tag: '', label: key, value: input[key], limit: key === 'description' ? 500 : key === 'heading' ? 120 : 80,
      change: value => { input[key] = value },
    }))
    for (const [id,value] of Object.entries(copy)) choices.push({
      tag: '', key: `copy.${id}`, label: `Copy · ${id}`, value, limit: 500,
      change: text => { copy[id] = text; source.copy = JSON.stringify(copy, null, 2) },
    })
    const unique = new Map<string,Field | null>()
    for (const f of choices) unique.set(f.value, unique.has(f.value) ? null : f)
    return choices.filter(f => f.value.trim() && unique.get(f.value))
  }
  const runs: Field[] = []
  function add(tag: string, key: string, label: string, value: string, limit = 0, change?: Field['change']) {
    if (!/^[a-z0-9.-]+$/.test(key) || !/^[a-zA-Z0-9 ·-]+$/.test(label)) throw Error('Unsupported mapping')
    runs.push({ tag, key, label, value, limit, change })
  }
  add('a', 'home', 'Navigation · Home', homeLabel)
  for (const p of input.pages) add('a', 'nav.' + p.slug, 'Navigation · ' + p.slug, p.title)
  const page = input.pages[index - 1]
  if (page) {
    // Also used in navigation and page metadata.
    add('h1', 'page', 'Page · Heading', page.title)
  } else {
    add('h1', 'heading', 'Hero · Heading', input.heading, 120, v => input.heading = v)
    add('p', 'description', 'Hero · Description', input.description, 500, v => input.description = v)
    const signup = input.signup
    if (signup) {
      add('p', 'notice', 'Signup · Notice', signupNotice)
      add('label', 'label', 'Signup · Label', signup.label, 80, v => signup.label = v)
    }
    add(signup ? 'button' : 'a', 'cta', 'Hero · Action', input.cta, 80, v => input.cta = v)
  }
  for (const section of page ? page.sections : input.home ?? []) {
    const key = sectionKey(section.id)
    add('h2', key, section.id + ' · Heading', section.heading, 80, v => section.heading = v)
    const tags = itemTags(section.kind)
    for (const item of section.items) {
      const name = section.id + ' · ' + item.id
      add(tags.title, itemFieldKey(section.id, item.id, 'title'), name + ' · Title', item.title, 80, v => item.title = v)
      add(tags.text, itemFieldKey(section.id, item.id, 'text'), name + ' · Text', item.text, 320, v => item.text = v)
    }
  }
  return runs
}

export function resolveField(input: Model, route: string, key: string) {
  const index = routePaths(input).indexOf(route)
  if (index < 0) return
  const matches = fields(input, index).filter(field => field.key === key)
  if (matches.length === 1) return matches[0]
}

// Whole-element targets are deliberately separate from field keys and labels.
// Only route-specific generator structure provides an identity.
export function blocks(input: Model, route: string) {
  const index = routePaths(input).indexOf(route)
  if (index < 0) return []
  const result: { key: string; label: string }[] = []
  if (index === 0) result.push({ key: 'hero', label: 'Hero' })
  for (const section of (index === 0 ? input.home ?? [] : input.pages[index - 1].sections)) {
    const key = sectionKey(section.id)
    result.push({ key, label: `Section · ${section.id}` })
    for (const item of section.items) {
      result.push({ key: itemBlockKey(section.id, item.id), label: `${section.id} · ${item.id}` })
    }
  }
  return result
}

export function resolveBlock(input: Model, route: string, key: string) {
  const matches = blocks(input, route).filter(block => block.key === key)
  if (matches.length === 1) return matches[0]
}

// Snapshot only display coordinates. Never copy a review candidate to a new
// checkpoint or depend on a retained frame's live state after refresh.
export function restoredDisplay(input: Model, state: Record<string, unknown>, previous: string) {
  const inherited = state[`display:${previous}`]
  const view = state[`view:${previous}`] ?? inherited
  const pick = state[`pick:${previous}`] ?? inherited // false explicitly clears selection
  if (!view || typeof view !== 'object') return {}
  const { route, size: width, top } = view as Record<string, unknown>
  const size = width === '390' || width === '768' ? width : 'Fit'
  if (typeof route !== 'string' || !routePaths(input).includes(route)) return { size }
  const display = { route, size, top: typeof top === 'number' && Number.isFinite(top) ? top : 0 }
  if (!pick || typeof pick !== 'object' || !('route' in pick) || pick.route !== route ||
      !('key' in pick) || typeof pick.key !== 'string') return display
  const field = resolveField(input, route, pick.key)
  return field ? { ...display, key: field.key } : display
}
