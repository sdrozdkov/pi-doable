// Run via isolation.sh only. No model, shell tool, connector credentials or network services needed.
import assert from 'node:assert/strict'
import { readdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { BACKGROUND_CONTEXT as ctx, sessionOf, Workspace } from '@earendil-works/pi-roam/v1'
import { ThisDevice } from '@earendil-works/pi-roam/v1/environments'
import { Files } from '@earendil-works/pi-roam/v1/files'
import { Things } from '@earendil-works/pi-roam/v1/server'
import {
  machineAnswer,
  machineAccess,
  checkMachine,
} from '@earendil-works/pi-roam/v1/server/environments'
import { owner, ids, person, testServer, thingsStore } from '@earendil-works/pi-roam/v1/testing'
import { CodingToolsKind } from './node_modules/@earendil-works/pi-roam/plugins/tools/contract.ts'

// Explicitly include Coding, Tools and Coding's dependency closure, not every plugin on this machine.
const enabled = new Set([
  'coding',
  'tools',
  'layout',
  'sessions',
  'transcript',
  'commands',
  'environments',
  'files',
  'harness',
  'mentions',
  'providers',
  'preferences',
  'sign-in',
  'secrets',
  'auth',
])
const leaveOut = readdirSync('node_modules/@earendil-works/pi-roam/plugins', {
  withFileTypes: true,
})
  .filter((d) => d.isDirectory() && !enabled.has(d.name))
  .map((d) => d.name)
const server = await testServer({ leaveOut }, ctx)
try {
  const db = await thingsStore(server.host, ctx)
  // Global seeds arrive asynchronously. Do not mistake a missing plugin for a denial.
  async function seed(kind) {
    const deadline = Date.now() + 5000
    while (Date.now() < deadline) {
      const row = (await db.placesIn(db.pi, ctx)).find((p) => p.kind === kind.name)
      if (row) return row.thing
      await delay(10)
    }
    assert.fail(`Missing seed: ${kind.name}`)
  }
  const machine = await seed(ThisDevice)
  const tools = await seed(CodingToolsKind)
  const by = { kind: 'plugin', plugin: ids.plugin('test.maker') }
  const project = await db.makeWorkspace(
    {
      kind: 'pi.coding.project',
      workspace: db.pi,
      name: 'Restricted',
      input: { folder: server.home },
      by,
    },
    ctx,
  )
  const child = await db.makeWorkspace(
    {
      kind: 'pi.sessions.session',
      workspace: project,
      name: 'Preview',
      input: { shared: true },
      by,
    },
    ctx,
  )
  const agent = { kind: 'agent', session: sessionOf(child) }
  const worker = { kind: 'worker', session: agent.session }
  const people = await Promise.all(
    ['viewer', 'participant'].map((role) =>
      person(server, { name: role, in: [project], role }, ctx),
    ),
  )
  const canary = resolve(server.home, 'dummy')
  writeFileSync(canary, 'canary')
  const read = (principal) =>
    server.host.root(
      async (c) => {
        const files = await c.get(Files, { workspace: child, machine })
        return files.read({ path: canary }, c)
      },
      ctx,
      { principal },
    )
  const grants = (kind, thing) =>
    server.host.root(
      async (c) => {
        const ref = await c.get(kind.contract, { workspace: child, thing })
        return ref.granted
      },
      ctx,
      { principal: worker },
    )

  // Positive controls in the same disposable session before Owner uses Disable here.
  assert.ok((await grants(ThisDevice, machine)).has('work'))
  assert.ok((await grants(CodingToolsKind, tools)).has('use'))
  for (const principal of people) assert.equal((await read(principal)).text, 'canary')
  if (!process.argv.includes('--inherited')) {
    await server.host.root(
      async (c) => {
        const here = await c.get(Workspace, { workspace: project })
        for (const thing of [machine, tools]) await here.hideThing({ thing, shown: false }, c)
      },
      ctx,
      { principal: await owner(server, ctx) },
    )
  }
  await server.host.root(async (c) => {
    const things = await c.get(Things, {})
    for (const caller of [agent, ...people]) {
      for (const workspace of caller === agent ? [child] : [project, child]) {
        const answer = await machineAnswer(things, workspace, machine, caller, c)
        assert.equal(machineAccess(caller, answer), 'none', `${caller.kind} machine access`)
        assert.throws(() => checkMachine(machine, caller, answer), { code: 'forbidden' })
      }
    }
  }, ctx)
  await assert.rejects(grants(ThisDevice, machine), { code: 'forbidden' })
  await assert.rejects(grants(CodingToolsKind, tools), { code: 'forbidden' })
  for (const principal of people) await assert.rejects(read(principal), { code: 'forbidden' })
  for (const principal of [worker, ...people]) {
    await server.host.root(
      async (c) => {
        for (const workspace of principal === worker ? [child] : [project, child]) {
          const here = await c.get(Workspace, { workspace })
          assert.ok(here.granted.has('present'))
          assert.equal(here.granted.has('hide'), false)
          assert.equal(here.hideThing, undefined)
          assert.equal(here.setShowsThings, undefined)
        }
      },
      ctx,
      { principal },
    )
  }
  assert.equal(server.errors.length, 0)
  console.log(
    'PASS: Viewer/Participant Files and worker machine/coding holds denied; no Hide grant',
  )
} finally {
  await server.close(ctx)
}
