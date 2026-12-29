import { copyFile, cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

// Two trusted, frozen pnpm v9-format locks with disjoint dependency sets:
// workspace tooling (Turbo only) and a standalone website. Reuse the latter's
// importer for each slug. Never resolve dependencies or execute project code.
function workspaceLock(tooling: string, starter: string, sites: string[]) {
  const [root, tools, toolSnapshots] = tooling.split(/\n(?:packages|snapshots):\n/)
  const [app, packages, snapshots] = starter.split(/\n(?:packages|snapshots):\n/)
  const [settings, deps] = app.split('\n  .:\n')
  if (!deps || !root.startsWith(settings) || !toolSnapshots || !snapshots || /\n  turbo/.test(packages))
    throw Error('Unsupported workspace lock')
  const importers = sites.sort().map((site) => `\n  ${site}:\n${deps}`).join('')
  return `${root}${importers}\npackages:\n${packages}${tools}\nsnapshots:\n${snapshots}${toolSnapshots}`
}

export async function stageWorkspace(
  run: (...args: string[]) => Promise<string>,
  base: string,
  root: string,
  starter: string,
  site: string,
) {
  const template = join(starter, 'workspace')
  const configs = ['.gitignore', 'package.json', 'pnpm-workspace.yaml', 'turbo.json']
  for (const file of configs) await copyFile(join(template, file), join(root, file))
  const tooling = 'packages/tooling'
  await mkdir(join(root, tooling), { recursive: true })
  for (const file of ['package.json', 'pins.mjs'])
    await copyFile(join(template, tooling, file), join(root, tooling, file))

  // Materialize only from the Owner's template. Each application imports its
  // own snapshot so a sibling change cannot alter a preview or release.
  const src = join(root, site, 'src')
  await mkdir(src)
  const { dependencies } = JSON.parse(await readFile(join(template, tooling, 'package.json'), 'utf8'))
  for (const pkg of Object.keys(dependencies)) {
    const name = /^@landing\/([a-z][a-z0-9-]*)$/.exec(pkg)?.[1]
    if (!name) throw Error('Unsupported workspace package')
    const dir = join(root, 'packages', name)
    await mkdir(dir)
    const manifest = join(dir, 'package.json')
    await copyFile(join(template, 'packages', name, 'package.json'), manifest)
    for (const file of JSON.parse(await readFile(manifest, 'utf8')).files) {
      await copyFile(join(starter, 'src', file), join(dir, file))
      await copyFile(join(dir, file), join(src, file))
    }
  }

  // Fill in the application without overwriting its package snapshots.
  await cp(join(starter, 'src'), src, { recursive: true, force: false })

  const lock = 'pnpm-lock.yaml'
  const tools = await readFile(join(template, lock), 'utf8')
  const app = await readFile(join(starter, lock), 'utf8')
  const sites = (await run('ls-tree', '-r', '--name-only', base, 'sites/'))
    .split('\n')
    .filter((p) => /^sites\/[a-z][a-z0-9-]*\/package\.json$/.test(p))
    .map((p) => p.split('/package.json')[0])
  const managed = [...configs, 'packages']
  const existing = await run('ls-tree', base, '--', ...managed, lock)
  await run('add', '-f', '--', ...managed)
  if (existing) {
    // Never replace foreign configs, edited packages, or a custom lock.
    const changed = await run('diff-index', '--cached', '--name-only', base, '--', ...managed)
    if (changed || (await run('show', `${base}:${lock}`)) !== workspaceLock(tools, app, sites).trim())
      throw Error('Workspace differs from the trusted template')
  }
  await writeFile(join(root, lock), workspaceLock(tools, app, [...sites, site]))
  await run('add', '-f', '--', lock)
}
