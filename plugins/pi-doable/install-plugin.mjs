// Owner-run provisioning, not a lifecycle hook: Pi server config is outside
// the plugin folder, and the target Pi must be selected explicitly.
import { execFileSync } from 'node:child_process'
import { readFile, rename, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'

const root = import.meta.dirname
const bin = name => join(root, 'node_modules/.bin', name)
export async function install(file, run = (cmd, args) => execFileSync(cmd, args, { stdio: 'inherit' })) {
  if (!file || !isAbsolute(file) || basename(file) !== 'mcp.json')
    throw Error('Pass the absolute path to the selected Pi server’s mcp.json.')
  const read = () => readFile(file, 'utf8').catch(error => {
    if (error.code !== 'ENOENT') throw error
    return '{}'
  })
  const original = await read()
  const config = JSON.parse(original)
  const object = value => value && typeof value === 'object' && !Array.isArray(value)
  if (!object(config) || ('mcpServers' in config && !object(config.mcpServers))) throw Error('Invalid MCP configuration')
  const servers = config.mcpServers ??= {}
  const entry = { command: process.execPath, args: [join(root, 'node_modules/@playwright/mcp/cli.js'),
    '--headless', '--isolated', '--browser', 'chromium'], cwd: root }
  const existing = Object.hasOwn(servers, 'playwright')
  if (existing && !isDeepStrictEqual(servers.playwright, entry))
    throw Error('Playwright MCP is already configured differently. Keep it and install the plugin directly, or reconcile the entry first.')
  run(bin('playwright-cli'), ['--version'])
  run(bin('playwright-mcp'), ['install-browser', 'chromium'])
  run('pi-roam', ['plugin', 'install', root])
  if (existing) return
  servers.playwright = entry
  const temp = join(dirname(file), `.mcp-${randomUUID()}.tmp`)
  try {
    await writeFile(temp, JSON.stringify(config, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
    if (await read() !== original) throw Error('MCP configuration changed during installation. Retry.')
    await rename(temp, file)
  } finally { await rm(temp, { force: true }) }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await install(process.argv[2])
