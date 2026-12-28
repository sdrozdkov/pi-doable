import type { Static } from '@earendil-works/pi-roam/v1'
import type { RevisionInput } from './contract.ts'
import { routePaths } from './compose.ts'

type Model = Static<typeof RevisionInput>
export type Field = {
  tag: string; key: string; label: string; value: string; limit: number
  change?: (value: string) => void
}

// Generator text runs, in source order. Keys use durable section and item
// identities, not array positions or DOM selectors. Never follow a user path.
export function fields(input: Model, index: number) {
  const runs: Field[] = []
  function add(tag: string, key: string, label: string, value: string, limit = 0, change?: Field['change']) {
    if (!/^[a-z0-9.-]+$/.test(key) || !/^[a-zA-Z0-9 ·-]+$/.test(label)) throw Error('Unsupported mapping')
    runs.push({ tag, key, label, value, limit, change })
  }
  add('a', 'home', 'Navigation · Home', 'Home')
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
      add('p', 'notice', 'Signup · Notice', 'Demo only · No data is sent or saved.')
      add('label', 'label', 'Signup · Label', signup.label, 80, v => signup.label = v)
    }
    add(signup ? 'button' : 'a', 'cta', 'Hero · Action', input.cta, 80, v => input.cta = v)
  }
  for (const section of page ? page.sections : input.home ?? []) {
    const key = 'section.' + section.id
    add('h2', key, section.id + ' · Heading', section.heading, 80, v => section.heading = v)
    for (const item of section.items) {
      const name = section.id + ' · ' + item.id
      const path = key + '.' + item.id
      const schedule = section.kind === 'schedule'
      add(schedule ? 'strong' : section.kind === 'faq' ? 'summary' : 'h3',
        path + '.title', name + ' · Title', item.title, 80, v => item.title = v)
      add(schedule ? 'li' : 'p', path + '.text', name + ' · Text', item.text, 320, v => item.text = v)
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
