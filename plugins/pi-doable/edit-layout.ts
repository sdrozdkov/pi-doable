// Geometry for the owned Edit scene, not Widget state or an action target.
export function layoutEditPage(view: HTMLElement, paper: HTMLElement, site: HTMLElement, size: string) {
  const available = view.clientWidth, width = Number(size) || available
  if (!width) return
  const scale = Math.min(1, available/width)
  site.style.width = `${width}px`
  site.style.transform = `scale(${scale})`
  site.style.setProperty('--height',`${view.clientHeight/scale}px`)
  paper.style.width = `${width*scale}px`
  paper.style.height = `${Math.ceil(site.offsetHeight*scale)}px`
}

export function placeEditControl(base: HTMLElement, view: HTMLElement, box: HTMLElement,
  anchor: HTMLElement, point?: {dx:number;dy:number}) {
  const vv = window.visualViewport
  const pane = base.getBoundingClientRect(), canvas = view.getBoundingClientRect()
  const edgeLeft = Math.max(canvas.left, vv?.offsetLeft ?? 0) + 8
  const edgeTop = Math.max(canvas.top, vv?.offsetTop ?? 0) + 8
  const edgeRight = Math.min(canvas.right,(vv?.offsetLeft ?? 0) + (vv?.width ?? window.innerWidth)) - 8
  const edgeBottom = Math.min(canvas.bottom,(vv?.offsetTop ?? 0) + (vv?.height ?? window.innerHeight)) - 8
  box.style.maxWidth = `${Math.max(0,edgeRight-edgeLeft)}px`
  box.style.maxHeight = `${Math.max(0,edgeBottom-edgeTop)}px`
  const rect = anchor.getBoundingClientRect()
  const x = point ? rect.left+point.dx : rect.right-box.offsetWidth
  const y = point ? rect.top+point.dy : rect.bottom
  const left = Math.max(edgeLeft, Math.min(x,edgeRight-box.offsetWidth))
  const aboveOrBelow = y+6+box.offsetHeight <= edgeBottom ? y+6 : y-box.offsetHeight-6
  const top = Math.max(edgeTop,Math.min(aboveOrBelow,edgeBottom-box.offsetHeight))
  box.style.left = `${left-pane.left}px`
  box.style.top = `${top-pane.top}px`
}
