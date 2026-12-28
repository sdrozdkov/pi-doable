import assert from 'node:assert/strict'
import { mkdirSync, copyFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { Catalog } from '../plugins/pi-doable/contract.ts'
import { recoveryDrill } from './restore.mjs'
import { dispose } from '../plugins/pi-doable/test/dispose.ts'
import { existingWebsite, openWebsite } from './navigation.mjs'

function running(digest) {
  const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim()
  const id = docker('ps', '--no-trunc', '-q', '--filter', 'ancestor=' + digest)
  assert.match(id, /^[a-f0-9]{64}$/)
  assert.equal(docker('inspect', '--format', '{{.Image}}', id), digest)
  return id
}

export async function draftFlow({
  fixtureRoot,
  previews: [participant, editor, viewer],
  store,
  workspace,
  thing,
  by,
  ctx,
  server,
  pi,
  targetPath,
  sessionOf,
  restart,
}) {
  const repo = process.env.PI_DOABLE_REPO
  const head = () =>
    execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim()
  const shot = async (page, name) => {
    if (process.env.REDESIGN_EVIDENCE === '24') {
      mkdirSync('../evidence/24', { recursive: true })
      await page.screenshot({ path: `../evidence/24/${name}.png`, animations: 'disabled' })
      return
    }
    if (!process.env.EVIDENCE) return
    mkdirSync('../evidence/10', { recursive: true })
    await page.screenshot({ path: `../evidence/10/${name}.png` })
  }
  const button = (page, name) => page.getByRole('button', { name, exact: true })
  const { page } = editor
  const open = async (name, heading) => {
    const { page, context } = viewer
    await page.goto(viewer.path)
    await openWebsite(page, name)
    await button(page, 'Prepare production').click()
    const link = page.getByRole('link', { name: 'Open production in new tab' })
    const [tab] = await Promise.all([context.waitForEvent('page'), link.click()])
    await tab.getByRole('heading', { name: heading }).waitFor()
    assert.match(tab.url(), /^https:\/\/p-/)
    return tab
  }
  const publish = async (heading) => {
    await page.getByLabel('Headline', { exact: true }).fill(heading, { timeout: 90000 })
    await button(page, 'Save draft').click({ timeout: 90000 })
    await page.getByText('Draft saved.').waitFor()
    await page.getByRole('combobox', { name: 'Target' }).selectOption('production')
    // The third build already has two running releases. Allow the disposable
    // draft slot (16s idle) to retire before starting another Compose project.
    if (heading === 'Sunday clay club') {
      await page.getByText('Preview link expired. Resume to prepare a fresh link.', { exact: true })
        .waitFor({ timeout: 60000 })
    }
    await button(page, 'Check release').click({ timeout: 30000 })
    await button(page, 'Confirm publish').click({ timeout: 110000 })
    await page.getByText('Published to production.').waitFor({ timeout: 30000 })
    console.log('Published', heading, head())
    return head()
  }
  try {
    for (const p of [participant, editor, viewer]) {
      p.page.setDefaultTimeout(12000)
      p.workspace = await store.makeWorkspace(
        {
          workspace,
          kind: 'pi.sessions.session',
          name: 'Saturday workshops',
          input: { shared: true },
          by,
        },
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
    await server.host.root(
      async (c) => {
        const ref = await c.get(Catalog.contract, { workspace: editor.workspace, thing })
        assert.equal(ref.releaseHistory, undefined)
        assert.equal(ref.redeploy, undefined)
        assert.equal(ref.checkRelease, undefined)
        assert.equal(ref.productionEnabled, undefined)
      },
      ctx,
      { principal: { kind: 'worker', session: sessionOf(editor.workspace) } },
    )
    const name = 'Open Studio',
      heading = 'Saturday print club'
    const selectWebsite = (name) => openWebsite(page, name)
    const create = async (name) => {
      await page.goto(editor.path)
      await existingWebsite(page, name, 'Small group workshops every Saturday. Materials included.')
      await selectWebsite(name)
      await button(page, 'Edit personal draft').click()
    }
    const other = 'Garden Club'
    const otherHeading = 'Community planting day'
    await create(other)
    const gardenRevision = await publish(otherHeading)
    const gardenRoute = async () => {
      const tab = await open(other, otherHeading)
      await tab.close()
      let digest
      await server.host.root(
        async (c) => {
          const ref = await c.get(Catalog.contract, { workspace: editor.workspace, thing })
          const rows = await ref.releases({ id: 'garden-club', target: 'production' }, c)
          assert.equal(rows.length, 1)
          assert.ok(rows[0].routed)
          digest = rows[0].result.artifact
        },
        ctx,
        { principal: { kind: 'person', person: editor.person } },
      )
      return { digest, container: running(digest) }
    }
    let garden = await gardenRoute()
    await create(name)
    const first = await publish(heading)
    const drill = process.env.RESTORE_SMOKE === '1' && recoveryDrill(fixtureRoot, server.dataDir)
    if (drill) {
      await server.stop(ctx)
      drill.earlier()
      server = await restart()
    }
    await page.goto(editor.path)
    await selectWebsite(name)
    await button(page, 'Edit personal draft').click()
    const second = await publish('Sunday clay club')
    assert.notEqual(first, second)
    const before = await open(name, 'Sunday clay club')
    await before.waitForLoadState('networkidle')
    await shot(before, 'before')
    if (drill) {
      await server.stop(ctx)
      drill.recover([gardenRevision, first, second])
      server = await restart()
      await page.goto(editor.path)
      await selectWebsite(name)
      await button(page, 'Production releases').click()
      const warning = page.getByText('Live route mismatch: no matching release receipt.', {
        exact: true,
      })
      await warning.waitFor()
      await page.getByText(first, { exact: true }).waitFor()
      // The observed revision is now displayed separately from the older journal.
      await page.getByText(`Observed route: ${second}`, { exact: true }).waitFor()
      await server.host.root(async c => {
        const ref = await c.get(Catalog.contract, { workspace: editor.workspace, thing })
        const rows = await ref.releases({ id: 'open-studio', target: 'production' }, c)
        assert.deepEqual(rows.map(r => r.result.candidate), [first])
        const { status } = await ref.releaseHistory({ id: 'open-studio', target: 'production' }, c)
        assert.equal(status.revision, second)
        assert.notEqual(status.artifact, rows[0].result.artifact)
        running(status.artifact)
        await page.getByText(`Observed image: ${status.artifact}`, { exact: true }).waitFor()
        assert.equal(rows[0].observedRevision, second)
        assert.ok(rows[0].mismatch && !rows[0].routed)
      }, ctx, { principal: { kind: 'person', person: editor.person } })
      await warning.evaluate((e) => e.scrollIntoView({ block: 'start' }))
      await shot(page, 'skew')
      await server.stop(ctx)
      drill.align()
    }
    server = await restart()
    if (drill) {
      assert.equal(head(), second)
      const reloaded = await gardenRoute()
      assert.equal(reloaded.digest, garden.digest)
      assert.notEqual(reloaded.container, garden.container)
      garden = reloaded
      await open(name, 'Sunday clay club')
      await server.host.root(
        async (c) => {
          const ref = await c.get(Catalog.contract, { workspace: editor.workspace, thing })
          const rows = await ref.releases({ id: 'open-studio', target: 'production' }, c)
          assert.deepEqual(
            rows.map((r) => r.result.candidate),
            [second, first],
          )
          assert.ok(rows[0].routed && !rows.some((r) => r.mismatch))
          running(rows[0].result.artifact)
        },
        ctx,
        { principal: { kind: 'person', person: editor.person } },
      )
      console.log('PASS: older Pi warning, aligned history, running image and Viewer route')
    }
    await page.goto(editor.path)
    await selectWebsite(name)
    await button(page, 'Production releases').click()
    await page.getByText(first, { exact: true }).waitFor()
    await button(page, 'Roll back').click()
    const confirm = button(page, 'Confirm rollback')
    await confirm.scrollIntoViewIfNeeded()
    // Force an actual failed startup without touching a release image or route.
    const starter = process.env.PI_DOABLE_STARTER
    process.env.PI_DOABLE_STARTER = fixtureRoot
    await confirm.click()
    const failed = page.getByText('Rollback · Failed attempt', { exact: true })
    await failed.waitFor({ timeout: 30000 })
    await failed.evaluate((e) => e.scrollIntoView({ block: 'start' }))
    await shot(page, 'failed')
    process.env.PI_DOABLE_STARTER = starter
    await open(name, 'Sunday clay club')
    assert.equal(head(), second)
    assert.deepEqual(await gardenRoute(), garden)
    // Provide only the deployment template and relay. Building would fail here.
    const runner = fixtureRoot + '/runner'
    mkdirSync(runner)
    for (const file of ['compose.yaml', 'relay.mjs'])
      copyFileSync(starter + '/' + file, runner + '/' + file)
    process.env.PI_DOABLE_STARTER = runner
    await button(page, 'Roll back').click()
    await confirm.scrollIntoViewIfNeeded()
    await shot(page, 'confirmation')
    await confirm.click()
    await page
      .getByText('Rollback · Successful release', { exact: true })
      .first()
      .waitFor({ timeout: 30000 })
    assert.equal(head(), second)
    assert.deepEqual(await gardenRoute(), garden)
    server = await restart()
    process.env.PI_DOABLE_STARTER = starter
    assert.deepEqual(await gardenRoute(), garden)
    const restored = await open(name, heading)
    await restored.waitForLoadState('networkidle')
    await shot(restored, 'restored')
    await button(viewer.page, 'Production releases').click()
    const receipt = viewer.page.getByText('Rollback · Successful release', { exact: true })
    await receipt.waitFor()
    await viewer.page
      .getByText('Production · local Compose', { exact: true })
      .evaluate((e) => e.scrollIntoView({ block: 'start' }))
    assert.equal(await button(viewer.page, 'Roll back').count(), 0)
    assert.equal(await viewer.page.getByText(first, { exact: true }).count(), 3)
    await viewer.page.getByText('Health: healthy', { exact: true }).waitFor()
    await shot(viewer.page, 'history')
    await server.host.root(
      async (c) => {
        const ref = await c.get(Catalog.contract, { workspace: editor.workspace, thing })
        const site = { id: 'open-studio', target: 'production' }
        const rows = await ref.releases(site, c)
        assert.equal(rows.length, 4)
        assert.equal(rows[0].observedRevision, first)
        assert.equal(rows[0].health, 'healthy')
        const [rollback, attempt, newer, original] = rows.map((row) => row.result)
        assert.equal(attempt.state, 'blocked')
        assert.equal(attempt.action, 'rollback')
        assert.equal(attempt.artifact, original.artifact)
        assert.equal(rollback.artifact, original.artifact)
        assert.notEqual(newer.artifact, original.artifact)
        assert.equal(rollback.source, original.request)
        assert.equal(rollback.candidate, first)
        assert.equal(rows[0].actor, editor.person)
        const container = running(original.artifact)
        assert.deepEqual(
          await ref.redeploy({ ...site, source: original.request, request: rollback.request }, c),
          rollback,
        )
        assert.equal(running(original.artifact), container)
        assert.deepEqual(await ref.releases(site, c), rows)
      },
      ctx,
      { principal: { kind: 'person', person: editor.person } },
    )
    assert.equal(head(), second)
    console.log('PASS: same artifact, unchanged shared, durable rollback, idempotent retry')
  } catch (error) {
    console.error(error.message.split('\n')[0])
    throw error
  } finally {
    dispose(repo)
  }
}
