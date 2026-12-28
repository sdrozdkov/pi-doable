import assert from 'node:assert/strict'
import { mkdirSync, readdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { Catalog } from '../plugins/pi-doable/contract.ts'

export async function draftFlow({
  previews: [a, b, v],
  server,
  store,
  by,
  workspace,
  thing,
  pi,
  ctx,
  targetPath,
  sessionOf,
  restart,
}) {
  const refs = () =>
    execFileSync('git', ['show-ref'], { cwd: process.env.PI_DOABLE_REPO, encoding: 'utf8' })
  const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim()
  const projects = () => readdirSync(process.env.PI_DOABLE_REPO + '.runners')
  const containers = (project) =>
    docker('ps', '-q', '--filter', 'label=com.docker.compose.project=' + project)
  const shot = async (tab, name) => {
    if (!process.env.EVIDENCE) return
    mkdirSync('../evidence/3', { recursive: true })
    await tab.screenshot({ path: `../evidence/3/${name}.png` })
  }
  for (const p of [a, b, v]) {
    p.page.setDefaultTimeout(12000)
    p.workspace = await store.makeWorkspace(
      { workspace, kind: 'pi.sessions.session', name: 'Studio notes', input: { shared: true }, by },
      ctx,
    )
    p.path =
      pi +
      targetPath([store.pi, workspace, p.workspace], {
        kind: 'thing',
        thing,
        workspace: p.workspace,
      })
  }
  const button = (p, name) => p.page.getByRole('button', { name, exact: true })
  await a.page.goto(a.path)
  await button(a, 'New website').click()
  await a.page.getByLabel('Website name').fill('Open Studio')
  await a.page
    .getByLabel('Campaign brief')
    .fill('A Saturday workshop in paper, ink and hand-bound books.')
  await button(a, 'Create website').click()
  await a.page.getByRole('heading', { name: 'Open Studio' }).waitFor()
  const base = refs()
  console.log('Website created')
  await server.host.root(
    async (c) => {
      const ref = await c.get(Catalog.contract, { workspace: a.workspace, thing })
      assert.equal(ref.saveDraft, undefined)
      assert.equal(ref.draft, undefined)
      await ref.suggestEdit({ id: 'open-studio', copy: { heading: 'Ink on paper' } }, c)
    },
    ctx,
    { principal: { kind: 'worker', session: sessionOf(a.workspace) } },
  )
  for (const p of [v, b]) {
    await p.page.goto(p.path)
    await p.page.getByRole('heading', { name: 'Open Studio' }).waitFor()
  }
  assert.equal(await button(v, 'Edit session draft').count(), 0)
  const heading = (p) => p.page.getByLabel('Headline', { exact: true })
  const launch = async (p, name) => {
    await button(p, 'Edit session draft').click()
    const link = p.page.getByRole('link', { name: 'Open draft in new tab' })
    await Promise.race([
      link.waitFor({ timeout: 90000 }),
      p.page
        .getByText(/Preview unavailable/)
        .waitFor({ timeout: 90000 })
        .then(() => {
          throw Error('Draft denied')
        }),
    ])
    assert.equal(await heading(p).inputValue(), name)
    const [tab] = await Promise.all([p.context.waitForEvent('page'), link.click()])
    p.ws = await tab.waitForEvent('websocket', { timeout: 15000 })
    await tab.getByRole('heading', { name }).waitFor()
    await tab.waitForLoadState('networkidle')
    p.tab = tab
  }
  // Skew only this editor's wall clock; timers and the preview tab run normally.
  const skewEditor = (offset) => a.page.evaluate((ms) => {
    Date.now = () => new Date().getTime() + ms
  }, offset)
  await skewEditor(20_000)
  await Promise.all([launch(a, 'Open Studio'), launch(b, 'Open Studio')])
  await skewEditor(-10_000)
  assert.notEqual(a.tab.url(), b.tab.url())
  assert.equal((await v.page.goto(a.tab.url())).status(), 403)
  const initial = projects()
  assert.equal(initial.length, 2)
  for (const project of initial) {
    const ids = containers(project).split('\n')
    assert.equal(ids.length, 2)
    for (const id of ids) {
      assert.equal(
        docker(
          'inspect',
          '--format',
          '{{.HostConfig.NanoCpus}} {{.HostConfig.Memory}} {{.HostConfig.ReadonlyRootfs}} {{.Config.User}}',
          id,
        ),
        '1000000000 1073741824 true 1000:1000',
      )
    }
  }
  await server.host.root(
    async (c) => {
      const ref = await c.get(Catalog.contract, { workspace: b.workspace, thing })
      await assert.rejects(ref.previewDraft({ id: 'open-studio' }, c), { code: 'forbidden' })
    },
    ctx,
    { principal: { kind: 'person', person: a.person } },
  )
  console.log('Concurrent launches, capacity, resource limits and anonymous denial')
  await button(a, 'Review suggestion').click()
  assert.equal(await heading(a).inputValue(), 'Ink on paper')
  await heading(b).fill('Bookbinding by hand')
  await button(b, 'Focus website').click()
  await b.page.getByLabel('Search websites').fill('unmatched')
  await b.page.getByText('No matching websites.').waitFor()
  await button(b, 'All websites').click()
  assert.equal(await heading(b).inputValue(), 'Bookbinding by hand')
  for (const p of [a, b]) {
    await p.page.getByRole('combobox', { name: 'Target', exact: true }).selectOption('staging')
    assert.ok(await button(p, 'Check release').isDisabled())
  }
  await Promise.all([a, b].map((p) => button(p, 'Save draft').click()))
  for (const [p, name] of [
    [a, 'Ink on paper'],
    [b, 'Bookbinding by hand'],
  ]) {
    await p.tab.getByRole('heading', { name }).waitFor()
    await p.page.getByText('Draft saved.', { exact: true }).waitFor()
    await shot(p.page, `saved-${p.width}`)
    await shot(p.tab, `live-${p.width}`)
    assert(!p.ws.isClosed())
  }
  assert.equal(refs(), base)
  console.log('Isolated live edits; shared refs unchanged')
  await a.page.getByRole('link', { name: 'Open draft in new tab' }).waitFor()
  const closed = b.ws.waitForEvent('close', { timeout: 5000 })
  await store.unsetRole({ workspace, party: { kind: 'person', person: b.person }, caller: by }, ctx)
  await closed
  assert.equal((await b.tab.reload()).status(), 403)
  await a.ws.waitForEvent('close', { timeout: 25000 })
  await button(a, 'Resume preview').waitFor({ timeout: 2000 })
  for (let i = 0; i < 30 && projects().length; i++) await delay(500)
  for (const project of initial) assert.equal(containers(project), '')
  assert.equal((await a.tab.reload()).status(), 403)
  console.log('Revocation and idle expiry')
  await a.page.reload()
  await launch(a, 'Ink on paper')
  await restart()
  await a.page.goto(a.path)
  await launch(a, 'Ink on paper')
  assert.equal(refs(), base)
  const parallel = { page: await a.context.newPage(), context: a.context }
  await parallel.page.goto(b.path)
  await launch(parallel, 'Open Studio')
  assert.notEqual(parallel.tab.url(), a.tab.url())
  await a.tab.reload()
  await a.tab.getByRole('heading', { name: 'Ink on paper' }).waitFor()
  await parallel.tab.getByRole('heading', { name: 'Open Studio' }).waitFor()
  console.log(
    'PASS: edits preserved on idle resume and Pi restart; concurrent sessions in one profile',
  )
}
