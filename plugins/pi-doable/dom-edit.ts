import { DomUtils, parseDocument } from 'htmlparser2'
import postcss from 'postcss'
import type { Static } from '@earendil-works/pi-roam/v1'
import type { RevisionInput } from './contract.ts'
import { EDIT_HTML_TAGS, EDIT_INERT_ROLES, type EditNode } from './edit-scene-contract.ts'
import { fields } from './selection.ts'
import { secret } from './publish.ts'

type Element = ReturnType<typeof DomUtils.getElementsByTagName>[number]
type Box = Exclude<EditNode, { tag: 'text' }>
const tags = new Set<string>(EDIT_HTML_TAGS)
const roles = new Set<string>(EDIT_INERT_ROLES)
const skip = new Set(['script','style','link','meta','template','noscript','iframe','object','embed','source','head','base','title'])

// Rebuild from the actual response for each route, not an expected component
// tree. No parsed attributes, handlers or DOM nodes are sent to the client.
export function projectDOM(html: string, input: Static<typeof RevisionInput>, route: string, index: number) {
  const document = parseDocument(html)
  const root = DomUtils.getElementsByTagName('body', document.children)[0] ??
    DomUtils.getElementsByTagName('main', document.children)[0]
  if (!root) throw Error('Missing page')
  const nodes: EditNode[] = []
  const add = (node: EditNode) => {
    if (nodes.length >= 5000) throw Error('Page too large')
    return nodes.push(node) - 1
  }
  function visit(el: Element, path: string, ancestors: string[]): number {
    if (ancestors.length > 32) throw Error('Page too deep')
    const name = el.name
    const tag = tags.has(name) ? name as Box['tag'] : 'div'
    const box: Box = { tag, children: [] }
    if (roles.has(name)) box.node = name as Box['node']
    const cls = el.attribs.class?.split(/\s+/).filter(s => /^[a-zA-Z0-9_-]+$/.test(s)).join(' ')
    if (cls && cls.length <= 256) box.className = cls
    const label = [name.replace(/[^a-z0-9-]/gi,''), cls?.replaceAll('_','-')].filter(Boolean).join(' ')
    const lineage = [...ancestors, label]
    box.block = { key: path, label: lineage.slice(-3).join(' · ').slice(-180) || 'Element' }
    const at = add(box)
    let position = 0
    for (const child of el.children) {
      if (DomUtils.isTag(child)) {
        position++
        if (!skip.has(child.name) && !Object.hasOwn(child.attribs, 'hidden'))
          box.children.push(visit(child, `${path}.${position}`, lineage))
      } else if (DomUtils.isText(child) && child.data) {
        if (secret.test(child.data)) throw Error('Unsupported page text')
        for (let i = 0; i < child.data.length; i += 500)
          box.children.push(add({ tag: 'text', text: child.data.slice(i, i + 500) }))
      }
    }
    return at
  }
  visit(root, 'dom', [])
  // Duplicate source values or repeated page text cannot identify one write.
  const runs = new Map<string, Extract<EditNode, { tag: 'text' }> | null>()
  for (const node of nodes) if (node.tag === 'text') runs.set(node.text, runs.has(node.text) ? null : node)
  for (const { value, key, label, limit } of fields(input, index)) {
    const run = runs.get(value)
    if (run && limit) run.field = { key, label, limit }
  }
  return { route, nodes }
}

// Reconstruct a subset of parsed declarations. No raw sheet, URLs, imports,
// host selectors, escapes or user-controlled attribute selectors reach Pi.
const property = /^(?:display|flex(?:-[a-z-]+)?|grid(?:-[a-z-]+)?|(?:align|justify|place)-[a-z-]+|(?:row-|column-)?gap|(?:min-|max-)?(?:width|height)|(?:padding|margin|border|font|text|overflow)(?:-[a-z-]+)?|background(?:-color)?|color|line-height|letter-spacing|white-space|box-sizing|box-shadow|aspect-ratio|opacity|order|--[a-z][a-z0-9-]*)$/
const allowedFunctions = new Set(['rgb','rgba','hsl','hsla','oklch','var','min','max','clamp','calc','repeat','minmax','linear-gradient','radial-gradient'])
export function editCSS(css: string) {
  const root = postcss.parse(css)
  const rules = (parent: typeof root | import('postcss').AtRule): string => (parent.nodes ?? []).map(rule => {
    if (rule.type === 'atrule' && parent === root && rule.name === 'media' && /^\((min|max)-width:\s*\d+(?:\.\d+)?(?:px|rem|em)\)$/.test(rule.params))
      return `@container ${rule.params}{${rules(rule)}}`
    if (rule.type !== 'rule' || (!/^[a-zA-Z0-9_., *+>~-]+$/.test(rule.selector) && rule.selector !== ':root')) return ''
    const selector = rule.selector.replace(/^(?:body|html|:root)$/, ':host')
    const body = rule.nodes.map(d => {
      if (d.type !== 'decl' || !property.test(d.prop) || !/^[a-zA-Z0-9#%_., +*/()\-]+$/.test(d.value) || d.value.includes('/*')) return ''
      if ([...d.value.matchAll(/([a-zA-Z0-9_-]+)\(/g)].some(m => !allowedFunctions.has(m[1]))) return ''
      return `${d.prop}:${d.value};`
    }).join('')
    return `${selector}{${body}}`
  }).join('')
  return rules(root)
}
