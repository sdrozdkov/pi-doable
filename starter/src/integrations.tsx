import { useEffect, useState } from 'react'
import copy from './integrations.en.json'

type Request =
  | { operation: 'list' }
  | { connection: string; operation: 'track'; phase: 'client'; input: { event: 'visit' } }
  | { connection: string; operation: 'submit'; phase: 'server'; input: { email: string } }
  | { connection: string; operation: 'send'; phase: 'server'; input: Record<string, never> }
async function invoke(body: Request) {
  const result = await fetch('/_preview/integrations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ version: 1, ...body }),
    signal: AbortSignal.timeout(5000),
  })
  if (!result.ok) throw Error()
  return result.json()
}
// Only recognize v1 webhook identifiers from the preview list.
function hookEvent(connection: string) {
  return /^hook-([a-z][a-z0-9-]{0,31})$/.exec(connection)?.[1]
}
function Test({ connection }: { connection: string }) {
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [visits, setVisits] = useState(0)
  const crm = connection === 'mock-crm'
  const analytics = connection === 'mock-analytics'
  const event = hookEvent(connection)
  if (!crm && !analytics && !event) return null
  async function exercise(form: FormData) {
    setBusy(true)
    setStatus('')
    try {
      if (analytics) {
        await invoke({ connection, operation: 'track', phase: 'client', input: { event: 'visit' } })
        window.dispatchEvent(new CustomEvent('mock-analytics', { detail: { event: 'visit' } }))
        setVisits(visits + 1)
        setStatus(copy.visits.replace('{count}', String(visits + 1)))
      } else if (crm) {
        const { count } = await invoke({
          connection,
          operation: 'submit',
          phase: 'server',
          input: { email: String(form.get('email')) },
        })
        setStatus(copy.contacts.replace('{count}', String(count)))
      } else {
        await invoke({ connection, operation: 'send', phase: 'server', input: {} })
        setStatus(copy.delivered)
      }
    } catch {
      setStatus(copy.error)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      className="mt-5 border-t border-white/25 pt-4"
      onSubmit={(e) => {
        e.preventDefault()
        void exercise(new FormData(e.currentTarget))
      }}
    >
      {crm && (
        <label>
          {copy.email}
          <input
            required
            type="email"
            name="email"
            autoComplete="off"
            placeholder={copy.example}
            className="mt-2 mb-3 block w-full rounded-lg bg-white p-3 text-[#102e28]"
          />
        </label>
      )}
      <button
        disabled={busy}
        className="cursor-pointer rounded-full bg-[#ffbf7c] px-5 py-3 font-semibold text-[#102e28] disabled:opacity-50"
      >
        {crm
          ? copy.submit
          : analytics
            ? copy.track
            : copy.send.replace('{event}', event ?? '')}
      </button>
      <p role="status" className="mt-2 text-sm">
        {status}
      </p>
    </form>
  )
}
export function PreviewTests() {
  const [connections, setConnections] = useState<string[]>([])
  useEffect(() => {
    if (!/^d-[a-f0-9]{40}\./.test(location.hostname)) return
    void invoke({ operation: 'list' })
      .then(setConnections)
      .catch(() => {})
  }, [])
  if (!connections.length) return null
  return (
    <section className="bg-[#102e28] px-[8vw] py-12 text-[#fffbea] [overflow-wrap:anywhere]">
      <div className="mx-auto max-w-lg">
        <h2 className="text-2xl font-medium">{copy.title}</h2>
        <p className="mt-2 text-sm">{copy.hint}</p>
        {connections.map((connection) => (
          <Test key={connection} connection={connection} />
        ))}
      </div>
    </section>
  )
}
