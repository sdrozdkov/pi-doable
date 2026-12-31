import { LiveEdit } from './live-edit.tsx'
import { createElement, Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent as KeyEvent, MouseEvent as ClickEvent, ReactNode } from 'react'
import { PluginError, type Static } from '@earendil-works/pi-roam/v1'
import { createPortal, ErrorLine, useAction, type ThingViewProps } from '@earendil-works/pi-roam/v1/web'
import { EDIT_INERT_ROLES, EDIT_SCENE_READ_RETRY, EDIT_SVG_PROPS, EDIT_SVG_SHAPES, EDIT_TAGS, validEditSvgProps,
  type Catalog, type Verification, type EditIdentity, type EditScene } from './contract.ts'
import styles from './contextual-edit.module.css'
import { layoutEditPage, placeEditControl } from './edit-layout.ts'

type Hold = ThingViewProps<typeof Catalog>['held']
type Identity = Static<typeof EditIdentity>
type Scene = Static<typeof EditScene>
type Node = Scene['pages'][number]['nodes'][number]
type Mode = 'text' | 'prompt'
type Location = { route: string; width: string; top: number }
type Snapshot = { identity: Identity; scene: Scene }
type Target = { key: string; label: string }
type TextTarget = Target & { limit: number }
type Ready = { receipt: string; label: string; route: string; recipient: string; context?: string; original?: string; limit?: number }
type Anchor = { el: HTMLElement; dx: number; dy: number }
type Active = { mode: Mode; target: Target; snapshot: Snapshot; route: string; anchor: Anchor;
  browserField?: { value: string; limit: number; caret: number; width: number; rows: number } }

const same = (a: Identity, b: Identity | undefined) =>
  !!b && a.pane === b.pane && a.widget === b.widget && a.version === b.version && a.checkpoint === b.checkpoint
const widths = ['Fit', '768', '390']
const tags = new Set<string>(EDIT_TAGS)
const roles = new Set<string>(EDIT_INERT_ROLES)
const svgTags = new Set<string>(EDIT_SVG_SHAPES)
const siteChrome = `
[data-edit-field]{user-select:none;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
[data-edit-block]{-webkit-tap-highlight-color:transparent}
[data-edit-hover]{cursor:pointer;outline:2px dashed var(--semantic-color-focus-ring);outline-offset:-2px}
[data-edit-field][data-edit-hover]{cursor:text;outline-offset:2px}
[data-edit-field]:focus-visible,[data-edit-block]:focus-visible,[data-edit-selected]{outline:2px solid var(--semantic-color-focus-ring);outline-offset:4px;border-radius:2px}
textarea[data-inline-copy]{all:revert;appearance:none;box-sizing:border-box;padding:0;border:0;border-radius:2px;outline:2px solid var(--semantic-color-focus-ring);outline-offset:3px;
  display:inline-block;vertical-align:top;max-inline-size:100%;background:var(--semantic-color-background-canvas);color:var(--semantic-color-text-primary);resize:none;overscroll-behavior:contain;
  -webkit-text-fill-color:currentColor;font:inherit;font-size:max(16px,1em);line-height:inherit;letter-spacing:inherit;margin:0;}
`

function cursor(el: HTMLElement, event?: ClickEvent<HTMLElement>) {
  if (!event || !event.detail) return el.textContent?.length ?? 0
  const { clientX: x, clientY: y } = event
  const root = el.getRootNode() as ShadowRoot
  const point = document.caretPositionFromPoint?.(x, y, {shadowRoots:[root]})
  if (point?.offsetNode === el.firstChild) return point.offset
  const range = document.caretRangeFromPoint?.(x,y)
  if (range?.startContainer === el.firstChild) return range.startOffset
  // Older WebKit can return the shadow host. Measure our own run rather
  // than defaulting to the beginning/end or selecting unrelated DOM text.
  const text = el.firstChild
  if (!text || text.nodeType !== 3) return 0
  const value = text.textContent ?? ''
  const measure = document.createRange()
  let best = 0, nearest = Infinity
  for (let i=0; i<=value.length; i++) {
    measure.setStart(text,i); measure.collapse(true)
    const rect = measure.getBoundingClientRect()
    const dy = Math.max(0,rect.top-y,y-rect.bottom)
    const distance = dy * 1000 + Math.abs(rect.x-x)
    if (distance < nearest) { best = i; nearest = distance }
  }
  return best
}

function anchor(el: HTMLElement, x?: number, y?: number): Anchor {
  const rect = el.getBoundingClientRect()
  return {el, dx:x === undefined ? Math.min(20,rect.width/2) : x-rect.left,
    dy:y === undefined ? rect.height : y-rect.top}
}

function runHit(el: HTMLElement, x: number, y: number) {
  const range = document.createRange()
  range.selectNodeContents(el)
  return [...range.getClientRects()].some(rect=>x>=rect.left && x<=rect.right && y>=rect.top && y<=rect.bottom)
}

let fontID = 0
export function ContextualEdit({ website, live, held, identity, location, projected, checking, lookup, retryLookup, checkpoint, snapshotVersion, problem, retryEdit, history, fallback, focusFallback, refreshed }: {
  website?: string; live: ReactNode; held: Hold; identity?: Identity; location: Location; projected: boolean; checking: boolean; lookup: 'ready' | 'checking' | 'retry'; retryLookup: () => void; checkpoint?: string; snapshotVersion?: number; problem?: string; retryEdit?: boolean; focusFallback: () => void; history: () => void; fallback: ReactNode; refreshed: () => void
}) {
  const [running,setRunning] = useState(false)
  const [select,setSelect] = useState(true)
  const read = useAction(held)
  const act = useAction(held)
  const api = held.can.editDraft
  const [loaded, setLoaded] = useState<Snapshot>()
  const [failed, setFailed] = useState<{identity:Identity;retry:boolean}>()
  const [readAttempt, tryRead] = useState(0)
  const [active, setActive] = useState<Active>()
  const activeRef = useRef<Active>(undefined)
  const [ready, setReady] = useState<Ready>()
  const [frozen, freeze] = useState(false)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')
  const [evidence, setEvidence] = useState<Static<typeof Verification>>()
  const [notice, setNotice] = useState('')
  const [recovery, setRecovery] = useState<{problem:string;retry:boolean;checkpoint:string;version:number}>()
  const [pending, setPending] = useState(false)
  const submitting = useRef(false)
  const [route, setRoute] = useState(location.route)
  const [size, setSize] = useState(location.width)
  const stage = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const paper = useRef<HTMLDivElement>(null)
  const site = useRef<HTMLDivElement>(null)
  const controls = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const previousFocus = useRef<Anchor>(undefined)
  const tap = useRef<{id:number; x:number; y:number; timer:number}>(undefined)
  const heldPress = useRef(false)
  const [shadow, setShadow] = useState<ShadowRoot>()
  const [fontFamily, setFont] = useState<string>()

  useEffect(() => {
    if (!api || !identity) return
    let current = true
    void read.overlap(async ctx => {
      try { return {scene:await api.editScene(identity, ctx)} }
      catch (error) {
        if (error instanceof PluginError && error.code === EDIT_SCENE_READ_RETRY) return {retry:true}
        throw error
      }
    }).then(result => {
      if (!current) return
      if (result.kind === 'done' && result.value.scene) {
        setLoaded({identity,scene:result.value.scene}); setFailed(undefined); setRecovery(undefined)
      } else setFailed({identity,retry:result.kind === 'done' && result.value.retry === true})
    })
    return () => { current = false }
  }, [api?.editScene, identity?.version, identity?.checkpoint, identity?.widget, identity?.pane, readAttempt, read.overlap])
  useLayoutEffect(() => () => {
    activeRef.current = undefined
    window.clearTimeout(tap.current?.timer)
  }, [])

  const shown = active?.snapshot ?? loaded
  const readFailure = failed && same(failed.identity,identity) ? failed : undefined
  const verified = !!shown && same(shown.identity,identity) && !readFailure && !!api
  const page = shown?.scene.pages.find(p => p.route === route) ?? shown?.scene.pages[0]
  // Keep the old scene only to show an in-progress edit that has become
  // invalid. Everyone else sees the native, authorized read-only Widget.
  const showPage = !!page && (!!active || verified)
  const loading = projected && (checking || (!!identity && !verified && !readFailure))
  const actionable = verified && !frozen && lookup === 'ready'
  const canAct = actionable && !active
  // Only a fresh gesture in this same scene may replace an open target.
  // Never discard modified literal copy or switch away mid-commit.
  const selectable = actionable && !pending &&
    (active?.mode !== 'text' || draft === active.browserField?.value)
  useLayoutEffect(() => {
    if (active && lookup !== 'ready') { freeze(true); setReady(undefined) }
  }, [active,lookup])

  useLayoutEffect(() => {
    if (running || !showPage || !site.current) { setShadow(undefined); return }
    const el = site.current
    setShadow(el.shadowRoot ?? el.attachShadow({mode:'open'}))
  }, [showPage,running])
  const css = shown?.scene.css
  useLayoutEffect(() => {
    if (!shadow || css === undefined) return
    // Match Pi's text editor: inline <style> is forbidden by the host CSP.
    // Only the server’s inert CSS projection may reach this sheet.
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(css + siteChrome)
    shadow.adoptedStyleSheets = [sheet]
    return () => { shadow.adoptedStyleSheets = [] }
  }, [css,shadow])
  const font = shown?.scene.font
  useEffect(() => {
    if (!font || !/^[A-Za-z0-9+/]+={0,2}$/.test(font)) { setFont(undefined); return }
    const family = `DoableEditFont${++fontID}`
    const bytes = Uint8Array.from(atob(font), character => character.charCodeAt(0))
    const face = new FontFace(family, bytes.buffer)
    document.fonts.add(face)
    face.load().catch(() => {})
    setFont(family)
    return () => { document.fonts.delete(face) }
  }, [font])
  useLayoutEffect(() => {
    const el = site.current, view = scroller.current, paperEl = paper.current
    if (!showPage || !shadow || !el || !view || !paperEl) return
    const layout = () => layoutEditPage(view,paperEl,el,size)
    layout()
    const observe = new ResizeObserver(layout)
    observe.observe(view); observe.observe(el)
    return () => observe.disconnect()
  }, [showPage,shadow,size])
  useLayoutEffect(() => {
    if (!showPage || !shadow || !scroller.current || !page) return
    if (location.route !== page.route) { location.route = page.route; location.top = 0; setRoute(page.route) }
    scroller.current.scrollTop = location.top
  }, [showPage,shadow,page?.route,shown?.identity.version,location])

  useLayoutEffect(() => {
    if (active && input.current) {
      input.current.focus({preventScroll:true})
      if (active.browserField) input.current.setSelectionRange(active.browserField.caret,active.browserField.caret)
      if (active.mode === 'text') input.current.scrollIntoView({block:'nearest',inline:'nearest'})
    } else if (previousFocus.current) {
      const {el} = previousFocus.current
      previousFocus.current = undefined
      if (el.isConnected) el.focus({preventScroll:true})
      else if (scroller.current) scroller.current.focus({preventScroll:true})
      else focusFallback()
    }
  }, [active])
  useLayoutEffect(() => {
    const field = input.current
    if (active?.mode !== 'text' || !field) return
    const line = parseFloat(getComputedStyle(field).lineHeight) || 24
    field.style.height = `${line}px`
    field.style.height = `${Math.min(line * 8, Math.max(line, field.scrollHeight))}px`
  }, [active,draft])
  useLayoutEffect(() => {
    if (!selectable) stopTap()
  }, [selectable,active])
  useLayoutEffect(() => {
    if (!shadow || !selectable) return
    // Only paint the deepest actual hit. A grid-stretched text span can
    // include blank space where a click would select its containing block.
    let hovered: Element | null = null
    function highlight(next: Element | null) {
      if (next === hovered) return
      hovered?.removeAttribute('data-edit-hover')
      hovered = next
      hovered?.setAttribute('data-edit-hover','')
    }
    function move(event: Event) {
      if (!(event instanceof PointerEvent) || event.pointerType === 'touch' || !(event.target instanceof Element)) return
      let hit = event.target.closest('[data-edit-field],[data-edit-block],[data-edit-stop]')
      if (hit instanceof HTMLElement && !hit.hasAttribute('data-edit-stop') && hit.hasAttribute('data-edit-field') && !runHit(hit,event.clientX,event.clientY))
        hit = hit.parentElement?.closest('[data-edit-block],[data-edit-stop]') ?? null
      highlight(hit?.hasAttribute('data-edit-stop') ? null : hit)
    }
    const clear = () => highlight(null)
    shadow.addEventListener('pointerover',move)
    shadow.addEventListener('pointermove',move)
    shadow.addEventListener('pointerout',clear)
    return () => {
      shadow.removeEventListener('pointerover',move)
      shadow.removeEventListener('pointermove',move)
      shadow.removeEventListener('pointerout',clear)
      clear()
    }
  }, [selectable,shadow,page,active])
  useLayoutEffect(() => {
    const base = stage.current, box = controls.current, view = scroller.current
    if (!active || !base || !box || !view) return
    const vv = window.visualViewport
    function position() {
      if (!base || !box || !active || !view) return
      const where = !running && active.mode === 'text' ? input.current : active.anchor.el
      if (where) placeEditControl(base,view,box,where,running || active.mode === 'prompt' ? active.anchor : undefined)
    }
    position()
    const observe = new ResizeObserver(position)
    observe.observe(base); observe.observe(box); if (input.current) observe.observe(input.current)
    view.addEventListener('scroll',position,{passive:true})
    vv?.addEventListener('resize',position); vv?.addEventListener('scroll',position)
    return () => {
      view.removeEventListener('scroll',position)
      vv?.removeEventListener('resize',position); vv?.removeEventListener('scroll',position); observe.disconnect()
    }
  }, [active,showPage])
  useEffect(() => {
    if (active?.mode !== 'prompt' || draft) return
    function outside(event: PointerEvent) {
      const path = event.composedPath()
      if (event.isTrusted && !path.includes(controls.current!) && !path.includes(scroller.current!)) dismiss(false)
    }
    document.addEventListener('pointerdown',outside)
    return () => document.removeEventListener('pointerdown',outside)
  }, [active,draft])

  function dismiss(restore = true) {
    if (submitting.current) return
    previousFocus.current = restore ? activeRef.current?.anchor : undefined
    activeRef.current = undefined
    setActive(undefined); setReady(undefined); freeze(false); setDraft(''); setError('')
  }
  function begin(mode: Mode, target: Target, where: Anchor, browserField?: Active['browserField']) {
    if (!api || !selectable || !shown || !page || activeRef.current || submitting.current) return
    const opened: Active = {mode, target, snapshot:shown, route:page.route, anchor:where,browserField}
    activeRef.current = opened
    setActive(opened); setDraft(browserField?.value ?? ''); setError(''); setNotice('')
    void act.overlap(ctx => api.openEditTarget({identity:shown.identity,route:page.route,key:target.key,purpose:mode},ctx)).then(result => {
      if (activeRef.current !== opened) return
      if (result.kind === 'done' && (mode === 'prompt' || result.value.original === browserField?.value)) setReady(result.value)
      else setError('This target is no longer available. Cancel and select it again.')
    })
  }
  async function submit(event: {isTrusted:boolean}) {
    if (!event.isTrusted) return
    const opened = activeRef.current
    if (!opened || !api || !actionable || !ready || !draft.trim() || draft === opened.browserField?.value || submitting.current) return
    submitting.current = true; setPending(true); setError('')
    if (opened.mode === 'text') {
      const result = await act.run(ctx => api.commitEditText({receipt:ready.receipt,proposal:draft},ctx))
      submitting.current = false; setPending(false)
      if (activeRef.current !== opened) return
      if (result.kind === 'done') {
        dismiss()
        setEvidence(result.value.verification)
        const problem = result.value.edit?.problem
        if (problem) setRecovery({problem,retry:result.value.edit?.retryEdit === true,checkpoint:result.value.checkpoint,
          version:result.value.edit?.version ?? opened.snapshot.identity.version})
        setNotice(result.value.previewProblem ? 'Checkpoint saved. Reopen Preview to refresh.' : 'Text saved.')
        refreshed()
        return
      }
      setError(result.kind === 'failed' ? result.error : 'Text was not confirmed. Check the current draft before trying again.')
    } else {
      const result = await act.run(ctx => api.submitEditPrompt({receipt:ready.receipt,instruction:draft},ctx))
      submitting.current = false; setPending(false)
      if (activeRef.current !== opened) return
      if (result.kind === 'done') { dismiss(); setNotice('Sent to Pi.'); return }
      setError(result.kind === 'failed' ? result.error : 'Send was not confirmed. Check the conversation before trying again.')
    }
    // One-use receipt; do not retry an ambiguous acknowledgement.
    setReady(undefined)
  }
  function keys(event: KeyEvent<HTMLElement>) {
    if (!event.isTrusted || event.nativeEvent.isComposing) return
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); dismiss() }
    else if (event.target === input.current && event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault(); event.stopPropagation(); void submit(event)
    }
  }
  function stopTap() { window.clearTimeout(tap.current?.timer); tap.current = undefined }

  function render(index: number, block?: Target): ReactNode {
    const node = page?.nodes[index] as Node | undefined
    if (!node) return null
    if (node.tag === 'text') {
      const field = node.field
      if (!field || !field.limit) return block?.key.startsWith('dom.') ? node.text : <span key={index} data-edit-stop="" onClick={event => event.stopPropagation()}>{node.text}</span>
      const editing = active?.mode === 'text' && active.target.key === field.key
      function open(el: HTMLElement, event?: ClickEvent<HTMLElement>, f = field as TextTarget) {
        const scale = site.current ? site.current.getBoundingClientRect().width/site.current.offsetWidth : 1
        const box = el.getBoundingClientRect(), line = parseFloat(getComputedStyle(el).lineHeight) || el.offsetHeight
        begin('text',f,anchor(el,event?.clientX,event?.clientY),{
          value:node!.tag === 'text' ? node!.text : '', limit:f.limit, caret:cursor(el,event),
          width:Math.max(125,box.width/(scale||1)),rows:Math.min(8,Math.max(1,Math.round(box.height/(scale||1)/line)))
        })
      }
      return <span key={`field:${field.key}`} tabIndex={canAct ? 0 : undefined} data-edit-field={field.key} data-edit-stop={editing ? '' : undefined}
        aria-keyshortcuts={canAct ? 'Enter Space Alt+Enter' : undefined}
        onClick={event => {
          if (!event.isTrusted) return
          if (!editing && event.detail && !runHit(event.currentTarget,event.clientX,event.clientY)) return
          event.stopPropagation()
          if (!editing) open(event.currentTarget,event)
        }}
        onKeyDown={event => {
          if (editing) { keys(event); return }
          if (!canAct || !event.isTrusted || event.nativeEvent.isComposing || event.target !== event.currentTarget) return
          if (!['Enter',' '].includes(event.key)) return
          event.preventDefault(); event.stopPropagation()
          if (event.altKey) { if (block) begin('prompt',block,anchor(event.currentTarget)) }
          else open(event.currentTarget)
        }}
        onContextMenu={event => {
          // Allow the normal desktop context menu. Suppress a browser touch
          // callout only over a mapped run with our distinct long-press gesture.
          if (event.isTrusted && (canAct || active?.mode === 'prompt') && block &&
              'pointerType' in event.nativeEvent && event.nativeEvent.pointerType === 'touch') event.preventDefault()
        }}
        onPointerDown={event => {
          if (!event.isTrusted || !selectable || editing || !block || event.pointerType !== 'touch' ||
              !runHit(event.currentTarget,event.clientX,event.clientY)) return
          stopTap()
          const el = event.currentTarget, x = event.clientX, y = event.clientY
          tap.current = {id:event.pointerId,x,y,timer:window.setTimeout(() => {
            tap.current = undefined
            heldPress.current = true
            if (activeRef.current) dismiss(false)
            begin('prompt',block,anchor(el,x,y))
          },500)}
        }}
        onPointerMove={event => {
          if (tap.current?.id === event.pointerId && Math.hypot(tap.current.x-event.clientX,tap.current.y-event.clientY)>8) stopTap()
        }}
        onPointerUp={stopTap} onPointerCancel={stopTap}>
        {editing ? <textarea data-inline-copy ref={input} aria-label={`Edit ${field.label}`} rows={active.browserField!.rows}
          style={{width:active.browserField!.width}} value={draft} onChange={event => setDraft(event.target.value)}
          maxLength={active.browserField!.limit} readOnly={!actionable || pending} spellCheck={false} /> : node.text}
      </span>
    }
    if (!tags.has(node.tag)) return null
    const attrs: Record<string,unknown> = {key:node.block ? `block:${node.block.key}` : index}
    if (node.className && /^[a-zA-Z0-9_ -]{1,256}$/.test(node.className)) attrs.className = node.className
    if (node.node && roles.has(node.node)) attrs['data-node'] = node.node
    if (node.tag === 'svg') {
      if (!node.svg) attrs.viewBox = '0 0 160 52'
      attrs['aria-hidden'] = true
    }
    if ((node.tag === 'svg' || svgTags.has(node.tag)) && node.svg && validEditSvgProps(node.svg)) for (const key of EDIT_SVG_PROPS) {
      const value = node.svg[key]
      if (value !== undefined) attrs[key] = value
    }
    if (node.block) {
      const target = node.block
      attrs['data-edit-block'] = target.key
      if (!/^h[1-6]$/.test(node.tag)) attrs['aria-label'] = target.label
      if (active?.mode === 'prompt' && active.target.key === target.key) attrs['data-edit-selected'] = ''
      if (selectable) {
        attrs.onClick = (event: ClickEvent<HTMLElement>) => {
          if (!event.isTrusted) return
          event.stopPropagation()
          begin('prompt',target,anchor(event.currentTarget,event.clientX,event.clientY))
        }
      }
      if (canAct) {
        attrs.tabIndex = 0
        attrs.onKeyDown = (event: KeyEvent<HTMLElement>) => {
          if (!event.isTrusted || event.target !== event.currentTarget || !['Enter',' '].includes(event.key)) return
          event.preventDefault(); event.stopPropagation()
          begin('prompt',target,anchor(event.currentTarget))
        }
      }
    }
    // An item whose structure is known but whose identity is ambiguous is
    // not a shortcut to its parent. Pick the containing section separately.
    if (!node.block && (node.tag === 'article' || node.tag === 'li' || node.node === 'details')) {
      attrs['data-edit-stop'] = ''
      attrs.onClick = (event: ClickEvent<HTMLElement>) => event.stopPropagation()
    }
    const tag = node.tag
    if (tag === 'br' || tag === 'hr') return createElement(tag,attrs)
    return createElement(tag === 'svgText' ? 'text' : tag,attrs,node.children.map(child => render(child,node.block ?? block)))
  }
  const stale = !actionable && !!shown
  const locked = !ready || !actionable || pending || !draft.trim() || draft === active?.browserField?.value
  const repair = lookup !== 'ready' ? undefined : problem ? {problem,retry:retryEdit === true} :
    recovery?.checkpoint === checkpoint && recovery?.version === snapshotVersion ? recovery : undefined
  const staleInput = stale && active ? lookup === 'checking' ? 'Checking the changed draft. Your input is read-only.' :
    lookup === 'retry' ? 'Could not verify the changed draft. Your input is read-only.' :
      'Draft changed. Cancel to see the current version.' : undefined
  const recheck = lookup === 'retry' ? <button className={styles.retryLookup} type="button" onClick={event=>{
    if (!event.isTrusted) return
    if (input.current) input.current.focus({preventScroll:true})
    else focusFallback()
    retryLookup()
  }}>Retry checking Edit</button> : null
  return <>
    <div className={styles.tools}>
      {showPage && <>
        <select aria-label="Route" disabled={!!active} value={page?.route} onChange={event => {
          location.route = event.target.value; location.top = 0; setRoute(location.route)
          if (scroller.current) scroller.current.scrollTop = 0
        }}>{shown!.scene.pages.map(p => <option key={p.route}>{p.route}</option>)}</select>
        <div className={styles.widths} role="group" aria-label="Edit viewport">
          {widths.map(width => <button key={width} type="button" aria-pressed={width === size} disabled={!!active}
            onClick={() => { location.width = width; setSize(width) }}>{width}</button>)}
        </div>
      </>}
      {website && showPage && <>
        <button type="button" aria-pressed={running} disabled={!!active} onClick={()=>{setRunning(!running);setSelect(true)}}>Live preview</button>
        {running && <button type="button" disabled={!!active} aria-pressed={!select} onClick={()=>setSelect(!select)}>{select ? 'Interact' : 'Select elements'}</button>}
      </>}
      {!active && live}
      {(showPage || projected) && <button type="button" className={styles.history} onClick={history} disabled={!!active}>History</button>}
      {!projected && !active && <small>Read-only snapshot</small>}
    </div>
    {pending && active?.mode === 'text' && <small role="status" className={styles.recovery}>Saving and checking desktop and phone layouts…</small>}
    {!active && verified && evidence && evidence.checkpoint === identity?.checkpoint && <details className={styles.evidence}>
      <summary>{evidence.passed ? 'Browser checks passed · View screenshots' : 'Browser checks incomplete · View details'}</summary>
      {evidence.issues.map((issue,index) => <p key={index}>{issue}</p>)}
      {evidence.captures.map(view => <figure key={`${view.route}:${view.width}`}>
        <figcaption>{view.route} · {view.width}px · {view.checks.join(' · ')}</figcaption>
        {view.images.map((image,index) => <img key={index} loading="lazy" alt={`${view.route} at ${view.width}px, capture ${index+1}`} src={`data:image/jpeg;base64,${image}`} />)}
      </figure>)}
    </details>}
    {repair && <div className={styles.recovery} role="status">
      <ErrorLine text={repair.problem} />
      {repair.retry && <small>Ask Pi to Retry Edit for the saved Checkpoint. Do not repeat the edit.</small>}
    </div>}
    {!showPage ? loading ? <small role="status">Opening Edit…</small> : <>
      {projected && !repair && <div className={styles.recovery} role="status">
        {lookup !== 'ready' ? <><small>{lookup === 'checking' ? 'Checking the changed draft…' : 'Could not verify the changed draft.'}</small>{recheck}</> : readFailure?.retry ? <>
          <ErrorLine text="Could not load the current Edit scene. Preview is still available from the sidebar." />
          <button type="button" onClick={event=>{
            if (!event.isTrusted || !same(readFailure.identity,identity)) return
            focusFallback(); setFailed(undefined); tryRead(n=>n+1)
          }}>Retry loading Edit</button>
        </> : <small>{readFailure ?
          'This snapshot has no accessible Edit scene. Open Preview from the sidebar.' :
          'Edit is not current. Open Preview to see the current draft.'}</small>}
      </div>}
      {fallback}
    </> :
      <div className={styles.stage} ref={stage}>
        <div className={styles.scroll} ref={scroller} tabIndex={-1} aria-label="Page snapshot" onScroll={event => { location.top = event.currentTarget.scrollTop }}
          onPointerDownCapture={event => { if (event.isTrusted) heldPress.current = false }}
          onClickCapture={event => {
            if (!event.isTrusted) return
            // A touch hold already chose the block. Ignore its trailing click.
            if (heldPress.current && event.detail) { event.stopPropagation(); return }
            // Wait for click, not pointerdown: scrolling isn't a selection and
            // removing the inline editor early could move the intended hit.
            if (!active || !selectable || submitting.current) return
            if (active.mode === 'text' && event.nativeEvent.composedPath().includes(active.anchor.el)) return
            dismiss(false)
          }}>
          {running && website && page ? <LiveEdit key={`${shown!.identity.checkpoint}:${page.route}`} held={held} id={website}
            page={page} size={size} select={select} onPick={({el,dx,dy,field,block})=>{
              if (!canAct) return
              if (field) begin('text',field,{el,dx,dy},{value:field.value,limit:field.limit,caret:field.value.length,width:240,rows:2})
              else begin('prompt',block,{el,dx,dy})
            }} /> : <div className={styles.paper} ref={paper}>
            <div className={styles.site} ref={site} style={fontFamily ? {'--edit-font':fontFamily} as CSSProperties : undefined}/>
            {shadow && createPortal(<Fragment key={page?.route}>{render(0)}</Fragment>,shadow)}
          </div>}
        </div>
        {active && (active.mode === 'prompt' ?
          <div className={styles.prompt} ref={controls} role="dialog" aria-label="Ask Pi" onKeyDown={keys}>
            <div className={styles.promptTop}>
              <strong><span>{active.route}</span>{' · '}<span>{ready?.label ?? active.target.label}</span></strong>
              <button type="button" aria-label="Dismiss prompt" onClick={() => dismiss()} disabled={pending}>×</button>
            </div>
            <small>{ready?.recipient ?? 'Pi · this Website session’s main chat'}</small>
            <div className={styles.promptInput}>
              <textarea rows={2} ref={input} aria-label="Instruction for Pi" placeholder="What should change?" value={draft}
                onChange={event => setDraft(event.target.value)} maxLength={2000} readOnly={pending || stale} />
              <button type="button" aria-label="Send instruction to Pi" onClick={event => void submit(event)} disabled={locked}>↑</button>
            </div>
            {ready?.context && <details className={styles.context}>
              <summary>Context sent with your instruction</summary>
              <div>{ready.context}</div>
            </details>}
            {staleInput && <small role="status">{staleInput}</small>}
            {recheck}
            <ErrorLine text={error || undefined} />
          </div> :
          <div className={running ? styles.prompt : styles.inlineActions} ref={controls} onKeyDown={keys}>
            {running && <><strong>{active.target.label}</strong><div className={styles.promptInput}>
              <textarea aria-label="Edit selected text" ref={input} rows={2} maxLength={active.browserField?.limit}
                value={draft} readOnly={pending || stale} onChange={event=>setDraft(event.target.value)} />
            </div></>}
            {staleInput && <small role="status">{staleInput}</small>}
            {recheck}
            <ErrorLine text={error || undefined} />
            <button type="button" aria-label="Cancel text edit" title="Cancel (Esc)" onClick={() => dismiss()} disabled={pending}>×</button>
            <button type="button" aria-label="Save text edit" title="Save (Enter)" onClick={event => void submit(event)} disabled={locked}>✓</button>
          </div>)}
        <div className={styles.visuallyHidden} role="status">{notice}</div>
      </div>}
  </>
}
