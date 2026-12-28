import { useLeaveGuard } from './leave-guard.ts'
import { useEffect, useState } from 'react'
import type { Static } from '@earendil-works/pi-roam/v1'
import { ErrorLine, type ThingViewProps, useAction } from '@earendil-works/pi-roam/v1/web'
import type { Catalog, Review, Ticket } from './contract.ts'
import styles from './catalog.module.css'

type Props = Pick<ThingViewProps<typeof Catalog>, 'held'> & {
  id: string
  active: boolean
  requested: boolean
  pinned: string | undefined
  pin: (revision: string) => void
  prepared: Static<typeof Ticket> | undefined
}

export function ReviewPanel({ active, requested, held, id, prepared, pinned, pin }: Props) {
  const review = held.can.reviewSite
  const resolve = held.can.resolveFeedback
  const action = useAction(held)
  const [snapshot, setSnapshot] = useState<Static<typeof Review>>()
  const [text, setText] = useState('')
  useLeaveGuard('comment', !!text)
  async function load() {
    if (!review) return
    const result = await action.run((ctx) => review.review({ id }, ctx))
    if (result.kind === 'done') setSnapshot(result.value)
  }
  useEffect(() => {
    if (!active) setSnapshot(undefined)
    else if (requested || text) void load()
  }, [active, requested])
  // Keep the actual preview commit after the one-use link disappears. Never
  // silently attach a comment composed on one commit to a later revision.
  useEffect(() => {
    if (!prepared?.revision) return
    if (!text) pin(prepared.revision)
    void load()
  }, [prepared])
  if (!active || !review) return null
  const revision = pinned ?? snapshot?.revision
  const stale = revision !== snapshot?.revision
  return (
    <section className={styles.review} aria-label="Shared review">
      {!snapshot || !revision ? (
        <button disabled={action.pending} onClick={load}>
          Review comments
        </button>
      ) : (
        <>
          <div className={styles.row}>
            <strong>Shared review</strong>
            <code title={revision}>{revision.slice(0, 12)}</code>
          </div>
          <details aria-label="Shared revision history">
            <summary>Website versions · Shared revision history</summary>
            <small>Latest 50 changes to this website</small>
            {snapshot.history.map(({ revision, actor, at }) => (
              <div className={styles.note} key={revision}>
                <div className={styles.row}>
                  <code title={revision}>{revision.slice(0, 12)}</code>
                  <time dateTime={at}>{new Date(at).toLocaleString()}</time>
                </div>
                Actor: <span>{actor ?? 'Not recorded'}</span>
              </div>
            ))}
          </details>
          {stale && (
            <>
              <p role="alert">
                The shared revision changed. Check the latest preview before moving your comment to{' '}
                {snapshot.revision.slice(0, 12)}.
              </p>
              <button disabled={action.pending} onClick={() => pin(snapshot.revision)}>
                Use current revision
              </button>
            </>
          )}
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              const result = await action.run((ctx) => review.comment({ id, revision, text }, ctx))
              if (result.kind === 'done') {
                setText('')
                await load()
              }
            }}
          >
            <label>
              Comment
              <textarea
                disabled={action.pending}
                required
                maxLength={1500}
                value={text}
                placeholder="Share feedback with the project"
                onChange={(e) => {
                  if (!pinned) pin(revision)
                  setText(e.target.value)
                }}
              />
            </label>
            <div className={styles.row}>
              <button className={styles.primary} disabled={action.pending || !text.trim() || stale}>
                Post comment
              </button>
              <button type="button" disabled={action.pending} onClick={load}>
                Refresh comments
              </button>
            </div>
          </form>
          {!snapshot.comments.length && <p>No comments yet.</p>}
          {snapshot.comments.map((note) => (
            <div className={styles.note} key={note.key}>
              <div className={styles.row}>
                <b title={note.author}>{note.name}</b>
                <time dateTime={note.at}>{new Date(note.at).toLocaleString()}</time>
              </div>
              <div>{note.text}</div>
              <div className={styles.row}>
                <code title={note.revision}>
                  {note.revision === revision ? 'This revision' : note.revision.slice(0, 12)}
                </code>
                {note.resolved ? (
                  <strong>Resolved</strong>
                ) : resolve ? (
                  <button
                    disabled={action.pending}
                    onClick={async () => {
                      const result = await action.run((ctx) =>
                        resolve.resolveComment({ id, revision: note.revision, key: note.key }, ctx),
                      )
                      if (result.kind === 'done') await load()
                    }}
                  >
                    Resolve
                  </button>
                ) : (
                  <strong>Open</strong>
                )}
              </div>
            </div>
          ))}
          <button onClick={() => setSnapshot(undefined)}>Hide comments</button>
        </>
      )}
      <ErrorLine text={action.error} />
    </section>
  )
}
