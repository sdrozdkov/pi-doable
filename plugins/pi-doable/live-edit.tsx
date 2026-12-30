import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ErrorLine, useAction, type ThingViewProps } from '@earendil-works/pi-roam/v1/web'
import type { Catalog } from './contract.ts'
import type { EditScene } from './edit-scene-contract.ts'
import { startPreviewRequest } from './preview-link.tsx'
import styles from './contextual-edit.module.css'

type Page = EditScene['pages'][number]
type Target = { key:string; label:string }
type Hit = { el:HTMLIFrameElement; dx:number; dy:number; block:Target; field?:Target & {value:string;limit:number} }

// Resolve only against the current server projection. Never use a selector,
// instruction, field key, or proposed replacement supplied by the website.
export function liveTarget(page:Page, path:string, tag:string, text:unknown) {
  if (typeof path !== 'string' || path.length > 256 || !/^dom(?:\.[1-9][0-9]*)*$/.test(path)) return
  const blocks = new Map<string, Exclude<Page['nodes'][number],{tag:'text'}>>()
  for (const n of page.nodes) if (n.tag !== 'text' && n.block) blocks.set(n.block.key,n)
  // Older composition scenes start at <main> and use semantic block keys.
  // Walk the checked element positions, skipping text runs, retaining the
  // nearest ancestor block instead of guessing a field from text alone.
  if (!blocks.has('dom') && page.nodes[0].tag === 'main' && path.startsWith('dom.1.')) {
    let node:Page['nodes'][number] = page.nodes[0]
    let block:Target | undefined
    for (const part of path.split('.').slice(2)) {
      if (node.tag === 'text') return
      const at:number | undefined = node.children.filter(i => page.nodes[i].tag !== 'text')[Number(part)-1]
      if (at === undefined) return
      node = page.nodes[at]
      if (node.tag !== 'text' && node.block) block = node.block
    }
    if (node.tag === 'text' || !block || (node.node ?? node.tag) !== tag) return
    blocks.set(path,{...node,block})
  }
  // A hydrated canvas may not exist in SSR. Use the nearest projected block.
  let key = path
  while (key && !blocks.has(key)) key = key.substring(0,key.lastIndexOf('.'))
  const node = blocks.get(key)
  if (!node?.block) return
  if (key === path && (node.node ?? node.tag) === tag && typeof text === 'string') {
    for (const i of node.children) {
      const child = page.nodes[i]
      if (child.tag === 'text' && child.field && child.text === text)
        return {block:node.block,field:{...child.field,value:child.text}}
    }
  }
  return {block:node.block}
}

export function LiveEdit({held,id,page,size,select,onPick}: {
  held:ThingViewProps<typeof Catalog>['held']; id:string; page:Page; size:string; select:boolean; onPick:(hit:Hit)=>void
}) {
  const action = useAction(held)
  const frame = useRef<HTMLIFrameElement>(null)
  const [launch,setLaunch] = useState<{origin:string;url:string}>()
  const [status,setStatus] = useState('Starting live preview…')
  const [retry,refresh] = useState(0)
  const api = held.can.editDraft
  useEffect(() => {
    if (!api) return
    let current = true
    const prepared = startPreviewRequest()
    setLaunch(undefined); setStatus('Starting live preview…')
    void action.overlap(ctx => api.previewDraft({id,sessionDraft:true},ctx)).then(result => {
      if (!current) return
      const ticket = result.kind === 'done' && prepared(result.value)
      if (!ticket || ticket.origin === window.location.origin || !ticket.origin.startsWith('https://')) {
        setStatus('Live preview unavailable.'); return
      }
      setLaunch({origin:ticket.origin,url:`${ticket.origin}/_preview/edit#${ticket.code}:${page.route}`})
    })
    return () => {current=false}
  },[id,page.route,retry,api?.previewDraft,action.overlap])
  useLayoutEffect(() => {
    const el = frame.current, view = el?.parentElement
    if (!el || !view) return
    const layout = () => {
      const width = Number(size) || view.clientWidth
      const scale = Math.min(1,view.clientWidth/width) || 1
      el.style.width = width+'px'; el.style.height = view.clientHeight/scale+'px'
      el.style.transform = `scale(${scale})`
      el.style.left = Math.max(0,(view.clientWidth-width)/2)+'px'
    }
    const observer = new ResizeObserver(layout)
    observer.observe(view); layout()
    return () => observer.disconnect()
  },[launch,size])
  useEffect(() => {
    if (!launch) return
    const timer = setTimeout(()=>setStatus('Live preview did not connect. Check browser permissions or retry.'),20000)
    function ready(e:MessageEvent) {
      if (e.origin !== launch?.origin || e.source !== frame.current?.contentWindow || e.data?.type !== 'doable.ready') return
      clearTimeout(timer); setStatus('')
    }
    window.addEventListener('message',ready)
    return () => {clearTimeout(timer);window.removeEventListener('message',ready)}
  },[launch])
  useLayoutEffect(() => {
    if (!launch) return
    const mode = () => frame.current?.contentWindow?.postMessage({type:'doable.mode',select},launch.origin)
    mode()
    function receive(e:MessageEvent) {
      const el = frame.current
      if (!el || e.origin !== launch?.origin || e.source !== el.contentWindow) return
      const data = e.data
      if (data?.type === 'doable.ready') {mode();return}
      if (!select || data?.type !== 'doable.pick' || document.activeElement !== el ||
          !navigator.userActivation.isActive || !Number.isFinite(data.x) || !Number.isFinite(data.y)) return
      if (data.route !== page.route) {setStatus('Choose the matching route in Edit to select here.');return}
      const target = liveTarget(page,data.path,data.tag,data.text)
      if (!target) {setStatus('No mapped block here. Use snapshot editing.');return}
      setStatus('')
      const box = el.getBoundingClientRect()
      onPick({...target,el,dx:box.width*Math.min(1,Math.max(0,data.x)),dy:box.height*Math.min(1,Math.max(0,data.y))})
    }
    window.addEventListener('message',receive)
    return () => window.removeEventListener('message',receive)
  },[launch,page,select,onPick])
  return <div className={styles.live}>
    {launch && <iframe key={launch.url} ref={frame} title="Live website" sandbox="allow-scripts allow-same-origin allow-forms"
      referrerPolicy="no-referrer" src={launch.url} />}
    {status && <div role="status" className={styles.liveStatus}>{status} <ErrorLine text={action.error} />
      {!action.pending && <button type="button" onClick={()=>refresh(n=>n+1)}>Reload preview</button>}
    </div>}
  </div>
}
