import { DomUtils, parseDocument } from 'htmlparser2'
import postcss from 'postcss'
import type { Static } from '@earendil-works/pi-roam/v1'
import type { RevisionInput } from './contract.ts'
import { EDIT_HTML_TAGS, EDIT_INERT_ROLES, EDIT_SVG_SHAPES, EDIT_SVG_PROPS, svgAttribute, validEditSvgProps, type EditNode } from './edit-scene-contract.ts'
import { fields } from './selection.ts'
import { secret } from './publish.ts'

type Element = ReturnType<typeof DomUtils.getElementsByTagName>[number]
type Box = Exclude<EditNode, { tag: 'text' }>
const tags = new Set<string>(EDIT_HTML_TAGS)
const shapes = new Map(EDIT_SVG_SHAPES.map(tag => [tag === 'svgText' ? 'text' : tag.toLowerCase(), tag]))
const roles = new Set<string>(EDIT_INERT_ROLES)
const skip = new Set(['script','style','link','meta','template','noscript','iframe','object','embed','source','head','base','title'])

// Rebuild from the actual response for each route, not an expected component
// tree. Rebuild attributes only from the inert schema, never from raw markup.
export function projectDOM(html: string, input: Static<typeof RevisionInput>, route: string, index: number, inline: Map<string, string>) {
  const document = parseDocument(html)
  const root = DomUtils.getElementsByTagName('body', document.children)[0] ??
    DomUtils.getElementsByTagName('main', document.children)[0]
  if (!root) throw Error('Missing page')
  const nodes: EditNode[] = []
  const add = (node: EditNode) => {
    if (nodes.length >= 5000) throw Error('Page too large')
    return nodes.push(node) - 1
  }
  // Allocate opaque local ids for gradients only. No href, use, animation,
  // foreignObject, filter, embedded image or arbitrary URL can cross here.
  const gradients = new Map<string, string>()
  for (const name of ['lineargradient','radialgradient']) {
    for (const el of DomUtils.getElementsByTagName(name, [root])) {
      const id = el.attribs.id
      if (id && !gradients.has(id)) gradients.set(id, 'edit-gradient-' + gradients.size)
    }
  }
  function graphic(el: Element) {
    const attrs: Record<string, string> = {}
    for (const key of EDIT_SVG_PROPS) {
      let value = el.attribs[svgAttribute(key).toLowerCase()]
      if (!value) continue
      if (key === 'id') {
        if (!['lineargradient','radialgradient'].includes(el.name)) continue
        value = gradients.get(value) ?? ''
      } else if (value.includes('url(')) {
        const ref = /^url\(#([^()]+)\)$/.exec(value)?.[1]
        if (!ref || !gradients.has(ref) || (key !== 'fill' && key !== 'stroke')) continue
        value = `url(#${gradients.get(ref)})`
      }
      if (validEditSvgProps({ [key]: value })) attrs[key] = value
    }
    return attrs
  }
  const decorative = new Set<number>()
  function visit(el: Element, path: string, ancestors: string[], inSvg = false): number {
    if (ancestors.length > 32) throw Error('Page too deep')
    const name = el.name
    const svg = inSvg || name === 'svg'
    const tag = inSvg ? shapes.get(name)! : name === 'svg' || tags.has(name) ? name as Box['tag'] : 'div'
    const box: Box = { tag, children: [] }
    if (svg) box.svg = graphic(el)
    if (roles.has(name)) box.node = name as Box['node']
    const cls = el.attribs.class?.split(/\s+/).filter(s => /^[a-zA-Z0-9_-]+$/.test(s)).join(' ')
    if (cls && secret.test(cls)) throw Error('Unsupported page class')
    if (cls && cls.length <= 256) box.className = cls
    if (el.attribs.style) {
      const declarations = inlineStyle(el.attribs.style)
      if (declarations) {
        if (!inline.has(declarations)) inline.set(declarations, `edit-inline-${inline.size}`)
        const combined = [box.className, inline.get(declarations)].filter(Boolean).join(' ')
        if (combined.length <= 256) box.className = combined
      }
    }
    const label = [name.replace(/[^a-z0-9-]/gi,''), cls?.replaceAll('_','-')].filter(Boolean).join(' ')
    const lineage = [...ancestors, label]
    if (!inSvg) box.block = { key: path, label: lineage.slice(-3).join(' · ').slice(-180) || 'Element' }
    const at = add(box)
    let position = 0
    for (const child of el.children) {
      if (DomUtils.isTag(child)) {
        position++
        if (svg && (!shapes.has(child.name) || tag === 'svgText')) continue
        if (!skip.has(child.name) && !Object.hasOwn(child.attribs, 'hidden'))
          box.children.push(visit(child, `${path}.${position}`, lineage, svg))
      } else if (DomUtils.isText(child) && child.data) {
        if (svg && tag !== 'svgText') continue
        if (secret.test(child.data)) throw Error('Unsupported page text')
        for (let i = 0; i < child.data.length; i += 500) {
          if (svg) decorative.add(nodes.length)
          box.children.push(add({ tag: 'text', text: child.data.slice(i, i + 500) }))
        }
      }
    }
    return at
  }
  visit(root, 'dom', [])
  // Duplicate source values or repeated page text cannot identify one write.
  const runs = new Map<string, Extract<EditNode, { tag: 'text' }> | null>()
  for (const [i, node] of nodes.entries()) if (node.tag === 'text') runs.set(node.text, decorative.has(i) || runs.has(node.text) ? null : node)
  for (const { value, key, label, limit } of fields(input, index)) {
    const run = runs.get(value)
    if (run && limit) run.field = { key, label, limit }
  }
  return { route, nodes }
}

// Reconstruct only parsed declarations. No raw sheet, URLs, imports, escapes,
// arbitrary strings, host selectors or user-controlled attributes reach Pi.
const property = /^(?:display|flex(?:-[a-z-]+)?|grid(?:-[a-z-]+)?|(?:align|justify|place)-[a-z-]+|(?:row-|column-)?gap|(?:min-|max-)?(?:width|height)|(?:padding|margin|border|font|text|overflow)(?:-[a-z-]+)?|background(?:-color|-image|-clip|-position|-repeat|-size|-origin)?|-webkit-(?:background-clip|text-fill-color|text-stroke)|color|line-height|letter-spacing|white-space|box-sizing|box-shadow|aspect-ratio|opacity|order|position|inset|left|right|top|bottom|z-index|transform(?:-origin)?|vertical-align|list-style(?:-type)?|fill|stroke(?:-width)?|--[a-zA-Z][a-zA-Z0-9-]*)$/
const allowedFunctions = new Set(['rgb','rgba','hsl','hsla','oklch','color-mix','var','min','max','clamp','calc','repeat','minmax',
  'linear-gradient','radial-gradient','conic-gradient','repeating-linear-gradient','repeating-radial-gradient',
  'translate','translateX','translateY','translate3d','rotate','scale','scaleX','scaleY','skew','skewX','skewY'])

function declarations(nodes: postcss.ChildNode[]) {
  return nodes.map(d => {
    if (d.type !== 'decl' || !property.test(d.prop)) return ''
    let value = d.value.replace(/\s+/g,' ')
    if (d.prop === 'font-family' || d.prop === 'font') value = value.replace(/(["'])([\w -]+)\1/g, '$2')
    if (!/^[a-zA-Z0-9#%_., +*/()\-]+$/.test(value) || value.includes('/*')) return ''
    if ([...value.matchAll(/(?<![\w-])([\w-]+)\(/g)].some(m => !allowedFunctions.has(m[1]))) return ''
    if (secret.test(d.prop + ':' + value)) return ''
    if (d.prop === 'position' && !/^(static|relative|absolute)$/.test(value)) return ''
    // Keep generated variables separate from Pi theme tokens and Edit controls.
    const variable = (text: string) => text.replace(/--(?!brand-)/g,'--website-')
    value = variable(value).replace(/(\d)(?:[ds])?vw\b/g,'$1cqw').replace(/\b100[ds]?vh\b/g,'var(--height)')
    return `${variable(d.prop)}:${value};`
  }).join('')
}

function inlineStyle(style: string) {
  if (/[{}]/.test(style)) return ''
  try { return declarations(postcss.parse(style).nodes) } catch { return '' }
}

function selector(raw: string) {
  const s = raw.trim().replace(/\s+/g, ' ')
  if ((!/^[a-zA-Z0-9_.*+> ~-]+$/.test(s) && s !== ':root') || secret.test(s)) return ''
  if (/(?:^|[ >~+])textarea$/i.test(s)) return ''
  // Only a fixed mapping may select the synthetic body. Never let a site's
  // positioning, margin or scale rules change the measured shadow host.
  return s.replace(/(?<![.\w-])(form|label|input|button|details|summary)(?![\w-])/g, '[data-node=$1]')
    .replace(/(?<![.\w-])span(?![\w-])/g, 'span:where(:not([data-edit-field]))')
    .replace(/\*$/, '*:where(:not([data-inline-copy],[data-edit-field]))')
    .replace(/^(?:body|html|:root)(?![\w-])/, ':host > div')
}

export function editCSS(css: string) {
  const root = postcss.parse(css)
  const rules = (parent: typeof root | postcss.AtRule): string => (parent.nodes ?? []).map(rule => {
    if (rule.type === 'atrule' && parent === root && rule.name === 'media' && /^\((min|max)-width:\s*\d+(?:\.\d+)?(?:px|rem|em)\)$/.test(rule.params))
      return `@container ${rule.params}{${rules(rule)}}`
    if (rule.type !== 'rule') return ''
    const selectors = rule.selectors.map(selector).filter(Boolean).join(',')
    const body = declarations(rule.nodes)
    return selectors && body ? `${selectors}{${body}}` : ''
  }).join('')
  return rules(root)
}
