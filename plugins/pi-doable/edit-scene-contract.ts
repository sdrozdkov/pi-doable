import { arr, checkValue, int, lit, obj, oneOf, opt, str, ThingId, union, type Static } from '@earendil-works/pi-roam/v1'

export const EditIdentity = obj({
  pane: ThingId, widget: ThingId, version: int({ min: 1 }), checkpoint: str({ pattern: '^(?:[a-f0-9]{40}|[a-f0-9]{64})$' }),
})

export const EDIT_SCENE_READ_RETRY = 'doable.sites.edit-scene-retry'

// Browser-safe renderer vocabulary. Each renderer still checks it at use.
export const EDIT_HTML_TAGS = [
  'br', 'hr', 'span', 'footer', 'aside', 'figure', 'figcaption', 'address', 'blockquote', 'ul', 'em', 'small', 'b', 'i', 'h4', 'h5', 'h6', 'time', 'code', 'pre', 'dl', 'dt', 'dd', 'main', 'nav', 'a', 'header', 'h1', 'h2', 'h3', 'p', 'div', 'article', 'section', 'ol', 'li', 'strong',
] as const
export const EDIT_SVG_SHAPES = ['circle', 'polygon', 'path', 'ellipse', 'rect', 'line', 'polyline', 'g', 'defs', 'linearGradient', 'radialGradient', 'stop', 'svgText'] as const
export const EDIT_TAGS = [...EDIT_HTML_TAGS, 'svg', ...EDIT_SVG_SHAPES] as const
export const EDIT_CLASSES = ['brand-surface', 'brand-mark', 'hero', 'brand-action', 'cards', 'signup'] as const
export const EDIT_INERT_ROLES = ['form', 'label', 'input', 'button', 'details', 'summary'] as const
export const EditTag = oneOf(...EDIT_TAGS)
export const EditClass = str({ pattern: '^[a-zA-Z0-9_ -]+$', max: 256 })
export const EditInertRole = oneOf(...EDIT_INERT_ROLES)
const label = str({ min: 1, max: 180, pattern: '^[a-zA-Z0-9 ·-]+$' })
const key = str({ min: 1, max: 180, pattern: '^[a-z0-9.-]+$' })
export const EditBlock = obj({ key, label })
// SVG is a vocabulary of primitives, never a forwarded subtree. In particular,
// paint servers can only be local gradient references issued by projectDOM.
const numeric = opt(str({ pattern: '^-?[0-9.]+%?$', max: 32 }))
const paint = opt(str({ pattern: '^(?:[a-zA-Z]+|#[a-fA-F0-9]{3,8}|rgba?\\([0-9., %/]+\\)|url\\(#edit-gradient-[0-9]+\\))$', max: 64 }))
const svgProps = {
  viewBox: opt(str({ pattern: '^[-0-9., ]+$', max: 128 })),
  x: numeric, y: numeric, width: numeric, height: numeric, x1: numeric, x2: numeric, y1: numeric, y2: numeric,
  cx: numeric, cy: numeric, r: numeric, opacity: numeric, rx: numeric, ry: numeric,
  points: opt(str({ pattern: '^[-0-9., ]+$', max: 4096 })),
  d: opt(str({ pattern: '^[-0-9., AaCcEeHhLlMmQqSsTtVvZz]+$', max: 8192 })),
  transform: opt(str({ pattern: '^(?:(?:translate|rotate|scale|matrix|skewX|skewY)\\([-0-9., ]+\\) *)+$', max: 256 })),
  fill: paint, stroke: paint, fillOpacity: numeric, strokeOpacity: numeric, strokeWidth: numeric,
  strokeLinecap: opt(oneOf('round','butt','square')), strokeLinejoin: opt(oneOf('round','miter','bevel')),
  fillRule: opt(oneOf('evenodd','nonzero')), fontSize: numeric, fontWeight: numeric,
  textAnchor: opt(oneOf('middle','start','end')),
  id: opt(str({ pattern: '^edit-gradient-[0-9]+$', max: 32 })),
  gradientUnits: opt(oneOf('userSpaceOnUse','objectBoundingBox')), offset: numeric, stopOpacity: numeric, stopColor: paint,
}
export const EDIT_SVG_PROPS: readonly (keyof typeof svgProps)[] = Object.keys(svgProps) as (keyof typeof svgProps)[]
export const svgAttribute = (key: keyof typeof svgProps) => key === 'viewBox' || key === 'gradientUnits'
  ? key : key.replace(/[A-Z]/g, c => '-' + c.toLowerCase())
export const EditSvg = obj(svgProps)
export const validEditSvgProps = (value: unknown): value is Static<typeof EditSvg> => checkValue(EditSvg, value) === undefined
export const EditNode = union([
  obj({ tag: lit('text'), text: str({ max: 500 }), field: opt(obj({ key, label, limit: int({ min: 0, max: 500 }) })) }),
  obj({
    tag: EditTag, children: arr(int({ min: 0, max: 4999 }), { max: 5000 }), className: opt(EditClass),
    node: opt(EditInertRole), block: opt(EditBlock), svg: opt(EditSvg),
  }),
])
export const EditScene = obj({
  css: str({ max: 32 * 1024 }),
  font: opt(str({ pattern: '^[a-zA-Z0-9+/]+={0,2}$', max: 2 * 1024 * 1024 })),
  pages: arr(obj({ route: str({ pattern: '^/[a-z0-9-]*$', max: 81 }), nodes: arr(EditNode, { min: 1, max: 5000 }) }), { min: 1, max: 7 }),
})
export type EditIdentity = Static<typeof EditIdentity>
export type EditNode = Static<typeof EditNode>
export type EditScene = Static<typeof EditScene>
