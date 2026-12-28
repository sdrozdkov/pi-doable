// Disposable, pre-existing shared revisions. Never imported by the plugin.
import type { PersonId, Static } from '@earendil-works/pi-roam/v1'
import type { Brief } from '../contract.ts'
import { scaffold } from '../catalog.ts'
import { commitTree } from '../git.ts'

export function seedWebsite(repo: string, person: PersonId, brief: Static<typeof Brief>) {
  return scaffold(repo, brief, async (card, tree, base, run) => {
    const sha = await run(...commitTree(person), tree, '-p', base, '-m', `Fixture ${card.id}`)
    await run('update-ref', 'HEAD', sha, base)
    return card
  })
}
