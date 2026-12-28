import { DomUtils, parseDocument } from 'htmlparser2'
import { WIDGET_BYTES_MAX } from '@earendil-works/pi-roam/v1/html-widgets'
import type { Static } from '@earendil-works/pi-roam/v1'
import type { Generation } from './contract.ts'
import { generatedStyles } from './compose.ts'

type Element = ReturnType<typeof DomUtils.getElementsByTagName>[number]
type Input = Static<typeof Generation>
export class EditFailure extends Error {}
function unsupported(): never {
  throw new EditFailure('Unsupported layout or styles.')
}
const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

// Never serialize a parsed node. Rebuild the supported generated vocabulary;
// attributes (including handlers, navigation and styles) are not inherited.
const tags = new Set(
  'main nav a header h1 h2 h3 p div article section ol li strong details summary form label input button'.split(
    ' ',
  ),
)
const classes = new Set(['brand-surface', 'hero', 'brand-action', 'cards', 'signup'])
function inert(el: Element, depth = 0): string {
  const { name, attribs } = el
  if (depth > 16) unsupported()
  if (name === 'svg') {
    const shapes = el.children.map((child) => {
      if (DomUtils.isText(child) && !child.data.trim()) return ''
      if (
        !DomUtils.isTag(child) ||
        !['circle', 'polygon', 'path', 'ellipse'].includes(child.name) ||
        child.children.length
      )
        return unsupported()
      const attrs = Object.entries(child.attribs).map(([key, value]) => {
        if (
          !['cx', 'cy', 'r', 'opacity', 'points', 'd', 'rx', 'ry', 'fill', 'stroke'].includes(key) ||
          !/^(?:[0-9., MQTVHZ]+|none|currentColor)$/.test(value)
        )
          unsupported()
        return ` ${key}="${value}"`
      })
      return `<${child.name}${attrs.join('')}/>`
    })
    return `<svg aria-hidden="true" viewBox="0 0 160 52">${shapes.join('')}</svg>`
  }
  if (!tags.has(name)) unsupported()
  const tag = ['input', 'form', 'button', 'label', 'details', 'summary'].includes(name) ? 'div' : name
  const role = tag === name ? '' : ` data-node="${name}"`
  const cls = attribs.class && classes.has(attribs.class) ? ` class="${attribs.class}"` : ''
  const id =
    name === 'section' && /^[a-z][a-z0-9-]*$/.test(attribs.id ?? '') ? ` data-section="${attribs.id}"` : ''
  const body = el.children.map((child) => {
    if (child.type === 'comment') return ''
    if (DomUtils.isText(child)) return escape(child.data)
    if (!DomUtils.isTag(child)) return unsupported()
    return inert(child, depth + 1)
  })
  return `<${tag}${role}${cls}${id}>${body.join('')}</${tag}>`
}

// Exact token sequence allowlist for this generator; compile from the known
// grammar only. No arbitrary CSS values, imports, selectors or URLs survive.
function styles(input: Input, css: string, design: string) {
  const expected = design + generatedStyles(input).replace("@import './design.css';", '')
  const tokens = (s: string) =>
    s
      .replace(/\/\*[^*]*\*\//g, '')
      .match(/[\w.-]+|[^\s]/g)
      ?.join(' ')
  if (tokens(css) !== tokens(expected)) unsupported()
  const font = design.match(/^@font-face [^\n]+/)?.[0] ?? ''
  // Brand marks aren't part of generated layouts. Never emit unused URLs.
  const sheet = expected
    .slice(font.length)
    .replace(/\.brand-mark [^\n]+/, '')
    .replace(':root', ':host')
  if (/url\(|@import|</i.test(sheet)) unsupported()
  return { font, sheet }
}

// Only the visible copy of this route, in source order. An otherwise
// well-formed error page or development diagnostic isn't Session copy.
function routeText(input: Input, index: number) {
  const page = input.pages[index - 1]
  const sections = page ? page.sections : (input.home ?? [])
  const heading = page
    ? [page.title]
    : [
        input.heading,
        input.description,
        ...(input.signup ? ['Demo only · No data is sent or saved.', input.signup.label] : []),
        input.cta,
      ]
  return [
    'Home',
    ...input.pages.map((p) => p.title),
    ...heading,
    ...sections.flatMap((s) => [s.heading, ...s.items.flatMap((item) => [item.title, item.text])]),
  ].join('')
}

export function snapshot(input: Input, checkpoint: string, pages: string[], css: string, design: string) {
  const { font, sheet: compiled } = styles(input, css, design)
  if (pages.length !== input.pages.length + 1) unsupported()
  const html = pages.map((page, index) => {
    const mains = DomUtils.getElementsByTagName('main', parseDocument(page).children)
    if (mains.length !== 1 || DomUtils.textContent(mains[0]) !== routeText(input, index)) unsupported()
    return inert(mains[0])
  })
  const paths = ['/', ...input.pages.map((page) => '/' + page.slug)]
  if (paths.some((path) => !/^\/[a-z0-9-]*$/.test(path))) unsupported()
  // The site has its own layout viewport inside a clipped shadow tree. Only
  // the two generator breakpoints and lengths in this grammar are supported.
  const sheet = compiled
    .replaceAll('@media(', '@container(')
    .replaceAll('vw', 'cqw')
    .replace(/\b(form|label|input|button|details|summary)\b/g, ':where([data-node=$1])')
    .replace('body {', ':host {')
    .replace('100dvh', 'var(--height)')
    .replaceAll('cursor:pointer', 'cursor:default')
  const document = `<!doctype html><meta charset="utf-8"><title>Edit</title>
<style>${font}
:root{color-scheme:light dark}body{font:14px system-ui;margin:0;display:flex;flex-direction:column;height:100dvh}
header,nav{display:flex;flex-wrap:wrap;align-items:center;gap:4px}header{padding:8px 10px;justify-content:space-between}
small{width:100%;line-height:1.5}select,button{font:inherit;color:inherit;border:1px solid GrayText;border-radius:6px;background:Canvas;padding:7px 9px;min-height:38px;max-width:100%}
button[aria-pressed=true]{color:Canvas;background:CanvasText}#view{flex:1;overflow:auto;background:color-mix(in srgb,CanvasText 8%,Canvas)}
#paper{margin:auto;overflow:clip}#site{transform-origin:top left;container-type:inline-size;color-scheme:light;display:block;pointer-events:none}
</style>
<header><small>Read-only snapshot · ${checkpoint.slice(0, 10)} · May be stale</small>
<select aria-label="Route">${paths.map((path) => `<option>${path}</option>`).join('')}</select>
<nav>${['Fit', '768', '390'].map((label) => `<button>${label}</button>`).join('')}</nav></header>
<div id="view" tabindex="0" aria-label="Page snapshot"><div id="paper"><div id="site"></div></div></div>
${html
  .map(
    (body) => `<template><style>${sheet}
[data-node=input]{background:white;color:black;min-height:calc(1lh + 1.2rem + 2px)}
[data-node=label]{display:inline}a{text-decoration:underline}
</style>${body}</template>`,
  )
  .join('')}
<script>
const siteNode=document.querySelector('#site'), shadow=siteNode.attachShadow({mode:'open'})
const viewport=document.querySelector('#view'), paperNode=document.querySelector('#paper')
const routes=document.querySelector('select'), buttons=[...document.querySelectorAll('button')]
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
function show(){
  shadow.replaceChildren(document.querySelectorAll('template')[routes.selectedIndex].content.cloneNode(true))
  layout()
}
function save(){
  const route=routes.value, size=width, top=viewport.scrollTop
  pi.state.change(s=>{s.route=route;s.size=size;s.top=top}).catch(()=>{})
}
pi.state.get().catch(()=>({})).then(s=>{
  if([...routes.options].some(o=>o.value===s.route)) routes.value=s.route
  if(buttons.some(b=>b.textContent===s.size)) width=s.size
  show()
  if(Number.isFinite(s.top))viewport.scrollTop=s.top
  const observer=new ResizeObserver(layout);observer.observe(viewport);observer.observe(siteNode)
  routes.onchange=()=>{show();viewport.scrollTop=0;save()}
  buttons.forEach(b=>b.onclick=()=>{width=b.textContent;layout();save()})
  viewport.onscroll=()=>{clearTimeout(timer);timer=setTimeout(save,180)}
})
</script>`
  if (Buffer.byteLength(document) > WIDGET_BYTES_MAX)
    throw new EditFailure('Edit snapshot too large (2 MiB maximum).')
  return document
}
