import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, realpathSync } from 'node:fs'
import { createServer } from 'node:http'
import { Catalog } from '../plugins/pi-doable/contract.ts'

function previewLogs(root) {
  const containers = execFileSync(
    'docker',
    [
      'ps',
      '--filter',
      'label=com.docker.compose.project',
      '--format',
      '{{.ID}}\t{{.Label "com.docker.compose.service"}}\t{{.Label "com.docker.compose.project.working_dir"}}',
    ],
    { encoding: 'utf8' },
  )
    .split('\n')
    .map((row) => row.split('\t'))
  const roots = [root, realpathSync(root)]
  const preview = containers.filter(([, , dir]) => roots.some((r) => dir?.startsWith(r + '/')))
  for (const service of ['site', 'relay']) assert(preview.some(([, name]) => name === service))
  return preview
    .map(([id]) => {
      const result = spawnSync('docker', ['logs', id], { encoding: 'utf8' })
      assert.equal(result.status, 0)
      return result.stdout + '\n' + result.stderr
    })
    .join('\n')
}

export async function draftFlow({
  fixtureRoot,
  previews: [{ page, context, person }, { page: admin, person: editor }],
  server,
  store,
  by,
  workspace,
  thing,
  pi,
  ctx,
  targetPath,
  listen,
  listeners,
  sessionOf,
}) {
  const received = []
  const sink = createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    received.push([req.url, req.method, JSON.parse(body)])
    res
      .writeHead(received.length === 1 ? 200 : 302, { Location: '/redirect' })
      .end('private-response')
  })
  listeners.push(sink)
  process.env.PI_DOABLE_TEST_PORT = String(await listen(sink))
  const session = await store.makeWorkspace(
    { workspace, kind: 'pi.sessions.session', name: 'Launch', input: { shared: true }, by },
    ctx,
  )
  const path =
    pi + targetPath([store.pi, workspace, session], { kind: 'thing', thing, workspace: session })
  const button = (name, scope = page) => scope.getByRole('button', { name, exact: true })
  const shot = async (tab, name) => {
    if (process.env.EVIDENCE) {
      mkdirSync('../evidence/6', { recursive: true })
      await tab.screenshot({ path: `../evidence/6/${name}.png` })
    }
  }
  await page.goto(path)
  await button('New website').click()
  await page.getByLabel('Website name').fill('Open Studio')
  await page.getByLabel('Campaign brief').fill('Print a first edition by hand.')
  await button('Create website').click()
  await page.getByRole('heading', { name: 'Open Studio' }).waitFor()
  const approve = (enabled) =>
    server.host.root(
      async (c) => {
        const ref = await c.get(Catalog.contract, { workspace: session, thing })
        await ref.configureHook({ id: 'open-studio', event: 'signup', enabled }, c)
      },
      ctx,
      { principal: by },
    )
  const suggest = () =>
    server.host.root(
      async (c) => {
        const ref = await c.get(Catalog.contract, { workspace: session, thing })
        assert.equal(ref.configureHook, undefined)
        await ref.suggestHook({ id: 'open-studio', event: 'signup' }, c)
      },
      ctx,
      { principal: { kind: 'worker', session: sessionOf(session) } },
    )
  await assert.rejects(suggest(), { code: 'forbidden' })
  const ownerAction = (op) =>
    server.host.root(
      async (c) => {
        const ref = await c.get(Catalog.contract, { workspace: session, thing })
        return ref[op]({ id: 'open-studio' }, c)
      },
      ctx,
      { principal: by },
    )
  await ownerAction('allowHookProposal')
  await suggest()
  await assert.rejects(suggest(), { code: 'forbidden' })
  assert.equal(await ownerAction('hookProposal'), 'signup')
  await approve(true)
  console.log('Approved website hook')
  await button('Edit session draft').click()
  const link = page.getByRole('link', { name: 'Open draft in new tab' })
  await link.waitFor({ timeout: 90000 })
  await page.getByText('Preview integrations', { exact: true }).click()
  for (const name of ['Client analytics', 'Mock CRM', 'Webhook · signup']) {
    await button('Bind ' + name).click()
    await button('Remove ' + name).waitFor()
  }
  await shot(page, 'bound')
  const responses = [],
    messages = []
  context.on('response', (response) => {
    if (new URL(response.url()).hostname.endsWith('.drafts.test') && response.ok())
      responses.push(response.text().catch(() => ''))
  })
  context.on('console', (msg) => messages.push(msg.text()))
  const [tab] = await Promise.all([context.waitForEvent('page'), link.click()])
  tab.setDefaultTimeout(15000)
  await tab.getByRole('heading', { name: 'Open Studio' }).waitFor()
  const post = (data) =>
    tab.evaluate(async (input) => {
      const res = await fetch('/_preview/integrations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      })
      return [res.status, await res.text()]
    }, data)
  const hook = {
    version: 1,
    connection: 'hook-signup',
    phase: 'server',
    operation: 'send',
    input: {},
  }
  for (const bad of [
    { phase: 'client' },
    { version: 2 },
    { connection: 'hook-other' },
    { operation: 'invite' },
    { target: 'production' },
    { input: { url: 'http://127.0.0.1/' } },
  ])
    assert.deepEqual(await post({ ...hook, ...bad }), [403, ''])
  assert.equal(received.length, 0)
  assert.deepEqual(
    await post({
      version: 1,
      connection: 'mock-crm',
      phase: 'server',
      operation: 'submit',
      input: { email: 'not-an-address' },
    }),
    [403, ''],
  )
  await tab.evaluate(() =>
    window.addEventListener('mock-analytics', (e) => {
      window.lastEvent = e.detail
    }),
  )
  await button('Track visit', tab).click()
  await tab.getByText('Visits tracked: 1').waitFor()
  assert.deepEqual(await tab.evaluate(() => window.lastEvent), { event: 'visit' })
  await tab.getByLabel('Test email').fill('reader@example.invalid')
  await button('Add contact', tab).click()
  await tab.getByText('Mock contacts: 1').waitFor()
  await button('Send signup', tab).click()
  await tab.getByText('Delivered to test receiver').waitFor()
  assert.deepEqual(received, [['/events', 'POST', { site: 'open-studio', event: 'signup' }]])
  assert(!(await tab.content()).includes('private-response'))
  await tab.getByText('Delivered to test receiver').scrollIntoViewIfNeeded()
  await shot(tab, 'verified')
  assert.deepEqual(await post(hook), [403, ''])
  await approve(false)
  assert.deepEqual(await post(hook), [403, ''])
  assert.equal(received.length, 2)
  await button('Remove Client analytics').click()
  await button('Bind Client analytics').waitFor()
  assert.deepEqual(
    await post({
      version: 1,
      connection: 'mock-analytics',
      phase: 'client',
      operation: 'track',
      input: { event: 'visit' },
    }),
    [403, ''],
  )
  const logs = previewLogs(fixtureRoot)
  const observed = [...(await Promise.all(responses)), ...messages, logs].join('\n')
  for (const marker of [
    'private-response',
    'PI_DOABLE_TEST_PORT',
    `127.0.0.1:${process.env.PI_DOABLE_TEST_PORT}/events`,
  ])
    assert(!observed.includes(marker))
  await store.unsetRole({ workspace, party: { kind: 'person', person }, caller: by }, ctx)
  assert.deepEqual(await post({ version: 1, operation: 'list' }), [403, ''])
  // Use a separate disposable person so the Participant flow never has Admin powers.
  await store.setRole(
    {
      workspace,
      party: { kind: 'person', person: editor },
      role: 'admin',
      source: by,
      by,
      caller: by,
    },
    ctx,
  )
  await admin.goto(path)
  await button('Edit session draft', admin).click()
  await admin.getByText('Preview integrations', { exact: true }).click()
  await admin.getByText('Admin · Custom test webhook', { exact: true }).click()
  const slug = admin.getByLabel('Public event slug')
  const submit = button('Approve for website', admin)
  await admin.getByRole('link', { name: 'Open draft in new tab' }).waitFor({ timeout: 90000 })
  await button('Bind Client analytics', admin).waitFor()
  for (const event of ['', '1test', 'Trial', 'https://invalid.test']) {
    await slug.fill(event)
    assert(await submit.isDisabled())
  }
  for (const event of ['a', 'a-' + '0'.repeat(30)]) {
    await slug.fill(event)
    assert(await submit.isEnabled())
  }
  await slug.press('a')
  assert.equal((await slug.inputValue()).length, 32)
  console.log(
    'PASS: all three integrations, strict scope and input, no redirects, removal and revocation',
  )
}
