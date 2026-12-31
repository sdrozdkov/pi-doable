import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import type { TestContext } from 'node:test'
import { BACKGROUND_CONTEXT as bg, sessionOf, type PiRoamPrincipal, type Static } from '@earendil-works/pi-roam/v1'
import { Project } from '@earendil-works/pi-roam/v1/coding'
import { owner, testServer, thingsStore } from '@earendil-works/pi-roam/v1/testing'
import { Catalog, type Generation } from '../contract.ts'
import { serverWith } from '../server.ts'

import { legacyStyles } from '../legacy-edit.ts'
export const smallDraft = {
  source: { app: 'export default () => null', css: legacyStyles({ heading: 'Test', description: 'Test', cta: 'Test', assumptions: 'Test', pages: [] }).replace("@import './design.css';\n", ''), copy: '{}', design: 'Legacy snapshot' },
  heading: 'River School', description: 'Learn from local rivers', cta: 'View details', assumptions: 'Synthetic draft.',
  pages: [{ slug: 'about', title: 'About', sections: [{ id: 'times', kind: 'schedule', heading: 'Times',
    items: [{ id: 'morning', title: 'Morning', text: 'Open studios' }] }] }],
}
const nav = '<nav><a>Home</a><a>About</a></nav>'
const smallPages = [
  `<main class="brand-surface">${nav}<header class="hero"><h1>River School</h1><div><p>Learn from local rivers</p><a class="brand-action">View details</a></div></header></main>`,
  `<main class="brand-surface">${nav}<h1>About</h1><section id="times"><h2>Times</h2><ol><li><strong>Morning</strong>Open studios</li></ol></section></main>`,
]

export async function sceneFixture(t: TestContext, options: {
  browserPort?: number; input?: Static<typeof Generation>; pages?: string[]; io?: Parameters<typeof serverWith>[1]; limit?: string
} = {}) {
  // Default to synthetic SSR. Only the opt-in browser test starts the
  // installed plugin with a real Preview listener and disposable runners.
  for (const key in process.env) if (key.startsWith('PI_DOABLE_')) delete process.env[key]
  const { input = smallDraft, pages = smallPages, io, limit = '12' } = options
  let repo: string
  const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' })
  let unavailable = false
  const facet = serverWith(undefined, {
    validate: async (tree, paths, render) => {
      assert.deepEqual(paths, ['/', ...input.pages.map(p => '/' + p.slug)])
      if (render && unavailable) throw Error('Synthetic protected diagnostic')
      return render?.(pages, git('show', `${tree}:src/styles.css`).replace("@import './design.css';", ''))
    },
    ...io,
  })
  let server = await testServer(options.browserPort ? { plugins: [resolve('.')] } : { facets: [{ name: 'doable.sites', facet }] }, bg)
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
    ...(options.browserPort && {
      PI_DOABLE_PORT: String(options.browserPort), PI_DOABLE_ORIGIN:'https://preview.test',
      PI_DOABLE_PI_ORIGIN:'https://pi.test', PI_DOABLE_DRAFT_ORIGIN:'https://drafts.test',
      ...(process.env.CHROME_BIN && {PI_DOABLE_CHROME:process.env.CHROME_BIN}),
    }),
    PI_DOABLE_PROJECT: project, PI_DOABLE_REPO: repo, PI_DOABLE_STARTER: resolve('../../starter'), PI_DOABLE_EDIT_LIMIT: limit,
  })
  const catalog = await things.make({ workspace: project, kind: Catalog.name, name: 'Websites', input: {}, by }, bg)
  const workspace = await server.host.root(async ctx => {
    const ref = await ctx.get(Catalog.contract, { workspace: project, thing: catalog })
    return ref.startSession!({}, ctx)
  }, bg, { principal: person })
  if (options.browserPort) server = await server.restart(bg)
  const worker = { kind: 'worker', session: sessionOf(workspace) } as const
  const call = <T>(principal: PiRoamPrincipal, run: Parameters<typeof server.host.root<T>>[0]) =>
    server.host.root(run, bg, { principal })
  await call(worker, async ctx => (await ctx.get(Catalog.contract, { workspace, thing: catalog })).generateSession!(input, ctx))
  return {
    project, workspace, catalog, person, worker, call,
    unavailable: () => { unavailable = true },
    edit: () => call(worker, async ctx => (await ctx.get(Catalog.contract, { workspace, thing: catalog })).editSession!({}, ctx)),
    info: () => call(person, async ctx => (await ctx.get(Catalog.contract, { workspace, thing: catalog })).sessionInfo!(ctx)),
  }
}
