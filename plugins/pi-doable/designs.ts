import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { git } from './git.ts'

// A private, create-only ref per package. Not part of HEAD or any draft checkout.
const prefix = 'refs/doable/designs/'
function ref(pin: string) {
  if (
    typeof pin !== 'string' ||
    pin.length > 80 ||
    !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*@(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}$/.test(pin) ||
    pin.startsWith('starter@')
  )
    throw Error('Invalid pin')
  return prefix + pin
}

// Explicit adaptation format, not a vendor parser. No original file names,
// executable content or free text are ever interpolated into generated CSS.
function normalize(source: string) {
  const { pin, brand, tokens, components, assets, guidance, originals } = JSON.parse(source)
  ref(pin)
  const { paper, ink, accent, font } = tokens
  const { button } = components
  const { mark } = assets
  if (
    !originals ||
    typeof originals !== 'object' ||
    Array.isArray(originals) ||
    !Object.keys(originals).length ||
    !Object.values(originals).every((value) => typeof value === 'string') ||
    typeof brand !== 'string' ||
    !brand.trim() ||
    brand !== brand.trim() ||
    brand.length > 80 ||
    /[\x00-\x1f]/.test(brand) ||
    typeof guidance !== 'string' ||
    !guidance.trim() ||
    guidance.length > 480 ||
    ![paper, ink, accent].every(
      (color) => typeof color === 'string' && /^#[a-fA-F0-9]{6}$/.test(color),
    ) ||
    !['serif', 'system-ui', 'monospace'].includes(font) ||
    !['square', 'soft', 'pill'].includes(button) ||
    typeof mark !== 'string' ||
    mark.length > 1024 ||
    !/^M[MLHVZCQ0-9., -]+Z$/.test(mark)
  )
    throw Error('Invalid adaptation')
  return { card: { pin, brand, paper, ink, accent }, guidance, mark, font, button }
}
export async function publishDesign(repo: string, source: string) {
  const { card } = normalize(source)
  const dir = await mkdtemp(join(tmpdir(), 'design-'))
  try {
    const file = join(dir, 'source')
    await writeFile(file, source)
    const blob = await git(repo, ['hash-object', '-w', '--no-filters', file])
    await git(repo, ['update-ref', ref(card.pin), blob, ''])
    return card
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
export async function designSource(repo: string, pin: string) {
  return (
    await promisify(execFile)('git', ['cat-file', 'blob', ref(pin)], {
      cwd: repo,
      env: { PATH: process.env.PATH },
      timeout: 15000,
    })
  ).stdout
}
async function resolve(repo: string, pin: string) {
  const design = normalize(await designSource(repo, pin))
  if (design.card.pin !== pin) throw Error('Mismatched design')
  return design
}
export async function designs(repo: string) {
  const pins = await git(repo, ['for-each-ref', '--format=%(refname)', prefix])
  const result = []
  for (const name of pins.split('\n').filter(Boolean))
    result.push((await resolve(repo, name.slice(prefix.length))).card)
  return result
}

export async function theme(repo: string, pin: string) {
  const {
    card: { brand, paper, ink, accent },
    button,
    font,
    mark,
    guidance,
  } = await resolve(repo, pin)
  const radius = button === 'square' ? '0' : button === 'soft' ? '0.75rem' : '999px'
  const icon = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="${accent}" d="${mark}"/></svg>`,
  ).toString('base64')
  return {
    brand,
    guidance,
    css: `:root {
  --brand-paper: ${paper}; --brand-ink: ${ink}; --brand-accent: ${accent};
  --brand-font: ${font}; --brand-radius: ${radius};
}
.brand-surface { background: var(--brand-paper); color: var(--brand-ink); font-family: var(--brand-font); }
.brand-copy { color: var(--brand-ink); }
.brand-action { background: var(--brand-accent); color: var(--brand-paper); border-radius: var(--brand-radius); }
.brand-action:hover { background: var(--brand-ink); }
.brand-mark { border-radius: 0; background: url(data:image/svg+xml;base64,${icon}) center / contain no-repeat; }
`,
  }
}
