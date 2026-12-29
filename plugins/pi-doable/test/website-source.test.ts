import assert from 'node:assert/strict'
import { it } from 'node:test'
import { mkdtemp, cp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Catalog } from '../contract.ts'
import { sceneFixture } from './edit-scene-fixture.ts'
import { snapshot } from '../edit.ts'
import { writeWebsite } from '../website-source.ts'

const input = {
  heading: 'Ridge', description: 'Climbing studio', cta: 'Visit', assumptions: 'Test', brand: 'Ridge', pages: [],
  source: {
    app: `import hero from './hero.en.json'
import copy from './content.en.json'
export default function App({path}: {path: string}) {
  return <main><h1>{hero.heading}</h1><aside className="opening"><em>{copy.hours}</em></aside></main>
}`,
    css: '.opening { color: navy; } @media (max-width: 600px) { main { display: grid; } }',
    copy: '{"hours":"Open daily"}', design: 'Navy on white',
  },
}
const page = '<body><main><h1>Ridge</h1><aside class="opening"><em>Open daily</em></aside></main></body>'

it('writes agent source, notes and only the requested routes, without a template fallback', async t => {
  const root = await mkdtemp(join(tmpdir(), 'website-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const src = join(root, 'src')
  await cp('../../starter/src', src, { recursive: true })
  const read = (path: string) => readFile(join(src, path), 'utf8')
  for (const slug of ['index','route','../outside'])
    await assert.rejects(writeWebsite(src, { ...input, pages: [{ slug, title: 'Error', sections: [] }] }), /slugs/)
  await assert.rejects(writeWebsite(src, { ...input, source: undefined }), /complete website source/)
  await writeWebsite(src, { ...input, pages: [{ slug: 'hours', title: 'Hours', sections: [] }] })
  assert.equal(await read('App.tsx'), input.source.app)
  assert.equal(await read('../DESIGN.md'), input.source.design)
  assert.match(await read('routes/hours.tsx'), /App path="\/hours"/)
  assert.match(await read('routes/sitemap[.]xml.ts'), /\/hours/)
  await assert.rejects(read('routes/details.tsx'), { code: 'ENOENT' })
})

it('discovers nested DOM, makes ambiguous runs prompt-only and excludes active content', () => {
  const html = page.replace('</main>', '<p>Open daily</p><a href="https://example.invalid" onclick="call()">Link</a><script>call()</script></main>')
  const result = snapshot({ ...input, source: { ...input.source, css: input.source.css + 'a{background:url(https://example.invalid)}' } }, 'a'.repeat(40), [html], '', '', false)
  const nodes = result.scene!.pages[0].nodes
  assert.ok(nodes.some(n => n.tag === 'aside' && n.block?.key === 'dom.1.2'))
  assert.ok(nodes.some(n => n.tag === 'text' && n.field?.key === 'heading'))
  assert.ok(!nodes.some(n => n.tag === 'text' && n.field?.key === 'copy.hours'))
  assert.doesNotMatch(result.html, /example\.invalid|call\(\)/)
  assert.match(result.scene!.css, /color:navy/)
  assert.match(result.scene!.css, /@container/)
})

it('edits a DOM-discovered copy key in a single-page Session draft and resumes the source', async t => {
  const pages = [page]
  const { project, workspace, catalog, person, worker, call, edit, info } = await sceneFixture(t, { input, pages })
  const original = await info()
  const listed = () => call(person, async ctx => (await ctx.get(Catalog.contract, { workspace: project, thing: catalog })).websiteSessions!(ctx))
  assert.deepEqual(await listed(), [{ session: workspace, id: original.id, draftName: 'Ridge' }])
  const { pane, widget, version } = await edit()
  assert.ok(pane && widget && version && original.checkpoint && original.id)
  const identity = { pane, widget, version, checkpoint: original.checkpoint }
  const target = () => call(person, async ctx => (await ctx.get(Catalog.contract, { workspace, thing: catalog }))
    .openEditTarget!({ identity, route: '/', key: 'copy.hours', purpose: 'text' }, ctx))
  const mismatch = await target()
  await assert.rejects(call(person, async ctx => (await ctx.get(Catalog.contract, { workspace, thing: catalog }))
    .commitEditText!({ receipt: mismatch.receipt, proposal: 'Not rendered' }, ctx)), /one rendered change/)
  assert.equal((await info()).checkpoint, original.checkpoint)
  const { receipt, original: value } = await target()
  assert.equal(value, 'Open daily')
  pages[0] = page.replace('Open daily', 'By appointment')
  const saved = await call(person, async ctx => (await ctx.get(Catalog.contract, { workspace, thing: catalog }))
    .commitEditText!({ receipt, proposal: 'By appointment' }, ctx))
  const resumed = await call(worker, async ctx => (await ctx.get(Catalog.contract, { workspace, thing: catalog }))
    .resumeSession!({ id: original.id!, base: saved.checkpoint }, ctx))
  assert.equal(JSON.parse(resumed.input.source!.copy).hours, 'By appointment')
  assert.equal(resumed.input.source!.app, input.source.app)
  assert.equal((await listed()).length, 1)
  await assert.rejects(target())
})
