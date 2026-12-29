import { arr, checkValue, int, lit, obj, oneOf, opt, str, ThingId, union, type Static } from '@earendil-works/pi-roam/v1'

export const EditIdentity = obj({
  pane: ThingId, widget: ThingId, version: int({ min: 1 }), checkpoint: str({ pattern: '^(?:[a-f0-9]{40}|[a-f0-9]{64})$' }),
})

export const EDIT_SCENE_READ_RETRY = 'doable.sites.edit-scene-retry'

// Browser-safe renderer vocabulary. Each renderer still checks it at use.
export const EDIT_HTML_TAGS = [
  'span', 'footer', 'aside', 'figure', 'figcaption', 'address', 'blockquote', 'ul', 'em', 'small', 'b', 'i', 'h4', 'h5', 'h6', 'time', 'code', 'pre', 'dl', 'dt', 'dd', 'main', 'nav', 'a', 'header', 'h1', 'h2', 'h3', 'p', 'div', 'article', 'section', 'ol', 'li', 'strong',
] as const
export const EDIT_SVG_SHAPES = ['circle', 'polygon', 'path', 'ellipse'] as const
export const EDIT_TAGS = [...EDIT_HTML_TAGS, 'svg', ...EDIT_SVG_SHAPES] as const
export const EDIT_CLASSES = ['brand-surface', 'brand-mark', 'hero', 'brand-action', 'cards', 'signup'] as const
export const EDIT_INERT_ROLES = ['form', 'label', 'input', 'button', 'details', 'summary'] as const
export const EditTag = oneOf(...EDIT_TAGS)
export const EditClass = str({ pattern: '^[a-zA-Z0-9_ -]+$', max: 256 })
export const EditInertRole = oneOf(...EDIT_INERT_ROLES)
const label = str({ min: 1, max: 180, pattern: '^[a-zA-Z0-9 ·-]+$' })
const key = str({ min: 1, max: 180, pattern: '^[a-z0-9.-]+$' })
export const EditBlock = obj({ key, label })
const numeric = opt(str({ pattern: '^[0-9.]+$', max: 32 }))
const paint = opt(union([lit('none'), lit('currentColor')]))
// Names are also their React prop casing; the fixed viewBox and aria-hidden are renderer constants.
const svgProps = {
  cx: numeric, cy: numeric, r: numeric, opacity: numeric, rx: numeric, ry: numeric,
  points: opt(str({ pattern: '^[0-9., ]+$', max: 512 })),
  d: opt(str({ pattern: '^[0-9., MQTVHZ]+$', max: 512 })),
  fill: paint, stroke: paint,
}
export const EDIT_SVG_PROPS: readonly (keyof typeof svgProps)[] = Object.keys(svgProps) as (keyof typeof svgProps)[]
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
