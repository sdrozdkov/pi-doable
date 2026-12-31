import { useState } from 'react'
import { PreviewLink, startPreviewRequest, type PreparedPreview } from './preview-link.tsx'
import { ErrorLine, type ThingViewProps, useAction } from '@earendil-works/pi-roam/v1/web'
import type { Catalog } from './contract.ts'

type Props = Pick<ThingViewProps<typeof Catalog>, 'held'> & { id: string; sessionDraft?: boolean; compact?: boolean }

// Mount per website and workspace. Keep the grant in trusted native UI only.
export function DraftPreview(props: Props) {
  return useDraftPreview(props).control
}

export function useDraftPreview({ held, id, sessionDraft, compact }: Props) {
  const edit = held.can.editDraft
  const action = useAction(held)
  const [ticket, setTicket] = useState<PreparedPreview>()
  const [state, setState] = useState<'initial' | 'resume' | 'expired' | 'failed'>('initial')
  function expire() {
    setTicket(undefined)
    setState('expired')
  }
  async function prepare() {
    if (!edit) return
    setState('resume')
    setTicket(undefined)
    const prepareTicket = startPreviewRequest()
    const issued = await action.run((ctx) => edit.previewDraft({ id, sessionDraft }, ctx))
    if (issued.kind !== 'done') {
      setState('failed')
      return
    }
    const prepared = prepareTicket(issued.value)
    if (prepared) setTicket(prepared)
    else expire()
  }
  function reset() {
    setTicket(undefined)
    setState('initial')
  }
  const source = sessionDraft ? 'session draft' : 'personal draft'
  const label = {
    initial: compact ? 'Run live' : `Preview ${source}`,
    failed: `Retry ${source} preview`,
    resume: `Resume ${source} preview`,
    expired: `Resume ${source} preview`,
  }[state]
  const launch = !edit ? null : ticket ? (
    <PreviewLink
      ticket={ticket}
      label={compact ? 'Open live ↗' : `Open ${source} in new tab`}
      clear={(expired) => expired ? expire() : setTicket(undefined)}
    />
  ) : (
    <>
      {state === 'expired' && <span role="status">Preview link expired. Resume to prepare a fresh link.</span>}
      <button type="button" disabled={action.pending} onClick={prepare}>
        {action.pending ? `Preparing ${source}…` : label}
      </button>
    </>
  )
  const control = <>{launch}<ErrorLine text={action.error} /></>
  return { action, prepare, control, reset }
}
