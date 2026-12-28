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
const classes = new Set(['brand-surface', 'hero', 'brand-action', 'cards', 'signup'])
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

export function snapshot(input: Input, checkpoint: string, pages: string[], css: string, design: string) {
  const { font, sheet: compiled } = styles(input, css, design)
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
dialog{max-width:min(26em,75vw)}textarea{display:block;width:100%;font:inherit}
#paper{margin:auto;overflow:clip}#site{transform-origin:top left;container-type:inline-size;color-scheme:light;display:block;}
</style>
<header><small>Snapshot · ${checkpoint.slice(0, 10)} · May be stale</small>
<select aria-label="Route">${paths.map((path) => `<option>${path}</option>`).join('')}</select>
<nav>${['Fit', '768', '390'].map((label) => `<button>${label}</button>`).join('')}</nav></header>
<header><output aria-live="polite">Select text</output><span hidden>Context only</span><button hidden id="correct">Propose correction</button>
<small>Shared selection · Review selection beside chat</small></header>
<dialog><label>Correction<textarea rows="3" maxlength="120"></textarea></label>
<p>Anyone with Widget access may see or replace proposals. No private text.</p>
<button>Share proposal</button> <button>Cancel</button></dialog>
<div id="view" tabindex="0" aria-label="Page snapshot"><div id="paper"><div id="site"></div></div></div>
${html
  .map(
    (body) => `<template><style>${sheet}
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
const dialog=document.querySelector('dialog'), field=dialog.querySelector('textarea')
const correct=document.querySelector('#correct'), statusLine=document.querySelector('output')
function pick(el,proposal){
  const key=el.dataset.key,route=routes.value
  const selection={checkpoint:'${checkpoint}',route,key}
  if(proposal!==undefined)selection.proposal=proposal
  return pi.state.change(s=>{s.pick=selection;s.route=route})
}
function highlight(el){
  shadow.querySelector('[aria-current]')?.removeAttribute('aria-current')
  el.setAttribute('aria-current','true')
  statusLine.textContent=routes.value+' · '+el.dataset.label
  correct.hidden=!Number(el.dataset.limit)
  statusLine.nextElementSibling.hidden=!correct.hidden
  correct.onclick=()=>{
    field.maxLength=Number(el.dataset.limit)
    field.value=[...el.childNodes].find(n=>n.nodeType===3).data
    dialog.showModal()
    field.select()
    dialog.onclose=()=>el.focus()
    dialog.lastElementChild.onclick=()=>dialog.close()
    dialog.querySelector('button').onclick=async()=>{
      try {
        await pick(el,field.value)
        statusLine.textContent+=' · Proposal shared'
        dialog.close()
      } catch {dialog.close();statusLine.textContent='Not shared. Select again.'}
    }
  }
}
function show(previous){
  shadow.replaceChildren(document.querySelectorAll('template')[routes.selectedIndex].content.cloneNode(true))
  correct.hidden=true
  statusLine.nextElementSibling.hidden=true
  statusLine.textContent='Select text'
  for(const el of shadow.querySelectorAll('[data-key]')){
    if(previous?.route===routes.value&&previous.key===el.dataset.key){
      highlight(el)
      if(previous.checkpoint!=='${checkpoint}')statusLine.textContent+=' · Select again for chat'
    }
    el.onclick=e=>{
      e.stopPropagation()
      highlight(el)
      pick(el).catch(()=>{statusLine.textContent='Selection unavailable. Retry.'})
    }
    el.ondblclick=e=>{e.stopPropagation();if(Number(el.dataset.limit))correct.click()}
    el.onkeydown=e=>{
      if(e.target!==el||!['Enter',' '].includes(e.key))return
      e.preventDefault();el.click()
      if(!correct.hidden)correct.focus()
    }
  }
  layout()
}
function save(){
  const route=routes.value, size=width, top=viewport.scrollTop
  pi.state.change(s=>{s.route=route;s.size=size;s.top=top}).catch(()=>{})
}
pi.state.get().catch(()=>({})).then(s=>{
  if([...routes.options].some(o=>o.value===s.route)) routes.value=s.route
  if(buttons.some(b=>b.textContent===s.size)) width=s.size
  show(s.pick)
  if(Number.isFinite(s.top))viewport.scrollTop=s.top
  const observer=new ResizeObserver(layout);observer.observe(viewport);observer.observe(siteNode)
  routes.onchange=()=>{show();pi.state.change(s=>{delete s.pick}).catch(()=>{});viewport.scrollTop=0;save()}
  buttons.forEach(b=>b.onclick=()=>{width=b.textContent;layout();save()})
  viewport.onscroll=()=>{clearTimeout(timer);timer=setTimeout(save,180)}
})
</script>`
  if (Buffer.byteLength(document) > WIDGET_BYTES_MAX)
    throw new EditFailure('Edit snapshot too large (2 MiB maximum).')
  return document
}
