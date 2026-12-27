import { arr, invalid } from '@earendil-works/pi-roam/v1'
import { git, listSites } from './catalog.ts'
import { Catalog, Feedback, messages } from './contract.ts'
import { sites } from './plugin.ts'

export const FeedbackLog = sites.thingValue(Catalog, 'feedback', {
  version: 1,
  schema: arr(Feedback),
  empty: [],
})

export function reviewFailed() {
  return invalid('args', 'Review unavailable', { message: messages.message('reviewFailed') })
}

export async function reviewRevision(repo: string, id: string) {
  const revision = await git(repo, ['rev-parse', 'HEAD'])
  if (!(await listSites(repo, revision)).some((site) => site.id === id)) throw reviewFailed()
  return revision
}
