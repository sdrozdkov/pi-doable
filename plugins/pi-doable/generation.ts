import { cp, stat, mkdir, mkdtemp, rm, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { stageWorkspace } from './workspace.ts'
import type { PersonId, WorkspaceId, Static } from '@earendil-works/pi-roam/v1'
import type { Generation, RevisionInput } from './contract.ts'
import { identifier, scaffold, git, listWebsites } from './catalog.ts'
import { draftLocation, firstRequest } from './drafts.ts'
import { commitTree } from './git.ts'
import { SourceFailure, writeWebsite, routePaths } from './website-source.ts'

export async function generate(repo: string, session: WorkspaceId, person: PersonId | null, input: Static<typeof Generation>, reserved: Set<string>, check: (tree: string, paths: string[]) => Promise<void>) {
  const name = input.name ?? input.heading
  const brief = { name, goal: input.description, cta: input.cta, brand: input.brand, designSystem: input.designSystem }
  const stem = identifier(brief) || 'website'
  for (const path of (await git(repo, ['ls-tree', '--name-only', 'HEAD', 'sites/'])).split('\n'))
    reserved.add(path.slice('sites/'.length))
  let id = stem
  for (let n = 2; reserved.has(id); n++) {
    const suffix = `-${n}`
    id = stem.slice(0, 48 - suffix.length).replace(/-$/, '') + suffix
  }
  return scaffold(repo, { ...brief, id }, async ({ id }, tree, base, run) => {
    // The creation lock and Pi binding check exclude saved drafts. Replacing
    // this draft's pending ref also reconciles a retry with a different ID.
    const request = firstRequest(repo, session, person)
    const site = await run('rev-parse', `${tree}:sites/${id}`)
    await check(site, routePaths(input))
    const checkpoint = await run(...commitTree(person ?? { session }), tree, '-p', base, '-m', `First draft of ${id} (${request})`)
    await run('update-ref', `refs/doable/first/${request}`, checkpoint)
    return { id, checkpoint, base, request, assumptions: input.assumptions }
  }, async (src, brand) => {
    await writeWebsite(src, { ...input, brand })
  })
}

export async function withIndex<T>(repo: string, prefix: string,
  stage: (run: (...args: string[]) => Promise<string>, root: string) => Promise<T>) {
  const root = await mkdtemp(join(tmpdir(), prefix))
  try {
    const run = (...args: string[]) => git(repo, args, { GIT_INDEX_FILE: join(root, 'index'), GIT_WORK_TREE: root })
    return await stage(run, root)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

// Never stage the mutable worktree. Confirm only the checked site's tree;
// preserve intervening websites and rebuild their workspace importer list.
export async function shareFirst(repo: string, session: WorkspaceId, person: PersonId,
  id: string, checkpoint: string, sessionDraft: boolean, authorize: () => Promise<void>) {
  const ref = `refs/doable/first/${firstRequest(repo, session, sessionDraft ? null : person)}`
  const saved = await git(repo, ['for-each-ref', '--format=%(objectname)', ref])
  // Before request-scoped recovery, bound drafts used the website-specific key.
  const current = saved || (!sessionDraft && await git(repo, [
    'rev-parse', `refs/doable/first/${draftLocation(repo, session, person, id).key}`,
  ]))
  if (current !== checkpoint && (!sessionDraft || await git(repo, [
    'for-each-ref', '--format=%(objectname)', `${ref}-edit/${checkpoint}`,
  ]) !== checkpoint)) throw Error('Checkpoint changed')
  const base = await git(repo, ['rev-parse', 'HEAD'])
  const path = `sites/${id}`
  if (await git(repo, ['ls-tree', base, path])) {
    // Recovery if Git completed but the Pi association update was interrupted.
    await git(repo, ['merge-base', '--is-ancestor', checkpoint, base])
    return
  }
  return withIndex(repo, 'share-first-', async (run, root) => {
    await mkdir(join(root, path), { recursive: true })
    await run('read-tree', base)
    await stageWorkspace(run, base, root, process.env.PI_DOABLE_STARTER!, path, checkpoint)
    await run('read-tree', `--prefix=${path}/`, `${checkpoint}:${path}`)
    const tree = await run('write-tree')
    if (!(await listWebsites(repo, tree)).some(site => site.id === id)) throw Error('Invalid website')
    const shared = await run(...commitTree(person), tree, '-p', base, '-p', checkpoint, '-m', `Share ${id}`)
    await authorize()
    await run('update-ref', 'HEAD', shared, base)
  })
}

// A retained checkpoint can predate other Websites and workspace changes.
export async function restoreSite(repo: string, id: string, base: string, checkpoint: string) {
  return withIndex(repo, 'restore-', async (run) => {
    await run('read-tree', base)
    await run('restore', '--staged', `--source=${checkpoint}`, '--', `sites/${id}`)
    return await run('write-tree')
  })
}

// Recompose only generated files in a disposable index. Retain the exact
// manifest, pin, package snapshots and workspace of the parent checkpoint.
export async function stageRevision(repo: string, id: string, base: string, input: Static<typeof RevisionInput>) {
  return withIndex(repo, 'iterate-', async (run, root) => {
    const path = `sites/${id}/src`
    const src = join(root, path)
    const site = (await listWebsites(repo, base)).find(s => s.id === id)
    if (!site) throw Error('Unknown site')
    // Existing checkpoints have no App.tsx. Retain their original code and
    // update only known copy blobs; never regenerate the previous template.
    if (!input.source) {
      await run('read-tree', base)
      const update = async (name: string, patch: object) => {
        const file = `${path}/${name}.en.json`
        const existing = JSON.parse(await run('show', `${base}:${file}`))
        const next = JSON.stringify({ ...existing, ...patch }, null, 2)
        if (next === JSON.stringify(existing, null, 2)) return
        await mkdir(dirname(join(root, file)), { recursive: true })
        await writeFile(join(root, file), next + '\n')
        await run('add', '--', file)
      }
      const { heading, description, cta } = input
      await update('hero', { heading, description, cta })
      if (input.signup) await update('signup', input.signup)
      for (const page of [{ slug: 'index', sections: input.home ?? [] }, ...input.pages]) {
        for (const { id, heading, items } of page.sections) {
          if (![id, page.slug].every(s => /^[a-z][a-z0-9-]*$/.test(s))) throw new SourceFailure('Unsupported legacy key.')
          await update(`copy/${page.slug}/${id}`, { heading, items })
        }
      }
      return run('write-tree')
    }
    await cp(join(process.env.PI_DOABLE_STARTER!, 'src'), src, { recursive: true })
    await writeWebsite(src, { ...input, brand: site.brand })
    // Personal brand and audience copy are outside the chat vocabulary.
    // Recomposition must not reset these independently applied fields.
    const prior = JSON.parse(await run('show', `${base}:${path}/hero.en.json`))
    const file = join(src, 'hero.en.json')
    const next = JSON.parse(await readFile(file, 'utf8'))
    await writeFile(file, JSON.stringify({ ...next, brand: prior.brand, audience: prior.audience }, null, 2) + '\n')
    await run('read-tree', base)
    const files = ['routes', 'App.tsx', 'content.en.json', 'hero.en.json', 'copy', 'styles.css', 'signup.en.json', 'navigation.en.json']
    // Older checkpoints lack this optional starter module. Install it only
    // on opt-in; never overwrite a site's existing implementation.
    if (/["']\.\/model-viewer(?:\.tsx)?["']/.test(input.source.app) &&
        !await run('ls-tree', base, `${path}/model-viewer.tsx`)) files.push('model-viewer.tsx')
    for (const file of files) {
      const entry = `${path}/${file}`
      if (await run('ls-tree', base, entry) || await stat(join(src, file)).catch(() => false))
        await run('add', '-A', '--', entry)
    }
    await run('add', '--', `sites/${id}/DESIGN.md`)
    return await run('write-tree')
  })
}
