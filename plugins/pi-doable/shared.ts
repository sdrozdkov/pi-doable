import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { setTimeout as delay } from 'node:timers/promises'
import { git, listSites } from './catalog.ts'

const execute = promisify(execFile)
// Only regular Git blobs under the selected src/. No checkout, symlinks,
// editable Compose/config files, hooks, secrets or canonical metadata.
async function source(repo: string, tree: string, dir: string) {
  const entries = await git(repo, ['ls-tree', '-r', '-z', tree, '--', 'src/'])
  for (const entry of entries.split('\0').filter(Boolean)) {
    const match = /^100(?:644|755) blob ([a-f0-9]+)\t(src\/[a-zA-Z0-9_.$@\[\]/-]+)$/.exec(entry)
    if (!match || match[2].split('/').some((p) => p.startsWith('.')))
      throw Error('Unsupported site file')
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

async function start(repo: string, tree: string) {
  const dir = await mkdtemp(join(tmpdir(), 'doable-site-'))
  const key = randomBytes(32).toString('hex')
  const project = 'shared-' + randomBytes(10).toString('hex')
  const compose = async (...args: string[]) =>
    (
      await execute('docker', ['compose', '-p', project, '--profile', 'gateway', ...args], {
        cwd: dir,
        timeout: 90000,
        env: { PATH: process.env.PATH, HOME: process.env.HOME, PI_DOABLE_RELAY_KEY: key },
      })
    ).stdout.trim()
  async function close() {
    try {
      await compose('down', '-t', '1', '--rmi', 'local')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }
  try {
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
    const template = await readFile(join(starter, 'compose.yaml'), 'utf8')
    if (!template.includes('127.0.0.1:5174:5174')) throw Error('Invalid relay template')
    await writeFile(
      join(dir, 'compose.yaml'),
      template.replace('127.0.0.1:5174:5174', '127.0.0.1::5174'),
    )
    await source(repo, tree, dir)
    await compose('up', '--build', '-d', 'relay')
    const address = await compose('port', 'relay', '5174')
    if (!/^127\.0\.0\.1:\d+$/.test(address)) throw Error('Invalid relay binding')
    const target = new URL('http://' + address),
      authorization = `Bearer ${key}`
    for (let i = 0; i < 40; i++) {
      const response = await fetch(target, {
        headers: { authorization },
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
      }).catch(() => null)
      await response?.body?.cancel()
      if (response?.ok) return { route: { target, authorization }, close }
      await delay(350)
    }
    throw Error('Preview not ready')
  } catch (error) {
    await close()
    throw error
  }
}

export function sharedPreviews() {
  const active = new Map<string, Promise<Awaited<ReturnType<typeof start>>>>()
  const timers = new Map<string, NodeJS.Timeout>()
  let closed = false
  async function stop(key: string) {
    const pending = active.get(key)
    active.delete(key)
    clearTimeout(timers.get(key))
    timers.delete(key)
    await (await pending)?.close()
  }
  return {
    async resolve(repo: string, id: string) {
      const rev = await git(repo, ['rev-parse', 'HEAD'])
      if (!(await listSites(repo, rev)).some((s) => s.id === id)) throw Error('Unknown site')
      const tree = await git(repo, ['rev-parse', `${rev}:sites/${id}`])
      if (closed) throw Error('Closed')
      let pending = active.get(tree)
      if (!pending) {
        if (active.size >= 4) throw Error('Preview capacity reached')
        pending = start(repo, tree)
        active.set(tree, pending)
      }
      try {
        const { route } = await pending
        if (closed) throw Error('Closed')
        clearTimeout(timers.get(tree))
        timers.set(
          tree,
          setTimeout(() => void stop(tree).catch(() => {}), 16 * 60 * 1000),
        )
        return route
      } catch (error) {
        active.delete(tree)
        throw error
      }
    },
    async close() {
      closed = true
      await Promise.allSettled([...active.keys()].map(stop))
    },
  }
}
