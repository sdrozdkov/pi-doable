import { options } from './session-options.mjs'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { expectForbidden } from './navigation.mjs'
import { interruptRefresh, routeFailures } from './generation-failures.mjs'

async function capture(page, name) {
  if (process.env.REDESIGN_EVIDENCE === '17')
    await page.screenshot({ path: `../evidence/17/${name}.png` })
}

export async function iterate({
  server, ctx, session, call, current, worker, workerAccess, changeRole, original, river, page, tab, info, start, workspace, maker, restart, editorPage, urlFor,
}) {
  await page.keyboard.press('Escape')
  // Record only categories, never URLs, cookies, console text or application data.
  const events = { navigations: 0, vite: 0, errors: 0 }
  tab.on('framenavigated', () => events.navigations++)
  tab.on('console', message => {
    if (message.text().includes('[vite]')) events.vite++
    if (message.type() === 'error') {
      events.errors++
      console.warn('Preview console error', /resource/i.test(message.text()) ? 'resource' : /hydration/i.test(message.text()) ? 'hydration' : 'other')
    }
  })
  tab.on('response', res => {
    if (res.status() >= 400) console.warn('Preview HTTP error', res.status(), res.request().resourceType())
  })
  const state = await call(session, 'resumeSession', { id: original.id, base: original.checkpoint }, worker(session))
  assert.deepEqual(state.input, river)
  assert.deepEqual(state.history.map(row => row.checkpoint), [original.checkpoint])
  console.log('PASS worker resumes exact session composition')
  await page.getByRole('textbox').fill('Change the heading to River Week, stack the hero and add a Visit page with a bus FAQ. Keep the tracks and agenda.')
  const reconnect = process.env.GENERATION === 'reconnect'
  // Recovery can finish before the chat turn. Sample every frame so a short
  // visible status isn't missed, and stop on the new heading: a later idle
  // disconnect must never count as recovery from the edit.
  const notice = reconnect && tab.waitForFunction(() => {
    if (document.body?.innerText.includes('Reconnecting to Preview…')) return 'observed'
    if (document.querySelector('h1')?.innerText.includes('River Week')) return 'missed'
  }, undefined, { timeout: 72000 }).then(handle => handle.jsonValue()).catch(() => 'unavailable')
  const failedDocuments = []
  if (reconnect) tab.on('response', response => {
    if (response.request().resourceType() === 'document' && response.status() >= 400)
      failedDocuments.push(response.status())
  })
  await page.getByRole('button', { name: 'Send', exact: true }).click()
  await page.getByText('Travel edit checked.').waitFor({ timeout: 60000 })
  const edited = await current()
  assert.notEqual(edited.checkpoint, original.checkpoint, 'native edit did not autosave')
  async function expectHeading(heading) {
    try {
      await tab.getByRole('heading', { name: heading }).waitFor({ timeout: 12000 })
    } catch (error) {
      console.error('Open Preview did not update', events, 'overlay', await tab.locator('vite-error-overlay').count(),
        'saved copy updated', (await call(session, 'draft', { id: info.id })).copy.heading === heading,
        'fresh SSR updated', await tab.evaluate(async expected => {
          const reply = await fetch('/', { cache: 'no-store', signal: AbortSignal.timeout(3000) })
          return reply.ok && (await reply.text()).includes(expected)
        }, heading).catch(() => 'unavailable'))
      throw error
    }
  }
  await expectHeading('River Week')
  if (reconnect) {
    assert.deepEqual(failedDocuments, [], 'Preview must not navigate to an error document during recovery')
    assert.equal(await notice, 'observed', 'Preview shows recovery status before heading changes')
    console.log('PASS observed Session renderer interruption during native route edit')
  }
  await tab.getByText('Compare coastal habitats.').waitFor()
  // Vite sends independent copy, route and stylesheet updates.
  await tab.waitForFunction(() => {
    const header = document.querySelector('header')
    return header && getComputedStyle(header).display === 'block'
  }, undefined, { timeout: 12000 })
  await tab.getByRole('link', { name: 'Visit', exact: true }).waitFor()
  await options(page)
  await page.getByText(`Checkpoint ${edited.checkpoint.slice(0, 10)}`, { exact: true }).waitFor()
  await capture(tab, 'edited')
  await capture(page, 'conversation')
  await tab.getByRole('link', { name: 'Visit', exact: true }).click()
  await tab.getByText('By bus').click()
  await tab.getByText('Take the blue line.').waitFor()
  // Native details can open before React finishes hydrating the route.
  // Do not delay the click or hide its warning; verify it stays open.
  await tab.waitForLoadState('networkidle')
  assert.ok(await tab.getByText('Take the blue line.').isVisible())
  await capture(tab, 'visit')
  assert.equal((await call(session, 'draft', { id: info.id })).copy.heading, 'River Week')
  console.log('PASS second sender edits in native chat and authenticated Preview refreshes')
  const { id } = info
  const resume = base => call(session, 'resumeSession', { id, base }, worker(session))
  const revise = change => call(session, 'reviseSession', change, worker(session))
  const saved = await resume(edited.checkpoint)
  if (process.env.GENERATION === 'reconnect') {
    const { readdirSync } = await import('node:fs')
    const { execFileSync } = await import('node:child_process')
    const projects = readdirSync(process.env.PI_DOABLE_REPO + '.runners')
    assert.equal(projects.length, 1)
    assert.match(projects[0], /^draft-[a-f0-9]{20}$/)
    const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8', timeout: 5000 }).trim()
    const containers = (project, ...filters) => docker('ps', '-aq', '--filter',
      'label=com.docker.compose.project=' + project, ...filters)
    const renderer = containers(projects[0], '--filter', 'label=com.docker.compose.service=site')
    assert.match(renderer, /^[a-f0-9]+$/)
    // The relay can return 502 while Vite is restarting, including on
    // the request that terminates it. Assert the renderer state, not its reply.
    const status = () => docker('inspect', '-f', '{{.RestartCount}} {{.State.Status}}', renderer)
    for (let i = 0; i < 24 && status() !== '2 exited'; i++) {
      await tab.evaluate(async () => {
        await fetch('/fixture-exit', { cache: 'no-store', signal: AbortSignal.timeout(1000) }).catch(() => {})
      })
      await delay(500)
    }
    assert.equal(status(), '2 exited')
    await page.getByRole('button', { name: 'Resume session draft preview', exact: true }).click()
    const link = page.getByRole('link', { name: 'Open session draft in new tab', exact: true })
    await link.waitFor({ timeout: 90000 })
    assert.equal(containers(projects[0]), '')
    await expectForbidden(tab, tab.url(), () => tab.reload())
    const [fresh] = await Promise.all([page.context().waitForEvent('page'), link.click()])
    await fresh.getByRole('heading', { name: 'River Week' }).waitFor()
    await fresh.getByRole('link', { name: 'Visit', exact: true }).waitFor()
    const [replacement] = readdirSync(process.env.PI_DOABLE_REPO + '.runners')
    assert.match(replacement, /^draft-[a-f0-9]{20}$/)
    assert.ok(containers(replacement))
    console.log('PASS reopen after exhausted restarts retires old grant and serves saved route edit')
    const prior = fresh.url()
    await delay(43000)
    await expectForbidden(fresh, prior, () => fresh.goto(prior))
    assert.equal((await current()).checkpoint, edited.checkpoint)
    for (let check = 0; check < 10 && containers(replacement); check++) await delay(500)
    assert.equal(containers(replacement), '')
    console.log('PASS recovered Preview expires after idle with checkpoint intact and no remaining containers')
    return
  }
  if (process.env.GENERATION === 'stress') {
    await tab.getByRole('link', { name: 'Home' }).click()
    let latest = edited
    for (let n = 0; n < 6; n++) {
      const input = n % 2 ? saved.input : river
      latest = await revise({ id, base: latest.checkpoint, request: 'repeat-' + n, summary: 'Change routes', input })
      await expectHeading(input.heading)
      if (n % 2) {
        await tab.getByRole('link', { name: 'Visit' }).click()
        await tab.getByText('By bus').click()
        await tab.getByText('Take the blue line.').waitFor()
        await tab.waitForLoadState('networkidle')
        assert.ok(await tab.getByText('Take the blue line.').isVisible())
        await tab.getByRole('link', { name: 'Home' }).click()
      }
      console.log('PASS route change', n + 1, events)
    }
    return
  }
  const next = { id, base: edited.checkpoint, request: 'heading', summary: 'Rename heading',
    input: { ...saved.input, heading: 'Water Week' } }
  const race = await Promise.allSettled([revise(next), revise({ ...next, request: 'rival' })])
  assert.equal(race.filter(r => r.status === 'fulfilled').length, 1)
  const winner = race.find(r => r.status === 'fulfilled').value
  assert.equal(winner.actor, session)
  assert.deepEqual(await revise({ ...next, request: winner.request }), winner)
  await assert.rejects(revise({ ...next, request: winner.request, input: river }))
  await assert.rejects(resume(edited.checkpoint))
  assert.equal((await resume(winner.checkpoint)).history.length, 3)
  console.log('PASS concurrent edits and idempotent replay')
  const priorUrl = tab.url()
  await tab.close()
  await delay(43000)
  const retired = await page.context().newPage()
  await expectForbidden(retired, priorUrl, () => retired.goto(priorUrl))
  await retired.close()
  assert.equal((await current()).checkpoint, winner.checkpoint)
  console.log('PASS idle Preview expires without losing checkpoint')
  await page.goto('about:blank')
  await restart()
  await editorPage.goto(urlFor(session))
  await options(editorPage)
  const restore = { id, request: 'bring-back', base: winner.checkpoint, restore: original.checkpoint }
  const restoreFirst = () => call(session, 'restoreSession', restore, worker(session))
  await editorPage.getByRole('textbox').fill('Restore the first checkpoint in this session. Keep the later versions. Do not share.')
  await editorPage.getByRole('button', { name: 'Send', exact: true }).click()
  await editorPage.getByText('Restore checked.').waitFor({ timeout: 60000 })
  assert.notEqual((await current()).checkpoint, winner.checkpoint, 'native restore did not save')
  const recovered = await restoreFirst()
  assert.deepEqual(await restoreFirst(), recovered)
  assert.notEqual(recovered.checkpoint, original.checkpoint)
  const restored = await resume(recovered.checkpoint)
  assert.deepEqual(restored.input, river)
  assert.deepEqual(restored.history.map(r => r.checkpoint), [original.checkpoint, edited.checkpoint, winner.checkpoint, recovered.checkpoint])
  assert.equal((await call(session, 'draft', { id }, maker)).copy.heading, river.heading)
  await editorPage.getByText(`Checkpoint ${recovered.checkpoint.slice(0, 10)}`, { exact: true }).waitFor({ timeout: 5000 })
  await capture(editorPage, 'restore-request')
  await editorPage.getByRole('button', { name: 'Preview session draft', exact: true }).click()
  const link = editorPage.getByRole('link', { name: 'Open session draft in new tab', exact: true })
  await link.waitFor({ timeout: 90000 })
  const [preview] = await Promise.all([editorPage.context().waitForEvent('page'), link.click()])
  await preview.getByRole('heading', { name: 'River Assembly' }).waitFor()
  assert.equal(await preview.getByRole('link', { name: 'Visit' }).count(), 0)
  assert.deepEqual(await call(workspace, 'find', { query: '' }), [])
  console.log('PASS explicit restore on another browser after restart; later history retained')
  await preview.waitForLoadState('networkidle')
  await capture(preview, 'restored')
  const repair = input => revise({ ...next, request: 'repair', base: recovered.checkpoint, input })
  await routeFailures(repair, river)
  const broken = { ...river, pages: [] }
  await assert.rejects(repair(broken), /repair limit/i)
  await assert.rejects(repair(river), /repair limit/i)
  const after = await resume(recovered.checkpoint)
  assert.deepEqual(after.history, restored.history)
  assert.deepEqual(after.failed.input, broken)
  assert.equal(after.failed.request, 'repair')
  await preview.reload()
  await preview.getByRole('heading', { name: 'River Assembly' }).waitFor()
  await preview.waitForLoadState('networkidle')
  await capture(preview, 'after-failure')
  console.log('PASS repair exhaustion retains failed input separately and leaves last working Preview')
  const binding = { id, connection: 'mock-analytics', enabled: true }
  const parallel = await start()
  await call(parallel, 'generate', { ...river, heading: 'Personal River' })
  const personal = await call(parallel, 'sessionInfo')
  const privateDraft = await call(parallel, 'draft', { id: personal.id })
  const base = recovered.checkpoint
  const update = { id, base, request: 'integrate', summary: 'Show approved Preview tests',
    input: { ...river, previewTests: true } }
  await assert.rejects(call(session, 'bindPreview', binding, worker(session)))
  await assert.rejects(call(session, 'previewDraft', { id }, worker(session)))
  await assert.rejects(call(session, 'shareFirst', { id, checkpoint: base }, worker(session)))
  await assert.rejects(call(session, 'publish', { id, target: 'staging', candidate: base }, worker(session)))
  await assert.rejects(call(session, 'resumeSession', { id, base }, worker(parallel)))
  await assert.rejects(call(parallel, 'resumeSession', { id: personal.id, base: personal.checkpoint }, worker(parallel)))
  await assert.rejects(call(parallel, 'reviseSession', update, worker(session)))
  await assert.rejects(call(session, 'reviseSession', update, worker(parallel)))
  await assert.rejects(revise({ ...update, id: personal.id }))
  await assert.rejects(call(session, 'restoreSession', { ...restore, base, restore: personal.checkpoint }, worker(session)))
  await workerAccess(session, false)
  await assert.rejects(resume(base))
  await assert.rejects(revise(update))
  await assert.rejects(restoreFirst())
  await workerAccess(session, true)
  assert.deepEqual(await resume(base), after)
  console.log('PASS parallel session, worker revocation and protected operation denial')
  const bound = await call(session, 'bindPreview', binding)
  assert.deepEqual(bound.bound, ['mock-analytics'])
  await interruptRefresh(() => revise(update))
  const savedUpdate = (await current()).checkpoint
  const beforeShare = await resume(savedUpdate)
  const integrated = beforeShare.history.at(-1)
  assert.equal(integrated.base, base)
  assert.equal(beforeShare.history.length, 5)
  assert.deepEqual(await call(parallel, 'draft', { id: personal.id }), privateDraft)
  assert.deepEqual(await call(workspace, 'find', { query: '' }), [])
  await call(session, 'shareFirst', { id, checkpoint: savedUpdate })
  const sharedBase = (await current()).sharedBase
  const trackVisit = preview.getByRole('button', { name: 'Track visit' })
  assert.equal(await trackVisit.count(), 0)
  await editorPage.getByRole('textbox').fill('Retry only the saved Preview refresh with the identical request.')
  await editorPage.getByRole('button', { name: 'Send', exact: true }).click()
  await editorPage.getByText('Recovery checked.').waitFor({ timeout: 30000 })
  const { conversation } = await import('./edit-session.mjs')
  const transcript = await conversation({ session, worker, server, ctx, maker })
  assert.ok(transcript.includes(`Shared replay refreshed: ${savedUpdate}`), 'Expected historical receipt without Edit or Preview failure')
  await trackVisit.click({ timeout: 12000 })
  await preview.getByText('Visits tracked: 1').waitFor()
  assert.deepEqual((await resume(sharedBase)).history, beforeShare.history)
  assert.deepEqual(await call(session, 'connections', { id, sessionDraft: true }), bound)
  console.log('PASS worker replay after initial share updates original authenticated tab without duplicating edit')
  await call(workspace, 'renameWebsite', { id, version: '', name: 'Water Forum' }, maker)
  const advance = () => revise({ ...update, request: 'autumn', base: sharedBase,
    input: { ...update.input, heading: 'Autumn' } })
  await interruptRefresh(advance)
  const savedHead = (await current()).checkpoint
  const postShare = await advance()
  assert.equal(postShare.base, sharedBase)
  assert.equal(postShare.checkpoint, savedHead)
  assert.equal((await resume(savedHead)).history.length, 6)
  await preview.getByRole('heading', { name: 'Autumn' }).waitFor({ timeout: 12000 })
  console.log('PASS same-request replay repairs interrupted refresh in authenticated Preview with one checkpoint')
  const track = preview.getByRole('button', { name: 'Track visit' })
  await track.click()
  await preview.getByText(/^Visits tracked: [12]$/).waitFor()
  const shared = await call(workspace, 'review', { id })
  const releases = await call(workspace, 'releases', { id, target: 'staging' })
  const sibling = await call(workspace, 'startSession', { id }, maker)
  const mine = await call(sibling, 'draft', { id })
  const personalCopy = await call(sibling, 'saveDraft', { id, version: mine.version, copy: { ...mine.copy, heading: 'Personal notebook' } })
  const other = method => input => call(sibling, method, input, worker(sibling))
  const fromShared = await other('sessionInfo')()
  assert.ok(fromShared.sharedBase, 'generated shared revision available as chat base')
  const snapshot = await other('resumeSession')({ id, base: fromShared.sharedBase })
  assert.equal(snapshot.input.heading, 'River Assembly')
  assert.deepEqual(snapshot.history, [])
  const edit = { ...next, base: fromShared.sharedBase, input: { ...snapshot.input, heading: 'River Summer' } }
  const fork = await other('reviseSession')(edit)
  assert.equal(fork.actor, sibling)
  assert.deepEqual((await other('resumeSession')({ id, base: fork.checkpoint })).history, [fork])
  await assert.rejects(resume(fork.checkpoint))
  await assert.rejects(other('reviseSession')({ ...edit, base: integrated.checkpoint }))
  await assert.rejects(call(sibling, 'shareFirst', { id, checkpoint: fork.checkpoint }))
  assert.deepEqual(await call(sibling, 'draft', { id }), personalCopy)
  assert.equal((await call(sibling, 'draft', { id, sessionDraft: true })).copy.heading, 'River Summer')
  assert.deepEqual(await call(workspace, 'review', { id }), shared)
  assert.deepEqual(await call(workspace, 'releases', { id, target: 'staging' }), releases)
  console.log('PASS generated Shared revision start, same-session Personal draft, Shared revision and releases unchanged')
  await changeRole('viewer')
  assert.deepEqual(await call(session, 'sessionInfo'), { project: workspace, creating: false, id, name: 'Water Forum' })
  await assert.rejects(call(session, 'connections', { id, sessionDraft: true }))
  await changeRole('participant')
  console.log('PASS Viewer retains shared navigation without Session details or bindings')
  await options(editorPage)
  await editorPage.getByRole('button', { name: 'Preview session draft', exact: true }).waitFor()
  await editorPage.getByRole('button', { name: `Website: Water Forum · ${id}` }).click()
  await editorPage.getByRole('button', { name: 'Edit personal draft', exact: true }).waitFor()
  console.log('PASS renamed shared Website opens alongside Session Preview after chat edit')
  const mineBound = await call(session, 'bindPreview', binding, maker)
  assert.deepEqual(await call(session, 'connections', { id, sessionDraft: true }), bound)
  await (await import('./session-bindings.mjs')).removeSessionBinding(editorPage)
  await track.click()
  await preview.getByText(/Test failed. Check bindings/).waitFor()
  assert.deepEqual(await call(session, 'connections', { id }, maker), mineBound)
  console.log('PASS Session revocation after sharing blocks already-open Preview without changing Personal binding')
  await preview.close()
}
