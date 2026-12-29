import { useEffect, useState } from 'react'
import type { Static } from '@earendil-works/pi-roam/v1'
import { ErrorLine, type ThingViewProps, useAction } from '@earendil-works/pi-roam/v1/web'
import type { Catalog, Release, ReleaseHistory, Ticket } from './contract.ts'
import styles from './catalog.module.css'

type Props = Pick<ThingViewProps<typeof Catalog>, 'held'> & { id: string }
const reveal = (node: HTMLElement | null) => node?.scrollIntoView({ block: 'nearest' })

function TargetStatus({ status }: { status: Static<typeof ReleaseHistory>['status'] }) {
  if (status.state === 'unsupported')
    return <p role="alert">Reconciliation unsupported. Pending switches cannot be verified.</p>
  if (status.state === 'unknown') return <p role="status">Route unknown. Refresh to check again.</p>
  if (status.state === 'absent') return <p>No current route.</p>
  return (
    <div className={styles.note}>
      {status.mismatch && (
        <strong role="alert">Live route mismatch: no matching release receipt.</strong>
      )}
      <div>Observed route: {status.revision ?? 'Revision unavailable'}</div>
      <div>Observed image: {status.artifact ?? 'Digest unavailable'}</div>
      <small>Health: {status.health}</small>
    </div>
  )
}

export function DeploymentLink({
  held, id, target, enabled,
}: Props & { target: 'production' | 'staging'; enabled: boolean }) {
  const [history, setHistory] = useState<Static<typeof ReleaseHistory>>()
  const [review, setReview] = useState<Static<typeof Release>>()
  const canPublish = enabled && held.can.publishStage && (target === 'staging' || held.can.publishProduction)
  const name = target === 'production' ? 'Production' : 'Staging'
  const [ticket, setTicket] = useState<Static<typeof Ticket>>()
  const action = useAction(held)
  async function refresh() {
    setReview(undefined)
    const result = await action.run((c) => held.can.launchSite!.releaseHistory({ id, target }, c))
    setHistory(result.kind === 'done' ? result.value : undefined)
  }
  async function restore(source: string, request?: string) {
    const result = await action.run((c) =>
      held.can.publishStage!.redeploy({ id, target, source, request }, c),
    )
    if (result.kind !== 'done') return
    if (request) {
      setTicket(undefined)
      await refresh()
    }
    setReview(result.value)
  }
  useEffect(() => {
    if (!ticket) return
    const timeout = setTimeout(() => setTicket(undefined), 25000)
    return () => clearTimeout(timeout)
  }, [ticket])
  if (!held.can.launchSite) return null
  return (
    <div className={styles.draft}>
      <div className={styles.row}>
        {!enabled ? <small>Deployment disabled</small> : ticket ? (
          <a
            href={`${ticket.origin}/_preview/launch#${ticket.code}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setTimeout(() => setTicket(undefined), 0)}
          >
            Open {target} in new tab
          </a>
        ) : (
          <button
            disabled={action.pending}
            onClick={async () => {
              const issued = await action.run((c) =>
                target === 'staging'
                  ? held.can.launchSite!.openStaging({ id }, c)
                  : held.can.launchSite!.openProduction({ id }, c),
              )
              if (issued.kind === 'done') setTicket(issued.value)
            }}
          >
            Prepare {target}
          </button>
        )}
        <button disabled={action.pending} onClick={refresh}>
          {name} releases
        </button>
      </div>
      {history && (
        <>
          <div className={styles.row}>
            <strong>{name} · local Compose</strong>
            <button
              disabled={action.pending}
              onClick={() => {
                setHistory(undefined)
                setReview(undefined)
              }}
            >
              Hide
            </button>
          </div>
          <TargetStatus status={history.status} />
          {!history.rows.length && <p>No releases recorded.</p>}
          {review && review.state !== 'ready' && (
            <p role="status" ref={reveal}>
              {review.message}
            </p>
          )}
          {history.rows.map(({ actor, at, result, routed }) => (
            <div key={result.request} className={styles.note}>
              <div className={styles.row}>
                <strong>
                  {result.action === 'rollback'
                    ? 'Rollback'
                    : result.action === 'retry'
                      ? 'Retry'
                      : 'Publish'}{' '}
                  ·{' '}
                  {result.state === 'live'
                    ? 'Successful release'
                    : result.state === 'promoting'
                      ? 'Awaiting verification'
                      : 'Failed attempt'}
                </strong>
                {routed && <small>Current route</small>}
              </div>
              <p>{result.message}</p>
              <p>
                {new Date(at).toLocaleString()} · Actor <span>{actor}</span>
              </p>
              <small>Revision</small>
              <div>
                <code>{result.candidate}</code>
              </div>
              <small>Image</small>
              <div>
                <code>{result.artifact}</code>
              </div>
              <p>{result.checks.map((name) => '✓ ' + name).join('  ')}</p>
              <small>Request · {result.request}</small>
              {result.source && (
                <div>
                  <small>From · {result.source}</small>
                </div>
              )}
              {canPublish &&
                !routed &&
                (result.state === 'live' || (result.state === 'blocked' && result.merged)) &&
                result.request &&
                (review?.state === 'ready' && review.source === result.request ? (
                  <div className={styles.draft} ref={reveal}>
                    <strong>{review.message}</strong>
                    <p>
                      Health-check this exact image before switching. Shared code and drafts stay
                      unchanged.
                    </p>
                    <div className={styles.row}>
                      <button
                        className={styles.primary}
                        disabled={action.pending}
                        onClick={() => restore(result.request!, review.request)}
                      >
                        {action.pending
                          ? 'Deploying…'
                          : review.action === 'retry'
                            ? 'Confirm retry'
                            : 'Confirm rollback'}
                      </button>
                      <button disabled={action.pending} onClick={() => setReview(undefined)}>
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className={styles.row}>
                    <button disabled={action.pending} onClick={() => restore(result.request!)}>
                      {result.state === 'live' ? 'Roll back' : 'Retry image'}
                    </button>
                  </div>
                ))}
            </div>
          ))}
        </>
      )}
      <ErrorLine text={action.error} />
    </div>
  )
}
export function Publish({
  held,
  id,
  disabled,
  staging,
  production,
}: Props & { staging: boolean; disabled: boolean; production: boolean }) {
  const action = useAction(held)
  const [result, set] = useState<Static<typeof Release>>()
  const tick = held.can.publishStage
  const ready = result?.state === 'ready'
  const [target, choose] = useState('')
  if (!tick || (!staging && !(production && held.can.publishProduction))) return null
  async function run() {
    const response = await action.run((c) =>
      ready
        ? tick!.publish({ id, target, candidate: result.candidate, request: result.request }, c)
        : tick!.checkRelease({ id, target }, c),
    )
    if (ready && response.kind !== 'done') return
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
          {staging && <option value="staging">Staging · local</option>}
          {production && held.can.publishProduction && (
            <option value="production">Production · local Compose</option>
          )}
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
          {ready && (
            <p>
              Confirm to merge into shared and replace <strong>{target}</strong> after a health
              check.
            </p>
          )}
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
