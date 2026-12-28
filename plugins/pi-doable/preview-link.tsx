import { useEffect } from 'react'
import type { Static } from '@earendil-works/pi-roam/v1'
import type { Ticket } from './contract.ts'

export type PreparedPreview = Static<typeof Ticket> & { expiresAt: number }

// Pi's form-action 'self' forbids cross-origin POST. Exchange the fragment
// on the Preview origin and keep navigation a direct native user gesture.
export function PreviewLink({ ticket, label, clear }: {
  ticket: PreparedPreview
  label: string
  clear: (expired: boolean) => void
}) {
  useEffect(() => {
    const timer = setTimeout(() => clear(true), ticket.expiresAt - performance.now())
    return () => clearTimeout(timer)
  }, [ticket, clear])
  return (
    <a
      href={`${ticket.origin}/_preview/launch#${ticket.code}`}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(event) => {
        if (performance.now() >= ticket.expiresAt) {
          event.preventDefault()
          clear(true)
        } else setTimeout(() => clear(false), 0)
      }}
    >
      {label}
    </a>
  )
}
