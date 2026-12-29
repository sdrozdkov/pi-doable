import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { it } from 'node:test'
import { install } from '../install-plugin.mjs'

it('adds isolated Playwright to the selected Pi server without changing other entries', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'pi-install-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  const file = join(folder, 'mcp.json')
  const other = { command: 'example' }
  await writeFile(file, JSON.stringify({ mcpServers: { other } }))
  const calls = []
  const run = (cmd, args) => calls.push([cmd, ...args])
  await install(file, run)
  const result = await readFile(file, 'utf8')
  const { mcpServers } = JSON.parse(result)
  assert.deepEqual(mcpServers.other, other)
  assert.ok(mcpServers.playwright.args.includes('--isolated'))
  assert.match(calls[0][0], /playwright-cli$/)
  assert.deepEqual(calls[1].slice(1), ['install-browser','chromium'])
  assert.deepEqual(calls[2].slice(0, 3), ['pi-roam','plugin','install'])
  await install(file, run)
  assert.equal(await readFile(file, 'utf8'), result)
  await writeFile(file, JSON.stringify({ mcpServers: { playwright: other } }))
  await assert.rejects(install(file, run), /already configured/)
  assert.equal(calls.length, 6)
})
