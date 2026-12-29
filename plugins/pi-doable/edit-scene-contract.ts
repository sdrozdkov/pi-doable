import { arr, int, lit, obj, opt, str, ThingId, union, type Static } from '@earendil-works/pi-roam/v1'

export const EditIdentity = obj({
  pane: ThingId, widget: ThingId, version: int({ min: 1 }), checkpoint: str({ pattern: '^(?:[a-f0-9]{40}|[a-f0-9]{64})$' }),
})

export const EditTag = union([
  lit('main'), lit('nav'), lit('a'), lit('header'), lit('h1'), lit('h2'), lit('h3'), lit('p'), lit('div'),
  lit('article'), lit('section'), lit('ol'), lit('li'), lit('strong'), lit('svg'), lit('circle'), lit('polygon'),
  lit('path'), lit('ellipse'),
])
export const EditClass = union([
  lit('brand-surface'), lit('brand-mark'), lit('hero'), lit('brand-action'), lit('cards'), lit('signup'),
])
export const EditInertRole = union([lit('form'), lit('label'), lit('input'), lit('button'), lit('details'), lit('summary')])
const label = str({ min: 1, max: 180, pattern: '^[a-zA-Z0-9 ·-]+$' })
const key = str({ min: 1, max: 180, pattern: '^[a-z0-9.-]+$' })
export const EditBlock = obj({ key, label })
const numeric = opt(str({ pattern: '^[0-9.]+$', max: 32 }))
const paint = opt(union([lit('none'), lit('currentColor')]))
// Names are also their React prop casing; the fixed viewBox and aria-hidden are renderer constants.
export const EditSvg = obj({
  cx: numeric, cy: numeric, r: numeric, opacity: numeric, rx: numeric, ry: numeric,
  points: opt(str({ pattern: '^[0-9., ]+$', max: 512 })),
  d: opt(str({ pattern: '^[0-9., MQTVHZ]+$', max: 512 })),
  fill: paint, stroke: paint,
})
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
