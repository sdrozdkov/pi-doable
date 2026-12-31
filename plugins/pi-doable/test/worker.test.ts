import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { readFileSync, copyFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { BACKGROUND_CONTEXT as context } from '@earendil-works/pi-roam/v1'
import { type TestHarness, type TestServer, owner, thingsStore, TEST_MODEL_PROVIDER, testHarness, testServer } from '@earendil-works/pi-roam/v1/testing'
import { fauxAssistantMessage, fauxText, fauxToolCall } from '@earendil-works/pi-roam/v1/worker'
import { afterSave, showEvidence } from '../worker.ts'
import { Catalog } from '../contract.ts'

async function withWorker(run: (server: TestServer, agent: TestHarness) => Promise<void>, root = fileURLToPath(new URL('../', import.meta.url))) {
  const server = await testServer({ plugins: [root, TEST_MODEL_PROVIDER] }, context)
  try {
    const agent = await testHarness(server, {
      settings: 'agent thing', plugins: [root, 'node_modules/@earendil-works/pi-roam/plugins/subagents'],
    }, context)
    try {
      await run(server, agent)
    } finally {
      await agent.close(context)
    }
  } finally {
    await server.close(context)
  }
}

async function query(agent: TestHarness, prompt: string, code: string) {
  agent.respond([
    fauxAssistantMessage([fauxToolCall('codemode', { code })], { stopReason: 'toolUse' }),
    fauxAssistantMessage([fauxText('Done.')]),
  ])
  assert.equal((await agent.ask(prompt, context)).status, 'done')
  const result = agent.results().at(-1)
  assert.ok(result, 'Expected a codemode result')
  assert.equal(result.isError, false, result.text)
  return result.text
}

it('agents discover session generation and suggestions but no sharing or Preview tools', async () => {
  await withWorker(async (_, agent) => {
    const discover = (code: string) => query(agent, 'List the catalog tools.', code)
    // Large namespaces list bare names instead of full signatures.
    const listing = await discover('return await api("doable__sites__catalog")')
    assert.match(listing, /(?:^|__|[\s,])generate(?=[\s,(]|$)/)
    assert.doesNotMatch(listing, /(?:^|__|[\s,])(suggest|share_first|preview_draft|publish)(?=[\s,(]|$)/)
    const details = await discover('return await api("current", "generate", "creation_guidance", "suggest_hook", "suggest_edit")')
    const generation = await discover('return await api("generate", "revise")')
    assert.match(generation, /source: /)
    assert.doesNotMatch(generation, /illustration:|sections:|composition:/)
    const choice = await discover('return await api("designs")')
    assert.match(choice, /ambiguous/i)
    assert.match(choice, /explicit pin/i)
    const policy = await discover('return await describeNamespace("doable__sites__catalog")')
    assert.match(policy, /Leave routine visibility and retention notices to the UI/)
    assert.match(policy, /call frontend_design/)
    assert.match(policy, /image\(block\)/)
    assert.match(policy, /passed covers automated browser checks ONLY/)
    assert.match(policy, /initial result had edit\.created.*exactly once.*final repair/)
    assert.match(await discover('return await api("verify")'), /tools\.doable__sites__catalog__verify\(/)
    const skill = await discover('return (await tools.doable__sites__catalog__frontend_design({})).skill')
    assert.ok(skill.includes(readFileSync('skills/frontend-design/SKILL.md', 'utf8').trim()))
    const workflow = await discover('return (await tools.doable__sites__catalog__model_workflow({})).skill')
    assert.ok(workflow.includes(readFileSync('skills/model-workflow/SKILL.md', 'utf8').trim()))
    assert.match(policy, /truncated/i)
    assert.match(policy, /Design System.*original files/i)
    assert.match(policy, /one-off.*unpinned/i)
    assert.match(details, /one website ID/)
    assert.match(details, /tools\.doable__sites__catalog__current\(/)
    assert.match(details, /tools\.doable__sites__catalog__generate\(/)
    assert.match(details, /tools\.doable__sites__catalog__creation_guidance\(/)
    assert.match(details, /tools\.doable__sites__catalog__suggest_hook\(/)
    assert.match(details, /tools\.doable__sites__catalog__suggest_edit\(/)
  })
})

it('finds every version by Brand including @, preferring exact pins over Brand names', async () => {
  await withWorker(async (server, agent) => {
    const workspace = agent.workspace
    const store = await thingsStore(server.host, context)
    const principal = await owner(server, context)
    const by = { kind: 'person' as const, person: principal.person }
    const repo = join(server.home, 'designs')
    execFileSync('git', ['init', '-q', repo])
    Object.assign(process.env, { PI_DOABLE_PROJECT: workspace, PI_DOABLE_REPO: repo })
    const thing = await store.make({ workspace, kind: Catalog.name, name: 'Websites', input: {}, by }, context)
    const sample = JSON.parse(readFileSync('../../validation/fixtures/cove.json', 'utf8'))
    await server.host.root(async c => {
      const ref = await c.get(Catalog.contract, { workspace, thing })
      for (const [pin, brand] of [
        ['studio@1.0.0', 'Studio@Home'],
        ['studio@2.0.0', 'Studio@Home'],
        ['other@1.0.0', 'studio@1.0.0'],
      ]) {
        const source = JSON.stringify({ ...sample, pin, brand })
        await ref.publishDesign!({ reviewedRights: true, source }, c)
      }
    }, context, { principal })
    const code = `const catalog = ${JSON.stringify(thing)}
      const lookup = async query => (await tools.doable__sites__catalog__designs({catalog, query})).map(d => d.pin).sort()
      return JSON.stringify([await lookup('Studio@Home'), await lookup('studio@1.0.0')])`
    const text = await query(agent, 'Find published versions.', code)
    assert.ok(text.includes('[["studio@1.0.0","studio@2.0.0"],["studio@1.0.0"]]'), text)
  })
})

const saved = { checkpoint: 'v2', request: 'change', actor: 'person' as const, base: 'v1', summary: 'Changed', time: 'now' }
it('keeps the checkpoint and a failed verification when checks are unavailable, never verifies a superseded receipt', async () => {
  let attempts = 0
  const ref = {
    editSession: async () => ({ created: true }),
    verifySession: async () => { attempts++; throw Error('Private transport error') },
  }
  const historical = await afterSave(ref, { ...saved, superseded: true }, context)
  assert.deepEqual(historical.structuredOutput, { ...saved, superseded: true })
  assert.equal(attempts, 0)
  const blocked = await afterSave(ref, saved, context)
  assert.equal(attempts, 1)
  assert.doesNotMatch(JSON.stringify(blocked), /Private transport/)
  assert.deepEqual(blocked.structuredOutput, { ...saved, edit: { retryEdit: true, problem:'Edit unavailable. Retry Edit or open Preview session draft.' }, verification: {
    checkpoint: 'v2', passed: false, issues: ['Browser verification unavailable. Check current and retry verify on the same checkpoint.'], captures: [], visualReview: 'required',
  } })
})

it('returns native image blocks without embedding pixels in the textual receipt, independently of Edit', async () => {
  const jpeg = '/9j/4AAQSkZJRgABAQAAAQABAAD/2Q=='
  const captures = [1440, 390].map(width => ({ route: '/', width, images: [jpeg], checks: ['Clicked menu'] }))
  const result = await afterSave({
    editSession: async () => { throw Error('Edit unavailable') },
    verifySession: async ({ checkpoint }) => ({ checkpoint, passed: true, issues: [], captures }),
  }, saved, context)
  assert.equal(result.output.filter(b => b.type === 'image').length, 2)
  assert.doesNotMatch(JSON.stringify(result.output.filter(b => b.type === 'text')), /\/9j\//)
})

it('returns receipts, permits read-only subagent verification and rejects stale or failed 3D reviews', async t => {
  // Exercise production worker tools through Pi; fake only the RPC service so
  // this harness needs neither an external project nor a running browser.
  const root = mkdtempSync(join(tmpdir(), 'website-worker-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  for (const file of ['plugin.json', 'worker.ts', 'plugin.ts', 'contract.ts', 'design-upload.ts', 'edit-scene-contract.ts']) {
    copyFileSync(file, join(root, file))
  }
  writeFileSync(join(root, 'server.ts'), `
    import { defineFacet, memberNames, constant } from '@earendil-works/pi-roam/v1'
    import { thingServer } from '@earendil-works/pi-roam/v1/server'
    import { Catalog } from './contract.ts'
    export default defineFacet(host => {
      let version = 0
      const save = () => ({ ...${JSON.stringify(saved)}, checkpoint: String(++version) })
      thingServer(host, Catalog, { implement: ({workspace}) => ({
        ...Object.fromEntries(memberNames(Catalog.contract).methods.map(name => [name, () => { throw Error(name) }])),
        privateReady: () => constant(false), bound: () => constant(true), draftVersion: () => constant(''),
        generateSession: () => { save(); return {} },
        sessionInfo: () => ({ project:workspace, creating:false, checkpoint:String(version) }),
        reviseSession: save, restoreSession: save,
        editSession: () => ({}),
        verifySession: ({checkpoint}) => ({
          checkpoint, passed:checkpoint === String(version), issues:[],
          // Synthetic payload near the verifier's 1.5 MB cap, not a pixel decoder test.
          captures:[1440,390].map(width => ({ route:'/', width, images:['/9j/' + 'AAAA'.repeat(175000)], checks:['Clicked menu'] })),
        }),
      }) })
    })`)
  await withWorker(async (server, agent) => {
    const by = { kind: 'person' as const, person: (await owner(server, context)).person }
    const catalog = await (await thingsStore(server.host, context)).make({ workspace: agent.workspace, kind: Catalog.name, name: 'Websites', input: {}, by }, context)
    const input = { heading:'Title', description:'Test', cta:'Visit', assumptions:'Demo', pages:[], source:{ app:'demo', css:'main{}', copy:'{}', design:'Demo' } }
    const queries = [
      ['generate', {catalog, input}],
      ['revise', {catalog, input, id:'demo', request:'change', base:'1', summary:'Changed'}],
      ['restore', {catalog, id:'demo', request:'restore', base:'2', restore:'1'}],
      ['verify', {catalog, checkpoint:'3'}],
    ] as const
    for (const [index, [tool, args]] of queries.entries()) {
      const text = await query(agent, tool, `const result = await tools.doable__sites__catalog__${tool}(${JSON.stringify(args)});\n${showEvidence}`)
      assert.doesNotMatch(text, /\/9j\//)
      assert.ok(text.includes(`"checkpoint":"${Math.min(index + 1, 3)}","passed":true,"issues":[],"visualReview":"required"`), text)
      assert.match(text, /1440.*image\/jpeg.*390.*image\/jpeg/s)
    }
    // The reviewer runs the real read-only tool on the same session. Check
    // both its evidence and which tools are reachable from nested Code Mode.
    for (const [checkpoint, observed, pass, accepted] of [
      ['3', '3', true, true], ['3', '3', false, false],
      ['3', '2', true, false], ['2', '2', true, false],
    ] as const) {
      const args = JSON.stringify({ catalog, checkpoint, brief: 'Telescope at /' })
      const code = modelScripts[1]!.replace('\n', `\nconst {catalog, checkpoint, brief} = ${args}\n`)
      const inspect = `const {catalog, checkpoint} = ${args}
        const result = await tools.doable__sites__catalog__verify({catalog, checkpoint})
        ${showEvidence}
        return ['edit','generate','revise','restore','select','suggest_edit','suggest_hook']
          .filter(name => ('doable__sites__catalog__' + name) in tools).length + ' writes'`
      let evidence = ''
      agent.respond([
        fauxAssistantMessage([fauxToolCall('codemode', { code })], { stopReason: 'toolUse' }),
        fauxAssistantMessage([fauxToolCall('codemode', { code: inspect })], { stopReason: 'toolUse' }),
        ({ messages }) => {
          evidence = JSON.stringify(messages.at(-1))
          return fauxAssistantMessage([fauxToolCall('reply', {
            checkpoint: observed, pass, findings: 'Reviewed / at 1440 and 390',
          })], { stopReason: 'toolUse' })
        },
        fauxAssistantMessage([fauxText('Done.')]),
      ])
      assert.equal((await agent.ask('Review the saved scene.', context)).status, 'done')
      assert.ok(evidence.includes('0 writes') && evidence.includes('image/jpeg'), evidence.slice(0, 350))
      assert.match(agent.results().at(-1)!.text, new RegExp(`"accepted":${accepted}`))
    }
  }, root)
})

// Execute the trusted, bundled examples as Code Mode scripts. Use Pi's real
// subagent tools with deterministic model replies, never an external model.
const modelScripts = Array.from(readFileSync('skills/model-workflow/SKILL.md', 'utf8')
  .matchAll(/```js\n([\s\S]*?)```/g), match => match[1]!)
it('fans out two tool-free 3D proposals in the Website session', async () => {
  await withWorker(async (_, agent) => {
    const code = modelScripts[0]!.replace('\n', "\nconst brief = 'Brass telescope'\n")
    agent.respond([
      fauxAssistantMessage([fauxToolCall('codemode', { code })], { stopReason: 'toolUse' }),
      fauxAssistantMessage([fauxText('First contribution')]),
      fauxAssistantMessage([fauxText('Second contribution')]),
      fauxAssistantMessage([fauxText('Done.')]),
    ])
    assert.equal((await agent.ask('Propose a 3D scene.', context)).status, 'done')
    const result = agent.results().at(-1)!
    assert.match(result.text, /First contribution/)
    assert.match(result.text, /Second contribution/)
  })
})

it('defers the Edit surface for both verified and broken model checkpoints', async () => {
  let opens = 0
  for (const passed of [true,false]) {
    const result = await afterSave({
      editSession:async()=>{ opens++; return {} },
      verifySession:async({checkpoint})=>({checkpoint,passed,modelReview:true,issues:[],captures:[]}),
    },saved,context)
    assert.ok('edit' in result.structuredOutput)
    assert.match(result.structuredOutput.edit?.problem ?? '', /3D review required/)
  }
  assert.equal(opens,0)
})
