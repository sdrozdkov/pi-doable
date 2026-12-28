import { mkdir, writeFile, rm, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Static } from '@earendil-works/pi-roam/v1'
import type { Generation } from './contract.ts'

// Only validated route identifiers and numeric indices enter code. All prose
// goes through JSON imports and React text nodes, never HTML or templates.
const layout = `@import './design.css';
* { box-sizing: border-box }
body { margin: 0; font: 1.15rem/1.55 system-ui; color: #142947; background: #f6f5f0 }
main { min-height: 100dvh; padding: clamp(1rem,6vw,7rem); overflow-wrap: anywhere }
nav { display:flex; flex-wrap:wrap; gap:1.4rem; align-items:center }
a { color: inherit; padding-block:.75rem }
h1 { font: bold clamp(2.75rem,8vw,8rem)/1.05 Georgia,serif; letter-spacing:-.04em; max-width:16ch }
p { max-width:50ch }
.brand-action { display:inline-block; padding:1rem 2rem; margin-block:1rem; background:var(--brand-accent,#183e92); color:var(--brand-paper,white) }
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
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) throw Error('Invalid accent')
  const [r, g, b] = [1, 3, 5].map(i => {
    const c = parseInt(color.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return `.brand-action { background:${color}; color:${luminance > 0.179 ? 'black' : 'white'} }\n`
}

export async function compose(src: string, input: Static<typeof Generation>) {
  const { pages } = input
  const paths = new Set(['index', 'route'])
  const check = (values: string[]) => {
    if (!values.length || values.length > 20 || new Set(values).size !== values.length ||
      values.some(value => !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(value))) throw Error('Invalid identifiers')
  }
  check(pages.map(p => p.slug))
  if (pages.length > 6) throw Error('Too many routes')
  for (const { sections } of [...pages, ...(input.home ? [{ sections: input.home }] : [])]) {
    check(sections.map(s => s.id))
    for (const section of sections) {
      if (!['schedule', 'faq', 'cards'].includes(section.kind)) throw Error('Unknown section')
      check(section.items.map(i => i.id))
    }
  }
  if (pages.some(page => paths.has(page.slug))) throw Error('Reserved route')
  const route = (file: string) => join(src, 'routes', file)
  await rm(route('details.tsx'))
  const sitemap = route('sitemap[.]xml.ts')
  await writeFile(sitemap, (await readFile(sitemap, 'utf8')).replace("['/', '/details']",
    JSON.stringify(['/', ...pages.map(p => '/' + p.slug)])))
  const accent = input.accent && !input.designSystem ? independentAccent(input.accent) : ''
  await writeFile(join(src, 'styles.css'), layout + accent)
  const put = (name: string, data: unknown) => writeFile(join(src, name + '.en.json'), JSON.stringify(data, null, 2) + '\n')
  await put('hero', { heading: input.heading, description: input.description, cta: input.cta,
    audience: input.description, brand: input.brand })
  await put('navigation', { home: 'Home', pages: pages.map(p => p.title) })
  const imports = `import { createFileRoute, Link } from '@tanstack/react-router'
import hero from '../hero.en.json'
import nav from '../navigation.en.json'
`
  const nav = `<nav><Link to="/">{nav.home}</Link>${pages.map((p, i) =>
    `<Link to="/${p.slug}">{nav.pages[${i}]}</Link>`).join('')}</nav>`
  if (input.signup) await put('signup', { ...input.signup, notice: 'Demo only · No data is sent or saved.' })
  const home = input.signup ? `<div className="signup"><header>
      <h1>{hero.heading}</h1><p>{hero.description}</p></header>
      <form onSubmit={event => { event.preventDefault(); event.currentTarget.reset(); setDone(true) }}>
        <p>{signup.notice}</p>
        <label>{signup.label}<input required type="email" autoComplete="off" onChange={() => setDone(false)} /></label>
        <button type="submit" className="brand-action">{hero.cta}</button>
        <p role="status">{done && signup.confirmation}</p>
      </form></div>` : `<h1>{hero.heading}</h1><p>{hero.description}</p>
    <Link className="brand-action" to="/${pages[0].slug}">{hero.cta}</Link>`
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
      const body = section.kind === 'cards'
        ? `<div className="cards">{${items}.map(item => <article key={item.id}>
           <svg aria-hidden="true" viewBox="0 0 160 52">
             <circle cx="36" cy="18" r="14" opacity=".4"/>
             <path d="M0 18Q40 60 80 24T160 18V52H0Z" opacity=".25"/>
             <path d="M0 32Q40 64 80 34T160 32V52H0Z"/>
           </svg>
           <h3>{item.title}</h3><p>{item.text}</p>
         </article>)}</div>`
        : section.kind === 'faq'
          ? `{${items}.map(item => <details key={item.id}><summary>{item.title}</summary><p>{item.text}</p></details>)}`
          : `<ol>{${items}.map(item => <li key={item.id}><strong>{item.title}</strong>{item.text}</li>)}</ol>`
      sections.push(`<section id="${section.id}"><h2>{${copy}.heading}</h2>${body}</section>`)
    }
    const intro = imports + sectionImports.join('\n') + '\n'
    const content = sections.join('\n')
    const i = pages.findIndex(p => p.slug === page.slug)
    const code = i < 0 ? `${intro}
${input.signup ? `import { useState } from 'react'
import signup from '../signup.en.json'` : ''}
export const Route = createFileRoute('/')({ component: Home })
function Home() {
  ${input.signup ? 'const [done, setDone] = useState(false)' : ''}
  return <main className="brand-surface">${nav}
    ${home}
    ${content}
  </main>
}
` : `${intro}
export const Route = createFileRoute('/${page.slug}')({
  head: () => ({ meta: [{ title: nav.pages[${i}] + ' · ' + hero.heading }] }),
  component: () => <main className="brand-surface">${nav}<h1>{nav.pages[${i}]}</h1>
    ${content}
  </main>
})
`
    await writeFile(route(page.slug + '.tsx'), code)
  }
}
