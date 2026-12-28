import { useEffect, useState } from 'react'
import type { Static } from '@earendil-works/pi-roam/v1'
import { ErrorLine, type ThingViewProps, useAction } from '@earendil-works/pi-roam/v1/web'
import type { Catalog, Ticket } from './contract.ts'

type Props = Pick<ThingViewProps<typeof Catalog>, 'held'> & { id: string }

// Mount per website and workspace. Keep the grant in trusted native UI only.
export function DraftPreview(props: Props) {
  return useDraftPreview(props).control
}

export function useDraftPreview({ held, id }: Props) {
  const edit = held.can.editDraft
  const action = useAction(held)
  const [ticket, setTicket] = useState<Static<typeof Ticket> & { expiresAt: number }>()
  const [state, setState] = useState<'initial' | 'resume' | 'expired' | 'failed'>('initial')
  function expire() {
    setTicket(undefined)
    setState('expired')
  }
  useEffect(() => {
    if (!ticket) return
    const timeout = setTimeout(expire, ticket.expiresAt - performance.now())
    return () => clearTimeout(timeout)
  }, [ticket])
  async function prepare() {
    if (!edit) return
    setState('resume')
    setTicket(undefined)
    const started = performance.now()
    const issued = await action.run((ctx) => edit.previewDraft({ id }, ctx))
    if (issued.kind !== 'done') {
      setState('failed')
      return
    }
    const expiresAt = started + (issued.value.linkWindowMs ?? 0)
    if (expiresAt > performance.now()) setTicket({ ...issued.value, expiresAt })
    else expire()
  }
  function reset() {
    setTicket(undefined)
    setState('initial')
  }
  const label = {
    initial: 'Preview my session draft',
    failed: 'Retry draft preview',
    resume: 'Resume preview',
    expired: 'Resume preview',
  }[state]
  const launch = !edit ? null : ticket ? (
    <a
      href={`${ticket.origin}/_preview/launch#${ticket.code}`}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(event) => {
        if (performance.now() >= ticket.expiresAt) {
          event.preventDefault()
          expire()
        } else setTimeout(() => setTicket(undefined), 0)
      }}
    >
      Open draft in new tab
    </a>
  ) : (
    <>
      {state === 'expired' && <span role="status">Preview link expired. Resume to prepare a fresh link.</span>}
      <button type="button" disabled={action.pending} onClick={prepare}>
        {action.pending ? 'Preparing…' : label}
      </button>
    </>
  )
  const control = <>{launch}<ErrorLine text={action.error} /></>
  return { action, prepare, control, reset }
}
