// Run with `node validation/model-viewer.mjs` after installing starter + plugin deps and Playwright Chromium.
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { execFile } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { promisify } from 'node:util'
import { build } from '../starter/node_modules/vite/dist/node/index.js'

// Minimal GLB 2.0 with a single red triangle. No external textures or buffers.
function triangle() {
  const vertices = Buffer.from(new Float32Array([-1, -1, 0, 1, -1, 0, 0, 1, 0]).buffer)
  const json = JSON.stringify({
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
    extensionsUsed: ['KHR_materials_unlit'],
    materials: [{
      extensions: { KHR_materials_unlit: {} },
      pbrMetallicRoughness: { baseColorFactor: [1, 0, 0, 1] },
    }],
    buffers: [{ byteLength: vertices.length }],
    bufferViews: [{ buffer: 0, byteLength: vertices.length }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [-1, -1, 0], max: [1, 1, 0] }],
  })
  const metadata = Buffer.from(json.padEnd(Math.ceil(json.length / 4) * 4))
  const header = Buffer.alloc(20)
  header.write('glTF')
  header.writeUInt32LE(2, 4)
  header.writeUInt32LE(28 + metadata.length + vertices.length, 8)
  header.writeUInt32LE(metadata.length, 12)
  header.write('JSON', 16)
  const binary = Buffer.alloc(8)
  binary.writeUInt32LE(vertices.length)
  binary.write('BIN\0', 4)
  return Buffer.concat([header, metadata, binary, vertices])
}

// No application entry or Vite config. Bundle only the trusted fixture in memory.
const { output } = await build({
  root: fileURLToPath(new URL('../starter/', import.meta.url)),
  configFile: false,
  envDir: false,
  publicDir: false,
  resolve: { dedupe: ['react', 'react-dom', 'three'] },
  build: {
    write: false,
    rolldownOptions: { input: fileURLToPath(new URL('./fixtures/model-viewer.jsx', import.meta.url)) },
  },
})
const entry = output.find(file => file.isEntry)
const verify = fileURLToPath(new URL('../plugins/pi-doable/verify.mjs', import.meta.url))
const authorization = 'Bearer fixture'
const relay = createServer((req, res) => {
  if (req.headers.authorization !== authorization) return res.writeHead(403).end()
  const chunk = output.find(file => `/${file.fileName}` === req.url)
  if (chunk) return res.writeHead(200, { 'content-type': 'text/javascript' }).end(chunk.code)
  if (req.url === '/src/models/triangle.glb' || req.url === '/src/models/broken.glb') {
    return res.writeHead(200, { 'content-type': 'model/gltf-binary' }).end(req.url.includes('broken') ? 'invalid' : triangle())
  }
  if (!['/triangle', '/procedural', '/box', '/broken', '/blank'].includes(req.url)) return res.writeHead(404).end()
  res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html>
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <body>Model fixture<main style="width:300px;height:300px"></main>
    <script type="module" src="/${entry.fileName}"></script>`)
})
relay.listen(0, '127.0.0.1')
await once(relay, 'listening')
async function check(paths, expected) {
  const target = `http://127.0.0.1:${relay.address().port}/`
  const result = promisify(execFile)(process.execPath, [verify], { timeout: 90000, maxBuffer: 1400000 })
  result.child.stdin.end(JSON.stringify({ paths, target, authorization }))
  const { passed, issues, captures } = JSON.parse((await result).stdout)
  assert.equal(passed, !expected, issues.join('; '))
  assert.deepEqual(captures.map(c => [c.route, c.width]), paths.flatMap(path => [[path, 1440], [path, 390]]))
  for (const { route, width, checks, images } of captures) {
    assert.ok(images.length)
    assert.equal(checks.includes('WebGL model rendered'), !expected, `${route} ${width}: ${checks}`)
    if (expected) assert.ok(issues.includes(`${route} (${width}px): ${expected[route]}`), issues.join('; '))
  }
  console.log(`Chromium WebGL desktop + phone: ${paths.join(', ')} ${expected ? 'rejected' : 'rendered'}`)
}
try {
  await check(['/triangle', '/procedural', '/box'])
  await check(['/broken', '/blank'], { '/broken': 'WebGL model failed to load', '/blank': 'Blank WebGL canvas' })
} finally {
  relay.close()
}
