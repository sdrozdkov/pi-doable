// Runs only in the untrusted preview origin. A hit is a hint, never an
// instruction, a receipt, a copy proposal or an authority to edit.
export function pickerScript(piOrigin: string) {
  return `<script>(() => {
    document.currentScript.remove()
    const host = ${JSON.stringify(piOrigin)}
    const send = data => parent.postMessage({ ...data, route:location.pathname }, host)
    let picking = true
    const ring = document.createElement('div')
    ring.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483647;outline:2px dashed #2684ff;outline-offset:-2px;box-shadow:inset 0 0 0 3px #ffffff99'
    function mark(el) {
      if (!picking || !el || el === document.documentElement) return ring.remove()
      const r = el.getBoundingClientRect()
      Object.assign(ring.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'})
      if (!ring.isConnected) document.body.append(ring)
    }
    addEventListener('message', e => {
      if (e.source !== parent || e.origin !== host || e.data?.type !== 'doable.mode') return
      if (picking !== e.data.select) {ring.remove(); keyboardTarget = undefined}
      picking = e.data.select === true
    })
    addEventListener('scroll', () => ring.remove(), true)
    addEventListener('pointermove', e => {keyboardTarget = undefined; mark(e.target)}, true)
    addEventListener('focusin', e => mark(e.target), true)
    document.addEventListener('pointerleave', () => ring.remove())
    function pick(e, el = e.target) {
      if (!picking || !e.isTrusted || !(el instanceof Element)) return
      e.preventDefault(); e.stopImmediatePropagation()
      mark(el)
      let path = '', node = el
      for (let depth=0; node && node !== document.body && depth<40; depth++) {
        let index = 1
        for (let prev=node.previousElementSibling; prev; prev=prev.previousElementSibling) index++
        path = '.'+index+path
        node = node.parentElement
      }
      if (node !== document.body) return
      const text = [...el.childNodes].filter(n => n.nodeType === 3 && n.data.trim())
      const rect = el.getBoundingClientRect()
      send({type:'doable.pick',path:'dom'+path, tag:el.localName,
        text:!e.altKey && text.length===1 && text[0].length<=500 ? text[0].data : undefined,
        x:(e.clientX ?? rect.left)/innerWidth,y:(e.clientY ?? rect.top)/innerHeight})
    }
    // Keyboard users can move between non-focusable text and model blocks
    // without changing the website's tab order or the hydrated markup.
    let keyboardTarget
    addEventListener('click', pick, true)
    addEventListener('keydown', e => {
      if (!picking || !e.isTrusted) return
      if (e.key==='ArrowDown' || e.key==='ArrowUp') {
        const targets = [...document.body.querySelectorAll('h1,h2,h3,p,button,a,section,article,canvas,[role=img],summary,li,figcaption')]
          .filter(el => el.getClientRects().length)
        if (!targets.length) return
        e.preventDefault(); e.stopImmediatePropagation()
        const start = targets.indexOf(keyboardTarget || e.target)
        keyboardTarget = targets[(start+(e.key==='ArrowDown'?1:-1)+targets.length)%targets.length]
        keyboardTarget.scrollIntoView({block:'nearest'}); mark(keyboardTarget)
      } else if (e.key==='Enter' || e.key===' ') pick(e,keyboardTarget || e.target)
      else keyboardTarget = undefined
    }, true)
    send({type:'doable.ready'})
  })()</script>`
}
