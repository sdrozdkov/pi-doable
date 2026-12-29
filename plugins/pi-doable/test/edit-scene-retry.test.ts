import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { it } from 'node:test'
import { BACKGROUND_CONTEXT as bg, sessionOf, type PiRoamPrincipal } from '@earendil-works/pi-roam/v1'
import { WidgetKind, type WidgetId } from '@earendil-works/pi-roam/v1/html-widgets'
import { owner, testServer, thingsStore } from '@earendil-works/pi-roam/v1/testing'
import { Project } from '@earendil-works/pi-roam/v1/coding'
import { Catalog } from '../contract.ts'
import { serverWith } from '../server.ts'

for (const replaced of [false, true]) it(replaced
  ? 'refuses to backfill a failed projection after an independent Widget replacement'
  : 'retries a failed projection at the acknowledged Widget version, even at the history limit', async t => {
  for (const key in process.env) if (key.startsWith('PI_DOABLE_')) delete process.env[key]
  const input = {
    heading: 'River School', description: 'Learn from local rivers', cta: 'View details', assumptions: 'Synthetic draft.',
    pages: [{ slug: 'about', title: 'About', sections: [{ id: 'times', kind: 'schedule', heading: 'Times',
      items: [{ id: 'morning', title: 'Morning', text: 'Open studios' }] }] }],
  }
  const nav = '<nav><a>Home</a><a>About</a></nav>'
  const pages = [
    `<main class="brand-surface">${nav}<header class="hero"><h1>River School</h1><div><p>Learn from local rivers</p><a class="brand-action">View details</a></div></header></main>`,
    `<main class="brand-surface">${nav}<h1>About</h1><section id="times"><h2>Times</h2><ol><li><strong>Morning</strong>Open studios</li></ol></section></main>`,
  ]
  let repo: string
  const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' })
  let fail = true
  const facet = serverWith(undefined, {
    validate: async (tree, paths, render) => {
      assert.deepEqual(paths, ['/', '/about'])
      return render?.(pages, git('show', `${tree}:src/styles.css`).replace("@import './design.css';", ''))
    },
    persist: async write => {
      if (fail) { fail = false; throw Error('Synthetic scene storage failure') }
      return write()
    },
  })
  const server = await testServer({ facets: [{ name: 'doable.sites', facet }] }, bg)
  t.after(() => server.close(bg))
  const person = await owner(server, bg)
  const by = { kind: 'person' as const, person: person.person }
  const things = await thingsStore(server.host, bg)
  const project = await things.makeWorkspace({ workspace: things.pi, kind: Project.name, name: 'Team',
    input: { folder: server.home }, by }, bg)
  repo = join(server.home, 'sites.git')
  execFileSync('git', ['init', '--bare', '-q', repo])
  const tree = execFileSync('git', ['mktree'], { cwd: repo, input: '', encoding: 'utf8' }).trim()
  git('update-ref', 'HEAD', git('-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit-tree', tree, '-m', 'base').trim())
  Object.assign(process.env, {
    PI_DOABLE_PROJECT: project, PI_DOABLE_REPO: repo, PI_DOABLE_STARTER: resolve('../../starter'), PI_DOABLE_EDIT_LIMIT: '1',
  })
  const catalog = await things.make({ workspace: project, kind: Catalog.name, name: 'Websites', input: {}, by }, bg)
  const workspace = await server.host.root(async ctx => {
    const ref = await ctx.get(Catalog.contract, { workspace: project, thing: catalog })
    return ref.startSession!({}, ctx)
  }, bg, { principal: person })
  const worker = { kind: 'worker', session: sessionOf(workspace) } as const
  const call = <T>(principal: PiRoamPrincipal, run: Parameters<typeof server.host.root<T>>[0]) =>
    server.host.root(run, bg, { principal })
  await call(worker, async ctx => (await ctx.get(Catalog.contract, { workspace, thing: catalog })).generateSession!(input, ctx))
  const edit = () => call(worker, async ctx => (await ctx.get(Catalog.contract, { workspace, thing: catalog })).editSession!({}, ctx))
  const info = () => call(person, async ctx => (await ctx.get(Catalog.contract, { workspace, thing: catalog })).sessionInfo!(ctx))
  const failed = await edit()
  assert.equal(failed.retryEdit, true)
  assert.ok(failed.problem && failed.widget && failed.pane)
  const initial = await info()
  assert.equal(initial.edit?.widget, failed.widget)
  assert.equal(initial.edit?.pane, failed.pane)
  assert.equal(initial.edit?.retryEdit, true)
  assert.equal(initial.edit?.version, undefined)
  assert.ok(initial.checkpoint)
  const identity = { pane: failed.pane, widget: failed.widget, version: 1, checkpoint: initial.checkpoint }
  const read = () => call(person, async ctx => (await ctx.get(Catalog.contract, { workspace, thing: catalog })).editScene!(identity, ctx))
  const newest = () => call(person, async ctx => (await ctx.get(WidgetKind.contract,
    { workspace, thing: identity.widget as WidgetId })).newest!.value.version)
  assert.equal(await newest(), 1)
  await assert.rejects(read(), { code: 'forbidden' })
  if (replaced) {
    await call(person, async ctx => (await ctx.get(WidgetKind.contract,
      { workspace, thing: identity.widget as WidgetId })).writeVersion!({ html: '<p>Independent snapshot</p>' }, ctx))
    assert.equal((await info()).edit?.retryEdit, false)
    const stopped = await edit()
    assert.equal(stopped.retryEdit, false)
    assert.match(stopped.problem ?? '', /replaced independently/)
    assert.equal(await newest(), 2)
    await assert.rejects(read(), { code: 'forbidden' })
    return
  }
  const recovered = await edit()
  assert.equal(recovered.problem, undefined)
  assert.equal(recovered.pane, identity.pane)
  assert.equal(recovered.widget, identity.widget)
  assert.equal(await newest(), identity.version)
  const recoveredInfo = await info()
  assert.equal(recoveredInfo.checkpoint, identity.checkpoint)
  assert.equal(recoveredInfo.edit?.version, identity.version)
  const scene = await read()
  assert.ok(scene.pages[0].nodes.some(node => node.tag === 'text' && node.text === 'River School' && node.field?.key === 'heading'))
})
