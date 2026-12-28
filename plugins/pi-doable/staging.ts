import { identity, type Target, type Resolve, type Route, type Switch } from './deployment.ts'
import { Parser } from 'htmlparser2'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { randomBytes } from 'node:crypto'
import { copyFile, mkdir, writeFile, rm, readFile, rename } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const execute = promisify(execFile)
const token = () => randomBytes(10).toString('hex')
async function docker(cwd: string, ...args: string[]) {
  return (
    await execute('docker', args, {
      cwd,
      timeout: 180000,
      env: { HOME: process.env.HOME, PATH: process.env.PATH },
    })
  ).stdout.trim()
}

// Resolve dependencies exclusively from the trusted starter. The separate website
// build receives no network, mounts, host environment, Git data or lifecycle scripts.
export async function build(root: string, revision: string, phase: (name: string) => void) {
  const base = 'doable-base-' + token()
  const deps = join(root, 'deps'),
    app = join(root, 'app')
  const starter = process.env.PI_DOABLE_STARTER!
  await mkdir(deps)
  for (const file of [
    'Dockerfile',
    'package.json',
    'pnpm-lock.yaml',
    'tsconfig.json',
    'vite.config.ts',
  ])
    await copyFile(join(starter, file), join(deps, file))
  await docker(deps, 'build', '-q', '-t', base, '.')
  try {
    await copyFile(join(starter, 'serve.mjs'), join(app, 'serve.mjs'))
    await writeFile(
      join(app, 'Dockerfile'),
      `FROM ${base} AS source
RUN mkdir /tmp/build
WORKDIR /tmp/build
COPY --chown=node:node . .
RUN ln -s /app/node_modules node_modules && node_modules/.bin/vite build
FROM source AS typed
RUN node_modules/.bin/tsc --noEmit
FROM ${base}
LABEL org.opencontainers.image.revision=${revision}
COPY --from=typed /tmp/build/dist ./dist
COPY serve.mjs ./serve.mjs
CMD ["node", "serve.mjs"]
`,
    )
    const run = (...args: string[]) => docker(app, 'build', '--network=none', '-q', ...args, '.')
    await run('--target', 'source')
    phase('Build')
    const digest = await run('-t', 'doable-release:' + revision)
    if (!/^sha256:[a-f0-9]{64}$/.test(digest)) throw Error('Missing artifact')
    phase('Types')
    return digest
  } finally {
    await docker(deps, 'image', 'rm', base).catch(() => {})
  }
}

export async function retained(repo: string, artifact: string) {
  return (
    /^sha256:[a-f0-9]{64}$/.test(artifact) &&
    (await docker(repo, 'image', 'inspect', '--format', '{{.Id}}', artifact).catch(() => '')) ===
      artifact
  )
}

type Deployment = {
  request?: string
  project: string
  revision: string
  artifact: string
  address: string
  key: string
}
function compose(repo: string, project: string, ...args: string[]) {
  return docker(
    join(repo + '.staging', project),
    'compose',
    '-p',
    project,
    '--profile',
    'gateway',
    ...args,
  )
}
async function stop(repo: string, project: string) {
  await compose(repo, project, 'down', '-t', '1')
  await rm(join(repo + '.staging', project), { recursive: true, force: true })
}
async function probe(live: Deployment, path: string) {
  const response = await fetch('http://' + live.address + path, {
    headers: { authorization: `Bearer ${live.key}`, accept: 'text/html' },
    redirect: 'error',
    signal: AbortSignal.timeout(4000),
  })
  if (!response.ok) {
    await response.body?.cancel()
    throw Error('Unhealthy')
  }
  if (!response.body) throw Error('Empty response')
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    total += value.length
    if (total > 2_000_000) {
      await reader.cancel()
      throw Error('Oversized response')
    }
    chunks.push(value)
  }
  if (!total) throw Error('Empty response')
  return Buffer.concat(chunks).toString('utf8')
}
class Unhealthy extends Error {}

async function launch(repo: string, artifact: string, revision: string) {
  const project = 'stage-' + token(),
    dir = join(repo + '.staging', project)
  const key = randomBytes(32).toString('hex')
  const starter = process.env.PI_DOABLE_STARTER!
  await mkdir(dir, { mode: 0o700, recursive: true })
  try {
    const template = await readFile(join(starter, 'compose.yaml'), 'utf8')
    if (!template.includes('127.0.0.1:5174:5174') || !template.includes('  relay:'))
      throw Error('Bad template')
    const yaml =
      template.split('  site:')[0] +
      `  site:
    <<: *restricted
    image: "${artifact}"
    pull_policy: never
    networks: [preview]
    logging: { driver: none }
  relay:` +
      template
        .split('  relay:')[1]
        .replace('127.0.0.1:5174:5174', '127.0.0.1::5174')
        .replace('environment: [PI_DOABLE_RELAY_KEY]', `environment: [PI_DOABLE_RELAY_KEY=${key}]`)
    await copyFile(join(starter, 'relay.mjs'), join(dir, 'relay.mjs'))
    await writeFile(join(dir, 'compose.yaml'), yaml, { mode: 0o600 })
    await compose(repo, project, 'up', '-d', '--no-build', 'relay')
    const address = await compose(repo, project, 'port', 'relay', '5174')
    if (!/^127\.0\.0\.1:\d+$/.test(address)) throw Error('Unsafe binding')
    const live = { project, revision, artifact, address, key }
    for (let i = 0; i < 24; i++) {
      const html = await probe(live, '/').catch(() => null)
      if (html?.includes('<html')) return { live, html }
      await delay(300)
    }
    throw new Unhealthy('Unhealthy')
  } catch (error) {
    await stop(repo, project).catch(() => {})
    throw error
  }
}
function destinations(html: string) {
  const anchors = new Set<string>()
  const hrefs = new Set<string>()
  new Parser({
    onopentag(tag, attrs) {
      if (attrs.id) anchors.add(attrs.id)
      if (tag !== 'a') return
      if (attrs.name) anchors.add(attrs.name)
      if (attrs.href) hrefs.add(attrs.href)
    },
  }).end(html)
  return { anchors, hrefs }
}
export function stagingHost(draftOrigin: string, id: string, target: Target = 'staging') {
  const host = new URL(draftOrigin)
  host.hostname = (target === 'production' ? 'p-' : 's-') + id + '.' + host.hostname
  return host
}
export async function links(
  repo: string,
  artifact: string,
  revision: string,
  id: string,
  target: Target = 'staging',
) {
  const { origin } = stagingHost(process.env.PI_DOABLE_DRAFT_ORIGIN!, id, target)
  const { live, html } = await launch(repo, artifact, revision)
  try {
    const pages = new Map([['/', destinations(html)]])
    for (const [path, { hrefs }] of pages) {
      for (const href of hrefs) {
        const link = new URL(href, origin + path)
        if (link.origin !== origin) continue
        const key = link.pathname + link.search
        let page = pages.get(key)
        if (!page) {
          if (pages.size >= 32) throw Error('Too many links')
          page = destinations(await probe(live, key))
          pages.set(key, page)
        }
        const fragment = decodeURIComponent(link.hash.slice(1))
        if (fragment && fragment.toLowerCase() !== 'top' && !page.anchors.has(fragment))
          throw Error('Missing fragment')
      }
    }
  } finally {
    await stop(repo, live.project)
  }
}
function descriptor(repo: string, id: string, target: Target) {
  return join(repo + '.staging', id + (target === 'production' ? '.production.json' : '.json'))
}
export async function current(
  repo: string,
  id: string,
  target: Target = 'staging',
): Promise<Deployment | undefined> {
  if (!/^[a-z][a-z0-9-]{0,47}$/.test(id)) throw Error('Invalid website')
  try {
    return JSON.parse(await readFile(descriptor(repo, id, target), 'utf8'))
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
  }
}
type DeploymentRequest = {
  repo: string
  id: string
  target: Target
  artifact: string
  revision: string
  request: string
}

export async function deploy(
  { repo, id, target, artifact, revision, request }: DeploymentRequest,
  authorize: () => Promise<string>,
) {
  let failure: 'route' | 'access' | 'startup' = 'route'
  let live: Deployment | undefined
  try {
    const old = await current(repo, id, target)
    failure = 'startup'
    live = (await launch(repo, artifact, revision)).live
    failure = 'route'
    const tmp = join(repo + '.staging', live.project + '.tmp')
    await writeFile(tmp, JSON.stringify({ ...live, request }), { mode: 0o600 })
    failure = 'access'
    if ((await authorize()) !== repo) throw Error('Access changed')
    failure = 'route'
    await rename(tmp, descriptor(repo, id, target))
    if (old) await stop(repo, old.project).catch(() => {})
    return 'live' as const
  } catch (error) {
    if (live) {
      await rm(join(repo + '.staging', live.project + '.tmp'), { force: true }).catch(() => {})
      await stop(repo, live.project).catch(() => {})
    }
    return error instanceof Unhealthy ? ('health' as const) : failure
  }
}

// A Pi restart preserves Compose projects, but a missing or replaced runner
// must not present a stale receipt as proof of a working deployment.
export async function healthy(repo: string, live: Deployment) {
  const id = await compose(repo, live.project, 'ps', '-q', 'site')
  if (!id || (await docker(repo, 'inspect', '--format', '{{.Image}}', id)) !== live.artifact)
    return false
  const address = await compose(repo, live.project, 'port', 'relay', '5174')
  return address === live.address && (await probe(live, '/')).includes('<html')
}

export const localProvider: Resolve = destination => {
  const { repo, id, target } = destination
  const read = () => current(repo, id, target)
  const describe = (live: Deployment) => ({
    instance: live.project, artifact: live.artifact, revision: live.revision, request: live.request,
  })
  const lookup = async (route: Route) => {
    const live = await read()
    if (!live || identity(describe(live)) !== identity(route)) throw Error('Route changed')
    return live
  }
  const promote: Switch = (pin, authorize) => deploy({ repo, id, target, ...pin }, async () => {
    await authorize()
    return repo
  })
  return {
    guarantees: { restore: true, reconcile: true, pinned: true, atomicHealth: true },
    async observe() {
      const live = await read()
      return live && describe(live)
    },
    healthy: async route => healthy(repo, await lookup(route)),
    available: artifact => retained(repo, artifact),
    promote,
    restore: promote,
    async ingress(route, origin) {
      const { address, key } = await lookup(route)
      return { host: stagingHost(origin, id, target), address, key }
    },
  }
}
