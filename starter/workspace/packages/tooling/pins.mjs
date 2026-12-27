// Owner diagnostic for a reviewed checkout. Resolve the exact linked packages,
// not a registry version. Report local edits without rewriting site snapshots.
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const require = createRequire(import.meta.url)
const id = process.argv[2]
if (!/^[a-z][a-z0-9-]*$/.test(id ?? '')) throw Error('Usage: pnpm pins <site-id>')
for (const name of Object.keys(require('./package.json').dependencies)) {
  const manifest = require.resolve(`${name}/package.json`)
  const { version, files } = require(manifest)
  for (const file of files) {
    const source = await readFile(join(dirname(manifest), file))
    const snapshot = await readFile(join('../../sites', id, 'src', file))
    if (!source.equals(snapshot)) throw Error(`${id}: ${file} differs from ${name}@${version}`)
    console.log(`${id}: ${file} matches ${name}@${version}`)
  }
}
