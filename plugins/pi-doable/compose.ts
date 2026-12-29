import { mkdir, writeFile, rm, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Static } from '@earendil-works/pi-roam/v1'
import { checkValue } from '@earendil-works/pi-roam/v1'
import { DraftCopy, type Generation } from './contract.ts'

export class CompositionFailure extends Error {}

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
  if (!tags) throw new CompositionFailure('Unknown section')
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

function luminance(color: string) {
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) throw new CompositionFailure('Invalid accent')
  const [r, g, b] = [1, 3, 5].map(i => {
    const c = parseInt(color.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

// Normal text uses ink on paper; actions use paper on accent (on ink at hover).
export function readable({ paper, ink, accent }: { paper: string; ink: string; accent: string }) {
  const background = luminance(paper) + 0.05
  return [ink, accent].every(color => {
    const foreground = luminance(color) + 0.05
    return Math.max(background, foreground) / Math.min(background, foreground) >= 4.5
  })
}

function independentAccent(color: string) {
  return `.brand-action { background:${color}; color:${luminance(color) > 0.179 ? 'black' : 'white'} }\n`
}

// SSR, sitemap and Edit all use Home followed by navigation order.
export function routePaths({ pages }: Pick<Static<typeof Generation>, 'pages'>) {
  return ['/', ...pages.map(page => '/' + page.slug)]
}

export async function compose(src: string, input: Static<typeof Generation>) {
  const { pages } = input
  const paths = new Set(['index', 'route'])
  const check = (values: string[]) => {
    if (!values.length || values.length > 20 || new Set(values).size !== values.length ||
      values.some(value => !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(value))) throw new CompositionFailure('Invalid identifiers')
  }
  check(pages.map(p => p.slug))
  if (pages.length > 6) throw new CompositionFailure('Too many routes')
  for (const { sections } of [...pages, ...(input.home ? [{ sections: input.home }] : [])]) {
    check(sections.map(s => s.id))
    for (const section of sections) {
      itemTags(section.kind)
      check(section.items.map(i => i.id))
    }
  }
  if (pages.some(page => paths.has(page.slug))) throw new CompositionFailure('Reserved route')
  const route = (file: string) => join(src, 'routes', file)
  await rm(route('details.tsx'))
  const sitemap = route('sitemap[.]xml.ts')
  await writeFile(sitemap, (await readFile(sitemap, 'utf8')).replace("['/', '/details']",
    JSON.stringify(routePaths(input))))
  await writeFile(join(src, 'styles.css'), generatedStyles(input))
  const put = (name: string, data: unknown) => writeFile(join(src, name + '.en.json'), JSON.stringify(data, null, 2) + '\n')
  const hero = { heading: input.heading, description: input.description, cta: input.cta,
    audience: 'Everyone is welcome.', brand: input.brand }
  if (checkValue(DraftCopy, hero)) throw new CompositionFailure('Invalid draft copy')
  await put('hero', hero)
  await put('navigation', { home: homeLabel, pages: Object.fromEntries(pages.map(p => [p.slug, p.title])) })
  const imports = `import { createFileRoute, Link } from '@tanstack/react-router'
import hero from '../hero.en.json'
import nav from '../navigation.en.json'
`
  const mark = input.designSystem ? '<div className="brand-mark" aria-hidden="true" />' : ''
  const nav = `<nav>${mark}<Link to="/">{nav.home}</Link>${pages.map(p =>
    `<Link to="/${p.slug}">{nav.pages["${p.slug}"]}</Link>`).join('')}</nav>`
  if (input.signup) await put('signup', { ...input.signup, notice: signupNotice })
  const home = input.signup ? `<div className="signup"><header>
      <h1>{hero.heading}</h1><p>{hero.description}</p></header>
      <form onSubmit={event => { event.preventDefault(); event.currentTarget.reset(); setDone(true) }}>
        <p>{signup.notice}</p>
        <label>{signup.label}<input required type="email" autoComplete="off" onChange={() => setDone(false)} /></label>
        <button type="submit" className="brand-action">{hero.cta}</button>
        <p role="status">{done && signup.confirmation}</p>
      </form></div>` : `<header className="hero"><h1>{hero.heading}</h1><div><p>{hero.description}</p>
    <Link className="brand-action" to="/${pages[0].slug}">{hero.cta}</Link></div></header>`
  const art = input.illustration === 'mountains'
    ? `<circle cx="100" cy="16" r="13" opacity=".4"/><polygon points="0,52 54,2 90,36 123,10 160,52"/>`
    : input.illustration === 'orbit'
      ? `<circle cx="80" cy="26" r="21"/><ellipse cx="80" cy="26" rx="74" ry="12" fill="none" stroke="currentColor"/>`
      : `<circle cx="36" cy="18" r="14" opacity=".4"/>
             <path d="M0 18Q40 60 80 24T160 18V52H0Z" opacity=".25"/>
             <path d="M0 32Q40 64 80 34T160 32V52H0Z"/>`
  // Compile only requested sections, keeping behavior and navigation out of copy.
  for (const page of [{ slug: 'index', sections: input.home ?? [] }, ...pages]) {
    const sectionImports = []
    const sections = []
    for (const [i, section] of page.sections.entries()) {
      const file = `copy/${page.slug}/${section.id}`
      await mkdir(join(src, 'copy', page.slug), { recursive: true })
      await put(file, { heading: section.heading, items: section.items })
      const copy = `block${i}`
      sectionImports.push(`import ${copy} from '../${file}.en.json'`)
      const items = `${copy}.items`
      const { title, text } = itemTags(section.kind)
      const heading = `<${title}>{item.title}</${title}>`
      const body = section.kind === 'cards'
        ? `<div className="cards">{${items}.map(item => <article key={item.id}>
           <svg aria-hidden="true" viewBox="0 0 160 52">
             ${art}
           </svg>
           ${heading}<${text}>{item.text}</${text}>
         </article>)}</div>`
        : section.kind === 'faq'
          ? `{${items}.map(item => <details key={item.id}>${heading}<${text}>{item.text}</${text}></details>)}`
          : `<ol>{${items}.map(item => <${text} key={item.id}>${heading}{item.text}</${text}>)}</ol>`
      sections.push(`<section id="${section.id}"><h2>{${copy}.heading}</h2>${body}</section>`)
    }
    const intro = imports + sectionImports.join('\n') + '\n'
    const content = sections.join('\n')
    const code = page.slug === 'index' ? `${intro}
${input.previewTests ? `import { PreviewTests } from '../integrations'` : ''}
${input.signup ? `import { useState } from 'react'
import signup from '../signup.en.json'` : ''}
export const Route = createFileRoute('/')({ component: Home })
function Home() {
  ${input.signup ? 'const [done, setDone] = useState(false)' : ''}
  return <main className="brand-surface">${nav}
    ${home}
    ${content}
    ${input.previewTests ? '{import.meta.env.DEV && <PreviewTests />}' : ''}
  </main>
}
` : `${intro}
export const Route = createFileRoute('/${page.slug}')({
  head: () => ({ meta: [{ title: nav.pages["${page.slug}"] + ' · ' + hero.heading }] }),
  component: () => <main className="brand-surface">${nav}<h1>{nav.pages["${page.slug}"]}</h1>
    ${content}
  </main>
})
`
    await writeFile(route(page.slug + '.tsx'), code)
  }
}

export function generatedStyles(input: Static<typeof Generation>, version: 'current' | 'preMark' = 'current') {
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
