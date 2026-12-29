import { DomUtils, parseDocument } from 'htmlparser2'
import { WIDGET_BYTES_MAX } from '@earendil-works/pi-roam/v1/html-widgets'
import type { Static } from '@earendil-works/pi-roam/v1'
import type { Generation } from './contract.ts'
import { fields, type Field } from './selection.ts'
import { generatedStyles, routePaths } from './compose.ts'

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
const classes = new Set(['brand-surface', 'brand-mark', 'hero', 'brand-action', 'cards', 'signup'])
function inert(el: Element, runs: Field[], depth = 0): string {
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
  let mapping = ''
  const body = el.children.map((child) => {
    if (child.type === 'comment') return ''
    if (DomUtils.isText(child)) {
      const field = runs.pop()
      if (!field || field.tag !== name || field.value !== child.data || mapping) unsupported()
      mapping = ` tabindex="0" data-key="${field.key}" data-label="${field.label}" data-limit="${field.limit}"`
      return escape(child.data)
    }
    if (!DomUtils.isTag(child)) return unsupported()
    return inert(child, runs, depth + 1)
  })
  return `<${tag}${role}${cls}${id}${mapping}>${body.join('')}</${tag}>`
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
  if (pages.length !== input.pages.length + 1) unsupported()
  const html = pages.map((page, index) => {
    const mains = DomUtils.getElementsByTagName('main', parseDocument(page).children)
    if (mains.length !== 1) unsupported()
    const runs = fields(input, index).reverse()
    const body = inert(mains[0], runs)
    if (runs.length) unsupported()
    return body
  })
  const paths = routePaths(input)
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
  : 'Shared pick · Verify in the Edit toolbar'}</small></div>
<div hidden id="actions"><button>Context</button> <button>Text target</button> <button>Clear highlight</button></div></header>
<div id="view" tabindex="0" aria-label="Page snapshot"><div id="paper"><div id="site"></div></div></div>
${html
  .map(
    (body) => `<template><style>${mark}${sheet}
[data-key]{cursor:pointer} [aria-current]{outline:3px solid Highlight;outline-offset:3px}
[data-node=input]{background:white;color:black;min-height:calc(1lh + 1.2rem + 2px)}
[data-node=label]{display:inline}a{text-decoration:underline}
</style>${body}</template>`,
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
  return document
}
