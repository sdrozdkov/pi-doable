import { DomUtils, parseDocument } from 'htmlparser2'
import { WIDGET_BYTES_MAX } from '@earendil-works/pi-roam/v1/html-widgets'
import { checkValue, type Static } from '@earendil-works/pi-roam/v1'
import type { Generation } from './contract.ts'
import { blocks, fields } from './selection.ts'
import { EditScene, EditSvg, type EditBlock, type EditNode } from './edit-scene-contract.ts'
import { secret } from './publish.ts'
import { generatedStyles, routePaths } from './compose.ts'

type Element = ReturnType<typeof DomUtils.getElementsByTagName>[number]
type Input = Static<typeof Generation>
export class EditFailure extends Error {}
function unsupported(): never {
  throw new EditFailure('Unsupported layout or styles.')
}
const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

// The only tree the Widget or React may see. Never serialize or reuse a parsed node.
type Node = Exclude<EditNode, { tag: 'text' }>
const tags = new Set<Node['tag']>([
  'main', 'nav', 'a', 'header', 'h1', 'h2', 'h3', 'p', 'div', 'article', 'section', 'ol', 'li', 'strong',
])
const roles = new Set(['form', 'label', 'input', 'button', 'details', 'summary'] as const)
const classes = new Set(['brand-surface', 'brand-mark', 'hero', 'brand-action', 'cards', 'signup'] as const)
type Shape = 'circle' | 'polygon' | 'path' | 'ellipse'
const shapes = new Set<Shape>(['circle', 'polygon', 'path', 'ellipse'])
const svgKeys = ['cx', 'cy', 'r', 'opacity', 'points', 'd', 'rx', 'ry', 'fill', 'stroke'] as const
const maxNodes = 5000

function projectPage(main: Element, input: Input, route: string, index: number) {
  const nodes: EditNode[] = []
  const runs = fields(input, index).reverse()
  const sectionIds = new Map<number, string>()
  const add = (node: EditNode) => {
    if (nodes.length === maxNodes) unsupported()
    nodes.push(node)
    return nodes.length - 1
  }
  function inert(el: Element, depth = 0): number {
    const { name, attribs } = el
    if (depth > 16) unsupported()
    if (name === 'svg') {
      const node: Node = { tag: 'svg', children: [] }
      const at = add(node)
      for (const child of el.children) {
        if (DomUtils.isText(child) && !child.data.trim()) continue
        if (!DomUtils.isTag(child) || !shapes.has(child.name as Shape) || child.children.length)
          unsupported()
        if (Object.keys(child.attribs).some(key => !svgKeys.includes(key as typeof svgKeys[number])) ||
            checkValue(EditSvg, child.attribs)) unsupported()
        const svg = Object.fromEntries(svgKeys.filter(key => Object.hasOwn(child.attribs, key)).map(key => [key, child.attribs[key]]))
        node.children.push(add({ tag: child.name as Shape, children: [], svg }))
      }
      return at
    }
    const role = name as NonNullable<Node['node']>
    const node: Node = roles.has(role) ? { tag: 'div', node: role, children: [] } : { tag: name as Node['tag'], children: [] }
    if (!node.node && !tags.has(node.tag)) unsupported()
    const cls = attribs.class as NonNullable<Node['className']>
    if (classes.has(cls)) node.className = cls
    const at = add(node)
    if (name === 'section' && /^[a-z][a-z0-9-]*$/.test(attribs.id ?? '')) sectionIds.set(at, attribs.id)
    let mapped = false
    for (const child of el.children) {
      if (child.type === 'comment') continue
      if (DomUtils.isText(child)) {
        const field = runs.pop()
        if (!field || field.tag !== name || field.value !== child.data || mapped) unsupported()
        // Only copy found in the saved model, never extra SSR strings or inputs.
        if (secret.test(field.value)) throw new EditFailure('Remove possible credentials from the page copy before opening Edit.')
        const { key, label, limit } = field
        node.children.push(add({ tag: 'text', text: field.value, field: { key, label, limit } }))
        mapped = true
      } else if (DomUtils.isTag(child)) {
        node.children.push(inert(child, depth + 1))
      } else unsupported()
    }
    return at
  }
  inert(main)
  if (runs.length) unsupported()

  // Check structural containment before assigning whole-element or text targets.
  // SSR identity comes from the saved composition and known topology, not raw
  // element attributes or first matching text (which may occur many times).
  const plan = blocks(input, route)
  const available = new Map<string, Static<typeof EditBlock>>(plan.map(block => [block.key, block]))
  if (available.size !== plan.length) unsupported()
  function element(at: number, tag: string, count?: number, className?: Node['className']) {
    const n = nodes[at]
    if (!n || n.tag === 'text' || (n.node ?? n.tag) !== tag || n.className !== className ||
        (count !== undefined && n.children.length !== count)) return unsupported()
    return n
  }
  function text(at: number, key: string, ambiguous = false) {
    const n = nodes[at]
    if (!n || n.tag !== 'text' || n.field?.key !== key) unsupported()
    if (ambiguous) delete n.field
  }
  function mark(n: Node, key: string) {
    const block = available.get(key)
    if (!block) return unsupported()
    n.block = block
  }
  const page = input.pages[index - 1]
  const sections = page ? page.sections : input.home ?? []
  const [nav, lead, ...rest] = element(0, 'main', sections.length + 2, 'brand-surface').children
  const links = element(nav, 'nav').children.slice()
  const hasMark = !!input.designSystem && links.length === input.pages.length + 2
  if (hasMark) element(links.shift()!, 'div', 0, 'brand-mark')
  if (links.length !== input.pages.length + 1) unsupported()
  for (const [i, at] of links.entries()) {
    text(element(at, 'a', 1).children[0], i === 0 ? 'home' : `nav.${input.pages[i - 1].slug}`)
  }
  if (page) {
    text(element(lead, 'h1', 1).children[0], 'page')
  } else if (input.signup) {
    const hero = element(lead, 'div', 2, 'signup')
    mark(hero, 'hero')
    const [header, form] = hero.children
    const [heading, copy] = element(header, 'header', 2).children
    text(element(heading, 'h1', 1).children[0], 'heading')
    text(element(copy, 'p', 1).children[0], 'description')
    const [notice, label, action, status] = element(form, 'form', 4).children
    text(element(notice, 'p', 1).children[0], 'notice')
    const [labelText, control] = element(label, 'label', 2).children
    text(labelText, 'label')
    element(control, 'input', 0)
    text(element(action, 'button', 1, 'brand-action').children[0], 'cta')
    element(status, 'p', 0)
  } else {
    const hero = element(lead, 'header', 2, 'hero')
    mark(hero, 'hero')
    const [heading, body] = hero.children
    text(element(heading, 'h1', 1).children[0], 'heading')
    const [copy, action] = element(body, 'div', 2).children
    text(element(copy, 'p', 1).children[0], 'description')
    text(element(action, 'a', 1, 'brand-action').children[0], 'cta')
  }
  for (const [i, section] of sections.entries()) {
    const cards = section.kind === 'cards', schedule = section.kind === 'schedule'
    const key = `section.${section.id}`
    if (sectionIds.get(rest[i]) !== section.id) unsupported()
    const container = element(rest[i], 'section', cards || schedule ? 2 : section.items.length + 1)
    mark(container, key)
    const [heading, ...body] = container.children
    text(element(heading, 'h2', 1).children[0], key)
    const items = cards || schedule
      ? element(body[0], cards ? 'div' : 'ol', section.items.length, cards ? 'cards' : undefined).children
      : body
    if (items.length !== section.items.length) unsupported()
    // React item keys aren't in SSR. Identical title/body pairs cannot prove
    // which item is which; leave both inert and allow the verified section.
    const signatures = new Map<string, number>()
    const signature = (item: (typeof section.items)[number]) => JSON.stringify([item.title, item.text])
    for (const item of section.items) {
      const value = signature(item)
      signatures.set(value, (signatures.get(value) ?? 0) + 1)
    }
    for (const [j, item] of section.items.entries()) {
      const itemNode = element(items[j], cards ? 'article' : schedule ? 'li' : 'details', cards ? 3 : 2)
      const itemKey = `${key}.${item.id}`
      const ambiguous = signatures.get(signature(item)) !== 1
      if (!ambiguous) mark(itemNode, `${key}.item.${item.id}`)
      if (cards) element(itemNode.children[0], 'svg')
      const [title, copy] = itemNode.children.slice(cards ? 1 : 0)
      text(element(title, cards ? 'h3' : schedule ? 'strong' : 'summary', 1).children[0], `${itemKey}.title`, ambiguous)
      text(schedule ? copy : element(copy, 'p', 1).children[0], `${itemKey}.text`, ambiguous)
    }
  }
  return { route, nodes }
}

function widgetMarkup(nodes: EditNode[], at = 0): string {
  const n = nodes[at]
  if (n.tag === 'text') return escape(n.text)
  if (n.svg) {
    const attrs = svgKeys.flatMap(key => n.svg?.[key] !== undefined ? [` ${key}="${n.svg[key]}"`] : []).join('')
    return `<${n.tag}${attrs}/>`
  }
  const field = n.children.map(at => nodes[at]).find((child): child is Extract<EditNode, { tag: 'text' }> => child.tag === 'text')?.field
  const role = n.node ? ` data-node="${n.node}"` : ''
  const cls = n.className ? ` class="${n.className}"` : ''
  const id = n.tag === 'section' && n.block ? ` data-section="${n.block.key.slice(8)}"` : ''
  const svg = n.tag === 'svg' ? ' aria-hidden="true" viewBox="0 0 160 52"' : ''
  const map = field ? ` tabindex="0" data-key="${field.key}" data-label="${field.label}" data-limit="${field.limit}"` : ''
  const body = n.children.map(child => widgetMarkup(nodes, child)).join('')
  return `<${n.tag}${role}${cls}${id}${svg}${map}>${body}</${n.tag}>`
}

// Exact token sequence allowlist for this generator; compile from the known
// grammar only. No arbitrary CSS values, imports, selectors or URLs survive.
function styles(input: Input, css: string, design: string) {
  const compiled = (theme: string, version: 'current' | 'preMark') =>
    theme + generatedStyles(input, version).replace("@import './design.css';", '')
  const tokens = (s: string) =>
    s
      .replace(/\/\*[^*]*\*\//g, '')
      .match(/[\w.-]+|[^\s]/g)
      ?.join(' ')
  const actual = tokens(css)
  let expected = compiled(design, 'current')
  if (actual !== tokens(expected)) {
    if (!input.designSystem) unsupported()
    // Reconstruct fixed padding only from the trusted pin, never the received CSS.
    // Both #27 and the earlier unmarked layout used those exact declarations.
    const fixed = design.replace(/padding-inline: min\((\d{1,3}px), 20%\);/g, 'padding-inline: $1;')
    expected = compiled(fixed, 'current')
    if (actual !== tokens(expected)) {
      expected = compiled(fixed, 'preMark')
      if (actual !== tokens(expected)) unsupported()
    }
  }
  const font = design.match(/^@font-face [^\n]+/)?.[0] ?? ''
  // Preserve only the local SVG compiled by theme() from the validated pin,
  // never CSS or URLs from a page. Keep base64 out of viewport substitutions.
  const mark = design.match(/^\.brand-mark [^\n]+/m)?.[0] ?? ''
  const sheet = expected
    .slice(font.length)
    .replace(mark, '')
    .replace(':root', ':host')
  if (/url\(|@import|</i.test(sheet)) unsupported()
  return { font, sheet, mark }
}

export function snapshot(input: Input, checkpoint: string, pages: string[], css: string, design: string, shared: boolean) {
  const { font, sheet: compiled, mark } = styles(input, css, design)
  if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(checkpoint) || pages.length !== input.pages.length + 1) unsupported()
  const paths = routePaths(input)
  if (paths.some((path) => !/^\/[a-z0-9-]*$/.test(path)) || new Set(paths).size !== paths.length) unsupported()
  const projected = pages.map((page, index) => {
    const mains = DomUtils.getElementsByTagName('main', parseDocument(page).children)
    if (mains.length !== 1) unsupported()
    return projectPage(mains[0], input, paths[index], index)
  })
  // The site has its own layout viewport inside a clipped shadow tree. Only
  // the two generator breakpoints and lengths in this grammar are supported.
  const sheet = compiled
    .replaceAll('@media(', '@container(')
    .replaceAll('vw', 'cqw')
    .replace(/\b(form|label|input|button|details|summary)\b/g, ':where([data-node=$1])')
    .replace('body {', ':host {')
    .replace('100dvh', 'var(--height)')
    .replaceAll('cursor:pointer', 'cursor:default')
  const inertStyle = `
[data-node=input]{background:white;color:black;min-height:calc(1lh + 1.2rem + 2px)}
[data-node=label]{display:inline}a{text-decoration:underline}
`
  // These two lines come only from theme() after WOFF2/SVG pin validation.
  const fontData = /^@font-face \{ font-family: BrandFont; src: url\(data:font\/woff2;base64,([a-zA-Z0-9+/]+={0,2})\) format\('woff2'\); font-display: swap; \}$/.exec(font)?.[1]
  if ((font && !fontData) || (mark && !/^\.brand-mark \{ border-radius: 0; background: url\(data:image\/svg\+xml;base64,[a-zA-Z0-9+/]+={0,2}\) center \/ contain no-repeat; \}$/.test(mark))) unsupported()
  const scene: EditScene = {
    css: mark + sheet.replace('BrandFont', 'var(--edit-font, system-ui)') + inertStyle,
    ...(fontData ? { font: fontData } : {}),
    pages: projected,
  }
  if (checkValue(EditScene, scene)) unsupported()
  if (Buffer.byteLength(JSON.stringify(scene)) > WIDGET_BYTES_MAX)
    throw new EditFailure('Edit scene too large (2 MiB maximum).')
  const document = `<!doctype html><meta charset="utf-8"><title>Edit</title>
<style>${font}
:root{color-scheme:light dark}body{font:14px system-ui;margin:0;display:flex;flex-direction:column;height:100dvh}
header,nav{display:flex;flex-wrap:wrap;align-items:center;gap:4px}header{padding:8px 10px;justify-content:space-between}
output{overflow-wrap:anywhere}small{width:100%;line-height:1.5}select,button{font:inherit;color:inherit;border:1px solid GrayText;border-radius:6px;background:Canvas;padding:7px 9px;min-height:38px;max-width:100%}
button[aria-pressed=true]{color:Canvas;background:CanvasText}#view{flex:1;overflow:auto;background:color-mix(in srgb,CanvasText 8%,Canvas)}
#selection{display:block;height:5.5lh;overflow:auto;flex:none;padding-block:4px}
#selection button{font-size:13px;padding:5px 8px;margin-top:4px}
#selection small{display:block;overflow-wrap:anywhere}
#paper{margin:auto;overflow:clip}#site{transform-origin:top left;container-type:inline-size;color-scheme:light;display:block;}
</style>
<header><small>Snapshot · ${checkpoint.slice(0, 10)} · May be stale</small>
<select aria-label="Route">${paths.map((path) => `<option>${path}</option>`).join('')}</select>
<nav>${['Fit', '768', '390'].map((label) => `<button>${label}</button>`).join('')}</nav></header>
<header id="selection"><output aria-live="polite">Select text</output> <span hidden>Context only</span>
<div><small aria-live="polite">${shared
  ? 'Shared revision · read-only. Ask for a chat change to start a Session draft.'
  : 'Snapshot only · Open contextual Edit in the Website session.'}</small></div>
<div hidden id="actions"><button>Context</button> <button>Text target</button> <button>Clear highlight</button></div></header>
<div id="view" tabindex="0" aria-label="Page snapshot"><div id="paper"><div id="site"></div></div></div>
${projected
  .map(
    ({ nodes }) => `<template><style>${mark}${sheet}${inertStyle}
[data-key]{cursor:pointer} [aria-current]{outline:3px solid Highlight;outline-offset:3px}
</style>${widgetMarkup(nodes)}</template>`,
  )
  .join('')}
<script>
const siteNode=document.querySelector('#site'), shadow=siteNode.attachShadow({mode:'open'})
const viewport=document.querySelector('#view'), paperNode=document.querySelector('#paper')
const routes=document.querySelector('select'), buttons=[...document.querySelectorAll('nav button')]
let width='Fit', timer
function layout(){
  const available=viewport.clientWidth, w=Number(width)||available
  if(!w)return
  const scale=Math.min(1,available/w)
  siteNode.style.width=w+'px'
  siteNode.style.transform='scale('+scale+')'
  siteNode.style.setProperty('--height',viewport.clientHeight/scale+'px')
  paperNode.style.width=w*scale+'px'
  paperNode.style.height=Math.ceil(siteNode.offsetHeight*scale)+'px'
  buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.textContent===width)))
}
const statusLine=document.querySelector('output'), hint=document.querySelector('#selection small')
const shared=${shared}, initialHint=hint.textContent
const checkpoint='${checkpoint}', slot='pick:'+checkpoint, view='view:'+checkpoint
const actions=document.querySelector('#actions'), [context,target,clear]=actions.querySelectorAll('button')
const selected=()=>shadow.querySelector('[aria-current]')
let sequence=0
function inspect(mapped){
  const el=selected()
  if(!el)return
  const text=[...el.textContent]
  const sample=text.slice(0,36).join('')+(text.length>36?'…':'')
  hint.textContent=mapped?'Unverified target · “'+sample+'”':'Unverified · '+routes.value+' · '+el.dataset.label
  context.setAttribute('aria-pressed',String(!mapped))
  target.setAttribute('aria-pressed',String(mapped))
}
context.onclick=()=>inspect(false)
target.onclick=()=>inspect(true)
clear.onclick=()=>{
  const el=selected()
  sequence++
  el?.removeAttribute('aria-current')
  statusLine.textContent='Highlight cleared'
  statusLine.nextElementSibling.hidden=actions.hidden=true
  hint.textContent='Shared pick unchanged · Select again to replace it'
  el?.focus({preventScroll:true})
}
document.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||actions.hidden)return
  if(!context.hasAttribute('aria-pressed'))return
  hint.textContent=initialHint
  context.removeAttribute('aria-pressed')
  target.removeAttribute('aria-pressed')
  selected()?.focus({preventScroll:true})
})
function highlight(el){
  shadow.querySelector('[aria-current]')?.removeAttribute('aria-current')
  el.setAttribute('aria-current','true')
  actions.hidden=false
  context.removeAttribute('aria-pressed')
  target.removeAttribute('aria-pressed')
  target.hidden=shared||!Number(el.dataset.limit)
  statusLine.nextElementSibling.hidden=!!Number(el.dataset.limit)
  return routes.value+' · '+el.dataset.label
}
async function pick(el){
  const id=++sequence, label=highlight(el), route=routes.value
  statusLine.textContent='Selecting…'
  hint.textContent=initialHint
  try {
    await pi.state.change(s=>{s[slot]={checkpoint,route,key:el.dataset.key};s[view]={route,size:width,top:viewport.scrollTop}})
    if(sequence===id)statusLine.textContent=label
  } catch {if(sequence===id)statusLine.textContent='Selection unavailable. Retry.'}
}
function show(previous){
  shadow.replaceChildren(document.querySelectorAll('template')[routes.selectedIndex].content.cloneNode(true))
  sequence++
  hint.textContent=initialHint
  statusLine.nextElementSibling.hidden=actions.hidden=true
  statusLine.textContent='Select text'
  for(const el of shadow.querySelectorAll('[data-key]')){
    if(previous?.route===routes.value&&previous.key===el.dataset.key){
      statusLine.textContent=highlight(el)
      if(!shared&&previous.checkpoint!==checkpoint)statusLine.textContent+=' · Select again for review'
    }
    el.onclick=e=>{e.stopPropagation();pick(el)}
    el.ondblclick=e=>{
      e.stopPropagation()
      if(!shared&&Number(el.dataset.limit))inspect(true)
    }
    el.onkeydown=e=>{
      if(e.target!==el||!['Enter',' '].includes(e.key))return
      e.preventDefault();el.click()
    }
  }
  layout()
}
function save(){
  const route=routes.value, size=width, top=viewport.scrollTop
  pi.state.change(s=>{s[view]={route,size,top}}).catch(()=>{})
}
pi.state.get().catch(()=>({})).then(state=>{
  const display=state['display:'+checkpoint]
  const s=state[view]??display??{}
  if([...routes.options].some(o=>o.value===s.route)) routes.value=s.route
  if(buttons.some(b=>b.textContent===s.size)) width=s.size
  show(state[slot]??display)
  if(Number.isFinite(s.top))viewport.scrollTop=s.top
  const observer=new ResizeObserver(layout);observer.observe(viewport);observer.observe(siteNode)
  routes.onchange=()=>{show();pi.state.change(s=>{s[slot]=false}).catch(()=>{});viewport.scrollTop=0;save()}
  buttons.forEach(b=>b.onclick=()=>{width=b.textContent;layout();save()})
  viewport.onscroll=()=>{clearTimeout(timer);timer=setTimeout(save,180)}
})
</script>`
  if (Buffer.byteLength(document) > WIDGET_BYTES_MAX)
    throw new EditFailure('Edit snapshot too large (2 MiB maximum).')
  return { html: document, scene: shared ? undefined : scene }
}
