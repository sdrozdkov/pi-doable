// Only for recognizing saved Edit projections. Never use this stylesheet to generate a website.
import type { Static } from '@earendil-works/pi-roam/v1'
import type { RevisionInput } from './contract.ts'
import { luminance, SourceFailure } from './website-source.ts'

export const homeLabel = 'Home'
export const signupNotice = 'Demo only · No data is sent or saved.'

// Only fixed markup from this vocabulary enters generated JSX. Edit checks
// each actual SSR text run and its enclosing tag independently.
const sectionTags = new Map([
  ['schedule', { title: 'strong', text: 'li' }],
  ['faq', { title: 'summary', text: 'p' }],
  ['cards', { title: 'h3', text: 'p' }],
])

export function itemTags(kind: string) {
  const tags = sectionTags.get(kind)
  if (!tags) throw new SourceFailure('Unknown section')
  return tags
}

// Only validated route identifiers and numeric indices enter code. All prose
// goes through JSON imports and React text nodes, never HTML or templates.
const layout = (mapped: boolean) => `@import './design.css';
* { box-sizing: border-box }
body { margin: 0; font: 1.15rem/1.55 system-ui; color: #142947; background: #f6f5f0 }
main { min-height: 100dvh; padding: clamp(1rem,6vw,7rem); overflow-wrap: anywhere }
nav { display:flex; flex-wrap:wrap; gap:1.4rem; align-items:center }
a { color: inherit; padding-block:.75rem }
h1 { font: bold clamp(2.75rem,8vw,8rem)/1.05 Georgia,serif; letter-spacing:-.04em; max-width:16ch }
p { max-width:50ch }
.brand-action { display:inline-block; ${mapped ? '' : 'padding:1rem 2rem;'} margin-block:1rem; background:var(--brand-accent,#183e92); color:var(--brand-paper,white) }
button, input { font:inherit; max-width:100%; padding:.6rem; border:1px solid }
button, summary { cursor:pointer }
summary { padding-block:1rem; font-weight:bold }
details { border-bottom:1px solid }
form { padding:2rem; border:1px solid; align-self:center }
input { display:block; width:100%; margin-top:.75rem }
@media(min-width:54rem){ .signup { display:grid; gap:2rem; grid-template-columns:1.1fr 1fr; align-items:center } }
section { margin-top:4rem }
.cards { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(18rem,100%),1fr)); gap:2rem }
article { padding:1rem; border:1px solid }
svg { display:block; width:100%; fill:currentColor }
article:nth-child(even) svg { transform:scaleX(-1) }
ol { padding:0; list-style:none }
li { display:grid; grid-template-columns:minmax(6rem,1fr) 3fr; gap:1rem; padding:1.4rem 0; border-top:1px solid }
@media(max-width:36rem){ li { grid-template-columns:1fr } }
`

function independentAccent(color: string) {
  return `.brand-action { background:${color}; color:${luminance(color) > 0.179 ? 'black' : 'white'} }\n`
}

export function legacyStyles(input: Static<typeof RevisionInput>, version: 'current' | 'preMark' = 'current') {
  const accent = input.accent && !input.designSystem ? independentAccent(input.accent) : ''
  const font = input.designSystem ? 'var(--brand-font, Georgia)' :
    input.typography === 'mono' ? 'monospace' : input.typography === 'sans' ? 'system-ui' : 'Georgia,serif'
  const split = input.composition === 'split' ? `
@media(min-width:54rem){ .hero { display:grid; grid-template-columns:1.2fr 1fr; gap:2rem; align-items:center } }
` : ''
  // The imported .brand-action wins over layout defaults, including logical padding.
  const mapped = !!input.designSystem && version === 'current'
  const base = layout(mapped) + (mapped ? `nav .brand-mark { width:2.5rem; height:2.5rem }
a:where(.brand-action), button:where(.brand-action) { padding:1rem 2rem }
` : '')
  return base + accent + `h1 { font-family:${font} }\n` + split
}
