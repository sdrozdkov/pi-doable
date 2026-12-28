import { uploadLimits, validMark } from './design-upload.ts'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { git } from './git.ts'

// A private, create-only ref per package. Not part of HEAD or any draft checkout.
const prefix = 'refs/doable/designs/'
export function validateDesignPin(pin: string) {
  if (
    typeof pin !== 'string' ||
    pin.length > 80 ||
    !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*@(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}$/.test(pin) ||
    pin.startsWith('starter@')
  )
    throw Error('Invalid pin')
}
function ref(pin: string) {
  validateDesignPin(pin)
  return prefix + pin
}

// Normalize only reviewed declarations, never copy selectors, URLs or scripts.
function actionStyle(button: unknown) {
  if (button === 'square' || button === 'soft' || button === 'pill')
    return {
      radius: button === 'square' ? '0' : button === 'soft' ? '0.75rem' : '999px',
      extra: '',
    }
  if (
    !button ||
    typeof button !== 'object' ||
    !('css' in button) ||
    typeof button.css !== 'string' ||
    button.css.length > 256
  )
    throw Error('Invalid button')
  let radius = '0'
  const extra: string[] = []
  for (const line of button.css.trim().replace(/;$/, '').split(';')) {
    const match =
      /^(border-radius|letter-spacing|gap|padding-inline|padding-block):\s*(\d{1,3})px$/.exec(
        line.trim(),
      )
    if (!match) throw Error('Unsupported button declaration')
    if (match[1] === 'border-radius') radius = `${match[2]}px`
    // Reserve at least 60% of the containing block for the action label.
    else if (match[1] === 'padding-inline') extra.push(`padding-inline: min(${match[2]}px, 20%);`)
    else extra.push(`${match[1]}: ${match[2]}px;`)
  }
  return { radius, extra: extra.join(' ') }
}

function typography(font: unknown, originals: Record<string, string>) {
  const generic = (value: unknown) =>
    value === 'system-ui' || value === 'serif' || value === 'monospace'
  if (generic(font)) return { family: font, face: '' }
  if (
    !font ||
    typeof font !== 'object' ||
    !('woff2' in font) ||
    typeof font.woff2 !== 'string' ||
    !('fallback' in font) ||
    !generic(font.fallback)
  )
    throw Error('Invalid font')
  const data = originals[font.woff2]
  const encoded =
    typeof data === 'string' &&
    /^data:(?:font\/woff2|application\/octet-stream);base64,([A-Za-z0-9+/]+={0,2})$/.exec(data)?.[1]
  if (!encoded) throw Error('Missing WOFF2')
  const bytes = Buffer.from(encoded, 'base64')
  if (
    bytes.length < 48 ||
    bytes.length > 120000 ||
    bytes.readUInt32BE(0) !== 0x774f4632 ||
    bytes.readUInt32BE(8) !== bytes.length ||
    bytes.toString('base64') !== encoded
  )
    throw Error('Invalid WOFF2 header')
  return {
    family: `BrandFont, ${font.fallback}`,
    face: `@font-face { font-family: BrandFont; src: url(data:font/woff2;base64,${encoded}) format('woff2'); font-display: swap; }\n`,
  }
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
    typeof mark !== 'string' ||
    mark.length > 1024 ||
    !/^M[MLHVZCQ0-9., -]+Z$/.test(mark)
  )
    throw Error('Invalid adaptation')
  return {
    card: { pin, brand, paper, ink, accent },
    guidance,
    mark,
    ...typography(font, originals),
    ...actionStyle(button),
  }
}
// Apply upload limits at publication, not when resolving older immutable archives.
function checkArchive(originals: Record<string, string>) {
  if (Object.keys(originals).length > uploadLimits.files) throw Error('Too many originals')
  let bytes = 0
  for (const [name, value] of Object.entries(originals)) {
    if (!name.trim() || name === '.' || name === '..' || /[\\/:\x00-\x1f]/.test(name) || !value)
      throw Error('Invalid original')
    if (value.startsWith('data:')) {
      const encoded = /^data:[^,]*;base64,(.+)$/.exec(value)?.[1]
      if (!encoded) throw Error('Missing attachment')
      const file = Buffer.from(encoded, 'base64')
      if (file.toString('base64') !== encoded) throw Error('Invalid attachment')
      bytes += file.length
    } else bytes += Buffer.byteLength(value)
    if (bytes > uploadLimits.bytes) throw Error('Archive too large')
  }
}

export async function publishDesign(repo: string, source: string) {
  const { card, mark } = normalize(source)
  if (!validMark(mark)) throw Error('Invalid mark')
  checkArchive(JSON.parse(source).originals)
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
    radius,
    extra,
    family,
    face,
    mark,
    guidance,
  } = await resolve(repo, pin)
  const icon = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="${accent}" d="${mark}"/></svg>`,
  ).toString('base64')
  return {
    brand,
    colors: { paper, ink, accent },
    guidance,
    css: `${face}:root {
  --brand-paper: ${paper}; --brand-ink: ${ink}; --brand-accent: ${accent};
  --brand-font: ${family}; --brand-radius: ${radius};
}
.brand-surface { background: var(--brand-paper); color: var(--brand-ink); font-family: var(--brand-font); }
.brand-copy { color: var(--brand-ink); }
.brand-action { background: var(--brand-accent); color: var(--brand-paper); border-radius: var(--brand-radius); ${extra} }
.brand-action:hover { background: var(--brand-ink); }
.brand-mark { border-radius: 0; background: url(data:image/svg+xml;base64,${icon}) center / contain no-repeat; }
`,
  }
}
