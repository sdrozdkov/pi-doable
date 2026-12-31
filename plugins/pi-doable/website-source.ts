import { readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { checkValue, type Static } from '@earendil-works/pi-roam/v1'
import { DraftCopy, type RevisionInput } from './contract.ts'

export class SourceFailure extends Error {}

export function luminance(color: string) {
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) throw new SourceFailure('Invalid accent')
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

// SSR, sitemap and Edit all use Home followed by navigation order.
export function routePaths({ pages }: Pick<Static<typeof RevisionInput>, 'pages'>) {
  return ['/', ...pages.map(page => '/' + page.slug)]
}

type Input = Static<typeof RevisionInput>

// Paths and router plumbing belong to the host. All UI, navigation, visuals
// and interactions belong to the submitted source. Never import it here.
export async function writeWebsite(src: string, input: Input) {
  const { source, pages, heading, description, cta, brand } = input
  if (!source) throw new SourceFailure('Supply the complete website source.')
  const used = new Set(['index', 'route'])
  for (const { slug } of pages) {
    if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(slug) || used.has(slug))
      throw new SourceFailure('Use unique lowercase route slugs other than index and route.')
    used.add(slug)
  }
  let copy: unknown
  try { copy = JSON.parse(source.copy) } catch { throw new SourceFailure('Supply valid English copy JSON.') }
  if (!copy || typeof copy !== 'object' || Array.isArray(copy)) throw new SourceFailure('Expected a copy object.')
  if (Object.entries(copy).some(([k,v]) => !/^[a-z][a-z0-9-]{0,79}$/.test(k) || typeof v !== 'string' || v.length > 500))
    throw new SourceFailure('Use lowercase English copy keys and string values up to 500 characters.')
  const hero = { heading, description, cta, audience: 'Everyone is welcome.', brand }
  if (checkValue(DraftCopy, hero)) throw new SourceFailure('Invalid draft copy.')
  const put = (name: string, text: string) => writeFile(join(src, name), text)
  await rm(join(src, 'routes/details.tsx'))
  await put('App.tsx', source.app)
  await put('styles.css', `@import './design.css';\n${source.css}`)
  await put('content.en.json', source.copy)
  await put('hero.en.json', JSON.stringify(hero, null, 2) + '\n')
  await put('navigation.en.json', JSON.stringify({ pages: Object.fromEntries(pages.map(p => [p.slug, p.title])) }, null, 2) + '\n')
  await put('../DESIGN.md', source.design)
  const paths = routePaths(input)
  const shell = 'routes/__root.tsx'
  await put(shell, (await readFile(join(src, shell), 'utf8')).replace('links: [', "links: [{ rel: 'icon', href: 'data:,' }, "))
  const sitemap = 'routes/sitemap[.]xml.ts'
  await put(sitemap, (await readFile(join(src, sitemap), 'utf8')).replace("['/', '/details']", JSON.stringify(paths)))
  for (const path of paths) {
    const file = path === '/' ? 'index' : path.slice(1)
    await put(`routes/${file}.tsx`, `import { createFileRoute } from '@tanstack/react-router'
import App from '../App'
export const Route = createFileRoute('${path}')({ component: () => <App path="${path}" /> })
`)
  }
}
