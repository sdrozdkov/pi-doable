import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { setTimeout as delay } from 'node:timers/promises'
import { runVisualCheck } from './visual-check.ts'
import { EditFailure } from './edit.ts'
import { git, listWebsites } from './catalog.ts'

// Leave five seconds of the gateway’s 30-second grant for redemption.
export const previewLinkMs = 25_000

const execute = promisify(execFile)
// Only regular Git blobs under the selected src/. No checkout, symlinks,
// editable Compose/config files, hooks, secrets or canonical metadata.
async function source(repo: string, tree: string, dir: string) {
  const entries = await git(repo, ['ls-tree', '-r', '-z', tree, '--', 'src/'])
  for (const entry of entries.split('\0').filter(Boolean)) {
    const match = /^100(?:644|755) blob ([a-f0-9]+)\t(src\/[a-zA-Z0-9_.$@\[\]/-]+)$/.exec(entry)
    if (!match || match[2].split('/').some((p) => p.startsWith('.')))
      throw Error('Unsupported website file')
    const file = join(dir, match[2])
    await mkdir(join(file, '..'), { recursive: true })
    const { stdout } = await execute('git', ['cat-file', 'blob', match[1]], {
      cwd: repo,
      env: { PATH: process.env.PATH },
      timeout: 15000,
      encoding: 'buffer',
      maxBuffer: 8 * 1024 * 1024,
    })
    await writeFile(file, stdout)
  }
}

function runner(dir: string, project: string, relay = true) {
  const key = relay ? randomBytes(32).toString('hex') : ''
  const profile = relay ? ['--profile', 'gateway'] : []
  const compose = async (...args: string[]) =>
    (
      await execute('docker', ['compose', '-p', project, ...profile, ...args], {
        cwd: dir,
        timeout: relay ? 90000 : 30000,
        killSignal: 'SIGKILL',
        env: { PATH: process.env.PATH, HOME: process.env.HOME, ...(relay && { PI_DOABLE_RELAY_KEY: key }) },
      })
    ).stdout.trim()
  async function close() {
    await compose('down', '-t', '1', '--rmi', 'local')
    await rm(dir, { recursive: true, force: true })
  }
  return { compose, close, key }
}

async function copyStarter(dir: string) {
  const starter = process.env.PI_DOABLE_STARTER!
  for (const file of [
    'package.json',
    'pnpm-lock.yaml',
    'Dockerfile',
    '.dockerignore',
    'vite.config.ts',
    'tsconfig.json',
    'relay.mjs',
  ])
    await copyFile(join(starter, file), join(dir, file))
  return starter
}

async function available({ target, authorization }: { target: URL; authorization: string }) {
  const response = await fetch(target, {
    headers: { authorization }, redirect: 'error', signal: AbortSignal.timeout(5000),
  }).catch(() => null)
  await response?.body?.cancel().catch(() => {})
  // Relay failures lack the app marker. A broken page still has recovery controls.
  return response?.ok || response?.headers.get('x-preview-source') === 'app'
}

type Source =
  | { repo: string; tree: string }
  | { root: string; src: string; cpus: number; memory: number; sessionDraft?: boolean }
type Cleanup = { close?: () => Promise<void> }
async function start(input: Source, cleanup: Cleanup) {
  const project = ('tree' in input ? 'shared-' : 'draft-') + randomBytes(10).toString('hex')
  const dir =
    'tree' in input ? await mkdtemp(join(tmpdir(), 'doable-site-')) : join(input.root, project)
  if ('src' in input) await mkdir(dir, { mode: 0o700 })
  const { compose, close, key } = runner(dir, project)
  try {
    const starter = await copyStarter(dir)
    let template = await readFile(join(starter, 'compose.yaml'), 'utf8')
    if (!template.includes('127.0.0.1:5174:5174')) throw Error('Invalid relay template')
    if ('src' in input) {
      if (
        input.src.includes('$') ||
        !['source: ./src', 'cpus: 2', 'mem_limit: 1g'].every((s) => template.includes(s))
      )
        throw Error('Invalid draft template')
      // A route deleted during HMR can terminate Vite with an unhandled
      // ENOENT stream error. Recover the renderer in its existing slot so
      // the authenticated Vite socket can reconnect. Never restart the
      // relay, immutable checks, Personal previews or release containers.
      if (input.sessionDraft) {
        if (!template.includes('  site:\n')) throw Error('Invalid draft template')
        template = template.replace('  site:\n', `  site:
    restart: on-failure:2
    environment:
      VITE_SESSION_PREVIEW: '1'
`)
      }
      template = template
        .replace('source: ./src', 'source: ' + JSON.stringify(input.src))
        .replace('cpus: 2', `cpus: ${input.cpus}`)
        .replace('mem_limit: 1g', `mem_limit: ${input.memory}m`)
    }
    await writeFile(
      join(dir, 'compose.yaml'),
      template.replace('127.0.0.1:5174:5174', '127.0.0.1::5174'),
    )
    if ('tree' in input) await source(input.repo, input.tree, dir)
    // Register before up: a failed command may still have started containers.
    cleanup.close = close
    await compose('up', '--build', '-d', 'relay')
    const address = await compose('port', 'relay', '5174')
    if (!/^127\.0\.0\.1:\d+$/.test(address)) throw Error('Invalid relay binding')
    const target = new URL('http://' + address),
      authorization = `Bearer ${key}`
    for (let i = 0; i < 40; i++) {
      if (await available({ target, authorization })) return { target, authorization }
      await delay(350)
    }
    throw Error('Preview not ready')
  } catch (error) {
    if (!cleanup.close) await rm(dir, { recursive: true, force: true })
    throw error
  }
}

export class PreviewCapacity extends Error {}
export class PageFailure extends Error {}

// Count launches and stopping projects against capacity, and invalidate old
// grants before teardown: a loopback port can later belong to another relay.
function pool(limit: number, idle: number) {
  type Entry = {
    pending: ReturnType<typeof start>
    timer?: NodeJS.Timeout
    retired?: boolean
    cleanup: Cleanup
    stopping?: Promise<void>
  }
  const active = new Map<string, Entry>()
  let closed = false
  function schedule(key: string, entry: Entry, ms: number) {
    clearTimeout(entry.timer)
    entry.timer = setTimeout(() => void stop(key, entry).catch(() => {}), ms)
  }
  function stop(key: string, entry: Entry) {
    // Retire grants permanently, but share only the in-flight teardown attempt.
    entry.retired = true
    clearTimeout(entry.timer)
    entry.stopping ??= entry.pending
      .catch(() => undefined)
      .then(() => entry.cleanup.close?.())
      .then(() => {
        if (active.get(key) === entry) active.delete(key)
      })
      .catch((error) => {
        entry.stopping = undefined
        if (!closed) schedule(key, entry, 5000)
        throw error
      })
    return entry.stopping
  }
  return {
    async resolve(key: string, input: Source) {
      const started = performance.now()
      if (closed) throw Error('Closed')
      let entry = active.get(key)
      // The relay can outlive all renderer restart attempts. On explicit
      // Session reopen only, check it before extending idle or minting a link.
      if (entry && !entry.retired && 'src' in input && input.sessionDraft) {
        const route = await entry.pending.catch(() => undefined)
        if (entry.retired || !route || !(await available(route))) {
          await stop(key, entry)
          if (closed) throw Error('Closed')
          entry = active.get(key)
        }
      }
      while (entry?.retired) {
        await stop(key, entry)
        if (closed) throw Error('Closed')
        entry = active.get(key)
      }
      if (!entry) {
        if (active.size >= limit) throw new PreviewCapacity('Preview capacity reached')
        const cleanup: Cleanup = {}
        entry = { cleanup, pending: start(input, cleanup) }
        active.set(key, entry)
      }
      const current = entry
      const route = await current.pending.catch(async (error) => {
        await stop(key, current)
        throw error
      })
      const alive = () => !closed && !current.retired && active.get(key) === current
      function touch() {
        if (!alive()) return
        schedule(key, current, idle)
      }
      if (!alive()) throw Error('Closed')
      // The browser counts from request start. Credit time spent starting Compose
      // before idle begins, but leave transit and rendering inside the budget.
      const startupMs = performance.now() - started
      touch()
      const linkWindowMs = startupMs + Math.min(previewLinkMs, idle * 0.9)
      return { route, alive, touch, linkWindowMs }
    },
    async release(key: string) {
      const entry = active.get(key)
      if (entry) await stop(key, entry)
    },
    async close() {
      closed = true
      await Promise.allSettled([...active].map(([key, entry]) => stop(key, entry)))
    },
  }
}

export function sharedPreviews() {
  const shared = pool(4, 16 * 60 * 1000)
  return {
    async resolve(repo: string, id: string) {
      const rev = await git(repo, ['rev-parse', 'HEAD'])
      if (!(await listWebsites(repo, rev)).some((s) => s.id === id)) throw Error('Unknown website')
      const tree = await git(repo, ['rev-parse', `${rev}:sites/${id}`])
      const { route, linkWindowMs } = await shared.resolve(tree, { repo, tree })
      return { route, revision: rev, linkWindowMs }
    },
    close: shared.close,
  }
}

function limit(name: string, fallback: number, max: number) {
  const value = Number(process.env['PI_DOABLE_' + name] ?? fallback)
  if (!Number.isInteger(value) || value < 1 || value > max) throw Error('Invalid resource limit')
  return value
}
// Bound raw Edit responses (including development scripts) independently
// of the final, stricter Widget budget. Never persist partial input.
async function boundedText(response: Response, limit: number) {
  if (!response.body) throw Error('No response')
  const chunks: Uint8Array[] = []
  let length = 0
  const reader = response.body.getReader()
  while (true) {
    const { value: chunk, done } = await reader.read()
    if (done) break
    length += chunk.byteLength
    if (length > limit) {
      await reader.cancel()
      throw new EditFailure('Edit input too large.')
    }
    chunks.push(chunk)
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))
}

export async function draftPreviews(repo: string) {
  const root = resolve(repo) + '.runners'
  const drafts = pool(limit('DRAFT_LIMIT', 4, 64), limit('IDLE_SECONDS', 1800, 86400) * 1000)
  const cpus = limit('CPUS', 2, 32),
    memory = limit('MEMORY_MB', 1024, 32768)
  await mkdir(root, { recursive: true, mode: 0o700 })
  // A killed host can leave a running Compose project behind. Recover only
  // server-created descriptors here, never compose files from a worktree.
  for (const project of await readdir(root)) {
    if (!/^draft-[a-f0-9]{20}$/.test(project)) continue
    const dir = join(root, project)
    if ((await readdir(dir)).includes('compose.yaml')) await runner(dir, project).close()
    else await rm(dir, { recursive: true, force: true })
  }
  // Stop every orphan runner before removing its bind-mounted source.
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (entry.isDirectory() && /^check-[A-Za-z0-9]{6}$/.test(entry.name))
      await rm(join(root, entry.name), { recursive: true, force: true })
  }
  return {
    // A fresh immutable runner, never the live draft, a person's Preview,
    // or a public port. Keep its idle lease until Chromium has exited.
    async verify(tree: string, paths: string[], signal?: AbortSignal) {
      const dir = await mkdtemp(join(root, 'check-'))
      try {
        await source(repo, tree, dir)
        const { route, touch, alive } = await drafts.resolve(dir, { src: join(dir, 'src'), root, cpus, memory })
        const lease = setInterval(touch, 500)
        try {
          const report = await runVisualCheck(dir, route, paths, signal)
          if (!alive()) throw Error('Verification expired')
          return report
        } finally { clearInterval(lease) }
      } finally {
        await drafts.release(dir)
        await rm(dir, { recursive: true, force: true })
      }
    },
    // One-shot generation gate: check the exact staged site, not a mutable
    // worktree. Use the same constrained pool and never issue a launch grant.
    async validate<T>(tree: string, paths: string[], render?: (pages: string[], css: string) => T) {
      const pages: string[] = []
      let remaining = 8 * 1024 * 1024
      const dir = await mkdtemp(join(root, 'check-'))
      try {
        await source(repo, tree, dir)
        const { route, touch } = await drafts.resolve(dir, { src: join(dir, 'src'), root, cpus, memory })
        for (const path of paths) {
          touch()
          const reply = await fetch(new URL(path, route.target), {
            headers: { authorization: route.authorization, accept: 'text/html' },
            redirect: 'error', signal: AbortSignal.timeout(10000),
          })
          if (!reply.ok) {
            await reply.body?.cancel()
            if (reply.headers.get('x-preview-source') !== 'app') throw Error('Relay unavailable')
            throw new PageFailure('Page failed validation')
          }
          const html = render ? await boundedText(reply, remaining) : await reply.text()
          if (render) remaining -= Buffer.byteLength(html)
          if (!html.includes('<h1')) throw new PageFailure('Page failed validation')
          if (render) pages.push(html)
        }
        if (render) {
          const styles = await fetch(new URL('/src/styles.css?direct', route.target), {
            headers: { authorization: route.authorization }, redirect: 'error', signal: AbortSignal.timeout(10000),
          })
          if (!styles.ok) throw Error('Styles unavailable')
          return render(pages, await boundedText(styles, 512 * 1024))
        }
      } finally {
        await drafts.release(dir)
        await rm(dir, { recursive: true, force: true })
      }
    },
    resolve: (key: string, src: string, sessionDraft = false) => drafts.resolve(key, { src, root, cpus, memory, sessionDraft }),
    close: drafts.close,
  }
}

// Render the root of a validated, immutable shared tree. Separate Compose project,
// no relay or host ports, no shared Preview capacity or runtime state.
async function screenshot(repo: string, revision: string, id: string, renderer: string) {
  const tree = await git(repo, ['rev-parse', `${revision}:sites/${id}`])
  const dir = await mkdtemp(join(tmpdir(), 'doable-capture-'))
  const { compose, close } = runner(dir, 'capture-' + randomBytes(10).toString('hex'), false)
  let started = false
  try {
    const starter = await copyStarter(dir)
    await copyFile(join(starter, 'compose.yaml'), join(dir, 'compose.yaml'))
    await source(repo, tree, dir)
    started = true
    await compose('up', '--build', '-d', 'site')
    const snapshot = await compose('exec', '-T', 'site', 'node', '--input-type=module', '-e', `
      const get = async path => {
        const response = await fetch('http://127.0.0.1:5173' + path, { redirect: 'error' })
        if (!response.ok) throw Error()
        return response.text()
      }
      for (let i = 0; i < 40; i++) {
        try {
          const html = await get('/')
          const css = await get('/src/styles.css?direct')
          console.log(JSON.stringify({ html, css }))
          break
        } catch { await new Promise(done => setTimeout(done, 300)) }
      }
    `)
    await writeFile(join(dir, 'snapshot.json'), snapshot)
    const { stdout } = await execute('node', [renderer], {
      cwd: dir, timeout: 18000, killSignal: 'SIGKILL', maxBuffer: 1024 * 1024,
      env: { PATH: process.env.PATH, HOME: dir, PI_DOABLE_CHROME: process.env.PI_DOABLE_CHROME },
    })
    const [image, icon] = stdout.split('\n')
    const png = /^iVBORw0KGgo[A-Za-z0-9+/]+=*$/
    if (!png.test(image)) throw Error('Missing capture')
    return icon && png.test(icon) ? { image, icon } : { image }
  } finally {
    if (started) await close()
    else await rm(dir, { recursive: true, force: true })
  }
}

export function thumbnails() {
  const cache = new Map<string, Promise<{ image?: string; icon?: string }>>()
  let pending = 0
  let tail = Promise.resolve()
  return async (repo: string, project: string, id: string, revision: string) => {
    const renderer = process.env.PI_DOABLE_CAPTURE
    if (!renderer || !process.env.PI_DOABLE_CHROME) return {}
    const key = JSON.stringify([repo, project, id, revision, '/'])
    const existing = cache.get(key)
    if (existing) return existing
    if (pending >= 12) return {}
    pending++
    const job = tail.then(async () => {
      if (revision !== await git(repo, ['rev-parse', 'HEAD'])) throw Error('Stale capture')
      return screenshot(repo, revision, id, renderer)
    }).catch(() => {
      cache.delete(key)
      return {}
    })
    tail = job.then(() => { pending-- })
    cache.set(key, job)
    if (cache.size > 32) cache.delete(cache.keys().next().value!)
    return job
  }
}
