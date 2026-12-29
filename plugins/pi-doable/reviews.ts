import { arr, invalid } from '@earendil-works/pi-roam/v1'
import { memberEmail } from './git.ts'
import { git, listWebsites } from './catalog.ts'
import { Catalog, Feedback, messages } from './contract.ts'
import { websites } from './plugin.ts'

export const FeedbackLog = websites.thingValue(Catalog, 'feedback', {
  version: 1,
  schema: arr(Feedback),
  empty: [],
})

export function reviewFailed() {
  return invalid('args', 'Review unavailable', { message: messages.message('reviewFailed') })
}

export async function reviewRevision(repo: string, id: string) {
  const revision = await git(repo, ['rev-parse', 'HEAD'])
  if (!(await listWebsites(repo, revision)).some((website) => website.id === id)) throw reviewFailed()
  return revision
}

// Use the same validated snapshot as feedback. Never expose draft parents,
// free-form commit messages or external Git authors' names and addresses.
export async function sharedHistory(repo: string, revision: string, id: string) {
  const log = await git(repo, [
    'log',
    '--first-parent',
    '-50',
    '--format=%H %cI %ae %an',
    revision,
    '--',
    `sites/${id}/`,
  ])
  return log
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [revision, at, email, author, extra] = line.split(' ')
      const attributed = email === memberEmail && !extra && /^[a-z0-9_-]{1,128}$/i.test(author)
      return { revision, at, ...(attributed && { actor: author }) }
    })
}
