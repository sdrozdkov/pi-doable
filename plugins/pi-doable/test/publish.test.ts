import assert from 'node:assert/strict'
import { it } from 'node:test'
import { writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { release } from '../publish.ts'
import { links } from '../staging.ts'
import { fixture, stagingFixture } from './publish-fixture.ts'

it('a save completed during confirmation authorization invalidates the candidate', async (t) => {
  const { scope, git, shared, check, save } = await fixture(t)
  await stagingFixture(t)
  const ready = await check()
  assert.equal(ready.state, 'ready', ready.message)
  let saved = false
  const authorize = async () => {
    if (!saved) await save('New heading')
    saved = true
    return scope.repo
  }
  const result = await release({ ...scope, authorize }, ready.candidate)
  assert.ok(saved)
  assert.equal(git('rev-parse', 'HEAD'), shared, 'stale confirmation advanced HEAD')
  assert.match(result.message, /changed/)
})
it('staging validates saved drafts and denies forged targets and revoked access', async (t) => {
  const { confirm, save, check, revoke, git, shared } = await fixture(t)
  await assert.rejects(check('production'))
  assert.match((await confirm()).message, /expired/i)
  const inventory = () => git('cat-file', '--batch-all-objects', '--batch-check=%(objectname)')
  await save('api_key=' + 'z'.repeat(24))
  const before = inventory()
  assert.match((await check()).message, /secret/i)
  assert.ok(inventory() === before, 'rejected snapshot added Git objects')
  await revoke()
  await assert.rejects(check())
  await assert.rejects(confirm(), { code: 'forbidden' })
  assert.equal(git('rev-parse', 'HEAD'), shared)
})
it(
  'check and publish exactly the confirmed commit and image',
  { skip: process.env.PUBLISH_SMOKE !== '1' },
  async (t) => {
    const { confirm, save, check, git, shared, competing, advance } = await fixture(t)
    const other = await competing()
    const initial = await check()
    assert.equal(initial.state, 'ready', initial.message)
    await advance()
    assert.match((await confirm(initial.candidate)).message, /changed/)
    const next = await check()
    assert.equal(next.state, 'ready', next.message)
    await save('Ink studio')
    assert.match((await confirm(next.candidate)).message, /changed/)
    const ready = await check()
    assert.equal(ready.state, 'ready', ready.message)
    assert.match(ready.artifact, /^sha256:[a-f0-9]{64}$/)
    assert.notEqual(git('rev-parse', 'HEAD'), shared)
    const live = await confirm(ready.candidate)
    assert.equal(live.state, 'live', live.message)
    assert.equal(live.artifact, ready.artifact)
    const docker = (...args: string[]) => execFileSync('docker', args, { encoding: 'utf8' }).trim()
    const container = docker('ps', '-q', '--filter', 'ancestor=' + live.artifact)
    const [running] = JSON.parse(docker('inspect', container))
    assert.equal(running.Image, live.artifact)
    assert.equal(running.Config.Labels['org.opencontainers.image.revision'], ready.candidate)
    assert.equal(running.Config.User, '1000:1000')
    assert.equal(running.HostConfig.ReadonlyRootfs, true)
    assert.deepEqual(running.Mounts, [])
    assert.equal(git('rev-parse', 'HEAD'), ready.candidate)
    assert.match(git('show', 'HEAD:sites/studio/src/hero.en.json'), /Ink studio/)
    assert.equal(git('show', 'HEAD:sites/morning/landing.json').includes('Morning'), true)
    assert.match((await other()).message, /conflict/)
  },
)
it(
  'broken builds, types and links never advance shared',
  { skip: process.env.PUBLISH_SMOKE !== '1' },
  async (t) => {
    const { check, src, git, shared } = await fixture(t)
    const page = join(src, 'routes/index.tsx'),
      source = readFileSync(page, 'utf8')
    for (const [change, failure] of [
      ['const syntax = ;', /Build failed/],
      ['const wrong:number="oops"', /Type check failed/],
      ['<a href="/gone">Broken</a>', /internal links/],
    ] as const) {
      writeFileSync(
        page,
        change.startsWith('<')
          ? source.replace('</main>', change + '</main>')
          : source + '\n' + change,
      )
      const result = await check()
      assert.match(result.message, failure)
      assert.equal(result.state, 'blocked')
      assert.equal(git('rev-parse', 'HEAD'), shared)
    }
  },
)

it('a project Viewer cannot publish a valid candidate even with a thing promotion', async (t) => {
  const { git, shared, check, confirm, revoke } = await fixture(t)
  await stagingFixture(t)
  const ready = await check()
  assert.equal(ready.state, 'ready', ready.message)
  await revoke()
  await assert.rejects(confirm(ready.candidate), { code: 'forbidden' })
  assert.equal(git('rev-parse', 'HEAD'), shared)
})

for (const href of ['/#missing', '/?missing=yes']) {
  it(`staging rejects broken internal destination ${href}`, async (t) => {
    const { repo } = await fixture(t)
    await stagingFixture(t, `<html><a href="${href}">Broken</a></html>`)
    await assert.rejects(
      links(repo, 'sha256:' + 'a'.repeat(64), 'b'.repeat(40), 'studio'),
      /fragment|Unhealthy/,
    )
  })
}

it('publishes an unchanged draft with valid escaped fragments', async (t) => {
  const { git, check, confirm, alice } = await fixture(t)
  await stagingFixture(t, '<html><a href="#a%26b">Read</a><p id="a&amp;b">OK</p></html>')
  const ready = await check()
  assert.equal(ready.state, 'ready', ready.message)
  const result = await confirm(ready.candidate)
  assert.equal(result.state, 'live', result.message)
  assert.equal(git('rev-parse', 'HEAD'), ready.candidate)
  assert.equal(git('log', '-1', '--format=%an'), alice.person)
})

for (const path of ['/#missing', '/?missing=yes']) {
  it(`blocks confirmation for absolute staging link ${path}`, async (t) => {
    const { check, confirm, git, shared } = await fixture(t)
    await stagingFixture(t, `<html><a href="https://s-studio.drafts.test${path}">Broken</a></html>`)
    const result = await check()
    assert.equal(result.state, 'blocked')
    assert.match(result.message, /internal links/)
    assert.match((await confirm(result.candidate)).message, /expired/i)
    assert.equal(git('rev-parse', 'HEAD'), shared)
  })
}

it('excludes external links from staging checks', async (t) => {
  const { check } = await fixture(t)
  await stagingFixture(
    t,
    '<html><a href="https://s-other.drafts.test/?missing=yes#missing">Other site</a></html>',
  )
  const result = await check()
  assert.equal(result.state, 'ready', result.message)
})

it('distinguishes runner startup failure from an unhealthy page', async (t) => {
  const { check, confirm, repo } = await fixture(t)
  await stagingFixture(t)
  const ready = await check()
  assert.equal(ready.state, 'ready', ready.message)
  process.env.PI_DOABLE_STARTER = repo
  const failed = await confirm(ready.candidate)
  assert.equal(failed.state, 'blocked')
  assert.match(failed.message, /could not start/)
})

for (const version of ['prior', 'current']) {
  it(`a Participant can publish the ${version} starter Vite config but not a modified copy`, async (t) => {
    const { check, confirm, src } = await fixture(t)
    await stagingFixture(t)
    const config = join(src, '../vite.config.ts')
    const trusted = readFileSync(
      version === 'prior' ? new URL('./vite-40315e7.txt', import.meta.url) : config,
    )
    writeFileSync(config, Buffer.concat([trusted, Buffer.from(' ')]))
    assert.equal((await check()).state, 'blocked')

    writeFileSync(config, trusted)
    const ready = await check()
    assert.equal(ready.state, 'ready', ready.message)
    const live = await confirm(ready.candidate)
    assert.equal(live.state, 'live', live.message)
  })
}

it('review shows the confirmed publication, not private draft snapshots', async (t) => {
  const { k, alice, bob, b, thing, save, check, confirm, shared } = await fixture(t)
  await stagingFixture(t)
  const history = () =>
    k.holding(bob, b, thing, async (ref, c) => (await ref.review!({ id: 'studio' }, c)).history)
  await save('Updated studio')
  const ready = await check()
  assert.equal(ready.state, 'ready', ready.message)
  assert.deepEqual((await history()).map((row) => row.revision), [shared])
  const live = await confirm(ready.candidate)
  assert.equal(live.state, 'live', live.message)
  const rows = await history()
  assert.deepEqual(rows.map((row) => row.revision), [ready.candidate, shared])
  assert.equal(rows[0].actor, alice.person)
})
