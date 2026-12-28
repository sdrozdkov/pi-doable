import { useEffect, type MouseEvent } from 'react'
import type { Static } from '@earendil-works/pi-roam/v1'
import type { Ticket } from './contract.ts'

type Grant = Static<typeof Ticket>
export type PreparedPreview = Grant & { expiresAt: number; wallDeadline: number }

// Measure from before the action, not delivery. The host credits runtime startup
// in the relative window. Either clock can expire a grant: sleep can pause
// performance.now(), and local wall time can move backwards.
export function startPreviewRequest() {
  const started = performance.now()
  const wall = Date.now()
  return (grant: Grant): PreparedPreview | undefined => {
    const windowMs = grant.linkWindowMs ?? 0
    const ticket = { ...grant, expiresAt: started + windowMs, wallDeadline: wall + windowMs }
    return remaining(ticket) > 0 ? ticket : undefined
  }
}

function remaining(ticket: PreparedPreview) {
  return Math.min(ticket.expiresAt - performance.now(), ticket.wallDeadline - Date.now())
}

// Pi's form-action 'self' forbids cross-origin POST. Exchange the fragment
// on the Preview origin and keep navigation a direct native user gesture.
export function PreviewLink({ ticket, label, clear }: {
  ticket: PreparedPreview
  label: string
  clear: (expired: boolean) => void
}) {
  useEffect(() => {
    const timer = setTimeout(() => clear(true), remaining(ticket))
    return () => clearTimeout(timer)
  }, [ticket, clear])
  function activate(event: MouseEvent<HTMLAnchorElement>) {
    if (remaining(ticket) <= 0) {
      event.preventDefault()
      clear(true)
    } else setTimeout(() => clear(false), 0)
  }
  return (
    <a
      href={`${ticket.origin}/_preview/launch#${ticket.code}`}
      target="_blank"
      rel="noopener noreferrer"
      onClick={activate}
      onAuxClick={(event) => {
        if (event.button === 1) activate(event)
      }}
    >
      {label}
    </a>
  )
}
