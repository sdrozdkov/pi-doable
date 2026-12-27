import { useEffect, useState } from 'react'
import type { Static } from '@earendil-works/pi-roam/v1'
import { ErrorLine, type ThingViewProps, useAction } from '@earendil-works/pi-roam/v1/web'
import type { Catalog, Release, Ticket } from './contract.ts'
import styles from './catalog.module.css'

type Props = Pick<ThingViewProps<typeof Catalog>, 'held'> & { id: string }
export function StagingLink({ held, id }: Props) {
  const [ticket, setTicket] = useState<Static<typeof Ticket>>()
  const action = useAction(held)
  useEffect(() => {
    if (!ticket) return
    const timeout = setTimeout(() => setTicket(undefined), 25000)
    return () => clearTimeout(timeout)
  }, [ticket])
  if (!held.can.launchSite) return null
  return (
    <div className={styles.draft}>
      {ticket ? (
        <a
          href={`${ticket.origin}/_preview/launch#${ticket.code}`}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => setTimeout(() => setTicket(undefined), 0)}
        >
          Open staging in new tab
        </a>
      ) : (
        <button
          disabled={action.pending}
          onClick={async () => {
            const issued = await action.run((c) => held.can.launchSite!.openStaging({ id }, c))
            if (issued.kind === 'done') setTicket(issued.value)
          }}
        >
          Prepare staging
        </button>
      )}
      {action.error && (
        <p role="alert">Staging unavailable. Check for a healthy release and project access.</p>
      )}
    </div>
  )
}
export function Publish({ held, id, disabled }: Props & { disabled: boolean }) {
  const action = useAction(held)
  const [result, set] = useState<Static<typeof Release>>()
  const tick = held.can.publishStage
  const ready = result?.state === 'ready'
  const [target, choose] = useState('')
  if (!tick) return null
  async function run() {
    const response = await action.run((c) =>
      ready
        ? tick!.publish({ id, target, candidate: result.candidate }, c)
        : tick!.checkRelease({ id, target }, c),
    )
    set(response.kind === 'done' ? response.value : undefined)
  }
  return (
    <section className={styles.draft}>
      <strong>Publish saved draft</strong>
      <label>
        Target
        <select
          value={target}
          disabled={action.pending}
          onChange={(event) => {
            choose(event.target.value)
            set(undefined)
          }}
        >
          <option value="">Select target…</option>
          <option value="staging">Staging · local</option>
        </select>
      </label>
      {result && (
        <>
          {result.shared && <p>Shared at check · {result.shared.slice(0, 10)}</p>}
          {result.candidate && (
            <div>
              <small>{result.state === 'live' ? 'Released revision' : 'Candidate'}</small>
              <div>
                <code>{result.candidate}</code>
              </div>
            </div>
          )}
          {result.artifact && (
            <details>
              <summary>Image · {result.artifact.slice(7, 19)}</summary>
              <code>{result.artifact}</code>
            </details>
          )}
          {result.checks.length > 0 && <p>{result.checks.map((name) => '✓ ' + name).join('  ')}</p>}
          {ready && <p>Confirm to merge into shared and replace staging after a health check.</p>}
        </>
      )}
      <p role="status">
        {action.pending
          ? ready
            ? 'Merging and health-checking…'
            : 'Merging, building and checking links…'
          : result?.message}
      </p>
      <button
        type="button"
        className={styles.primary}
        disabled={!target || action.pending || disabled}
        onClick={run}
      >
        {ready ? 'Confirm publish' : 'Check release'}
      </button>
      <ErrorLine text={action.error} />
    </section>
  )
}
