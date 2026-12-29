import { useState } from 'react'
import { ErrorLine, type ThingViewProps, useAction } from '@earendil-works/pi-roam/v1/web'
import type { Catalog } from './contract.ts'
import { eventName, hookEvent } from './hook-event.ts'
import styles from './catalog.module.css'

type Props = Pick<ThingViewProps<typeof Catalog>, 'held'> & { id: string; sessionBindings?: boolean }
export function Integrations({ held, id, sessionBindings }: Props) {
  const edit = held.can.editDraft
  const admin = held.can.manageHooks
  const action = useAction(held)
  const [list, setList] = useState<{ bound: string[]; inactive: string[]; available: string[] }>()
  const [sessionDraft, selectSession] = useState(false)
  const [event, setEvent] = useState('signup')
  const [status, setStatus] = useState('')
  async function allow() {
    const result = await action.run((c) => admin!.allowHookProposal({ id }, c))
    if (result.kind === 'done')
      setStatus('Ask this session’s agent for one suggestion within 10 minutes.')
  }
  async function load() {
    const result = await action.run((c) => admin!.hookProposal({ id }, c))
    if (result.kind === 'done') {
      if (result.value) setEvent(result.value)
      setStatus(result.value ? 'Review the suggestion before approving.' : 'No current suggestion.')
    }
  }
  async function refresh(session = sessionDraft) {
    const result = await action.run((c) => edit!.connections({ id, sessionDraft: session }, c))
    if (result.kind === 'done') setList(result.value)
  }
  async function bind(connection: string, enabled: boolean) {
    const result = await action.run((c) => edit!.bindPreview({ id, sessionDraft, connection, enabled }, c))
    if (result.kind === 'done') setList(result.value)
  }
  async function configure(event: string, enabled: boolean) {
    const result = await action.run((c) => admin!.configureHook({ id, event, enabled }, c))
    if (result.kind === 'done') await refresh()
  }
  return (
    <details
      className={styles.draft}
      onToggle={(e) => {
        if (e.currentTarget.open) void refresh()
      }}
    >
      <summary>Preview integrations</summary>
      <p>
        Reload the preview after binding. Preview access does not approve a release. Check release
        to verify each reference for your target.
      </p>
      {sessionBindings && (
        <label>
          Integration draft
          <select disabled={action.pending} value={sessionDraft ? 'session' : 'personal'}
            onChange={e => {
              const session = e.target.value === 'session'
              selectSession(session)
              setList(undefined)
              void refresh(session)
            }}>
            <option value="personal">Personal draft</option>
            <option value="session">Session draft</option>
          </select>
        </label>
      )}
      {list &&
        [...new Set([...list.available, ...list.inactive])].map((connection) => {
          const bound = list.bound.includes(connection)
          const inactive = list.inactive.includes(connection)
          const hook = hookEvent(connection)
          const name =
            connection === 'mock-analytics'
              ? 'Client analytics'
              : connection === 'mock-crm'
                ? 'Mock CRM'
                : hook
                  ? 'Webhook · ' + hook
                  : connection
          return (
            <div key={connection} className={styles.row} style={{ flexWrap: 'wrap' }}>
              <span>
                {name}
                {!list.available.includes(connection)
                  ? ' · unavailable'
                  : bound
                    ? ' · bound'
                    : inactive
                      ? ' · inactive'
                      : ''}
              </span>
              {!bound && list.available.includes(connection) && (
                <button
                  disabled={action.pending}
                  type="button"
                  aria-label={'Bind ' + name}
                  onClick={() => bind(connection, true)}
                >
                  Bind
                </button>
              )}
              {(bound || inactive) && (
                <button
                  disabled={action.pending}
                  type="button"
                  aria-label={'Remove ' + name}
                  onClick={() => bind(connection, false)}
                >
                  Remove
                </button>
              )}
              {admin && hook && list.available.includes(connection) && (
                <button
                  disabled={action.pending}
                  type="button"
                  onClick={() => configure(hook, false)}
                >
                  Revoke for website
                </button>
              )}
            </div>
          )
        })}
      {admin && (
        <details>
          <summary>Admin · Custom test webhook</summary>
          <p>
            Approve one fixed event for all drafts of this website. Uses the host’s test receiver only.
          </p>
          <button type="button" disabled={action.pending} onClick={allow}>
            Allow one suggestion
          </button>
          <button type="button" disabled={action.pending} onClick={load}>
            Load agent suggestion
          </button>
          <p role="status">{status}</p>
          <label>
            Public event slug
            <input value={event} maxLength={32} onChange={(e) => setEvent(e.target.value)} />
          </label>
          <button
            type="button"
            disabled={action.pending || !eventName.test(event)}
            onClick={() => configure(event, true)}
          >
            Approve for website
          </button>
        </details>
      )}
      <ErrorLine text={action.error} />
    </details>
  )
}
