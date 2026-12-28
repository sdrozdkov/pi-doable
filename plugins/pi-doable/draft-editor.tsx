import { Publish } from './publish-ui.tsx'
import { Integrations } from './integration-ui.tsx'
import { useEffect, useState } from 'react'
import type { Static } from '@earendil-works/pi-roam/v1'
import { ErrorLine, type ThingViewProps, useAction } from '@earendil-works/pi-roam/v1/web'
import type { Card, Catalog, Draft, CopyPatch, Ticket } from './contract.ts'
import styles from './catalog.module.css'

const messages = {
  opened: '',
  dirty: 'Unsaved changes',
  suggestion: 'Suggestion loaded · not saved',
  saved: 'Draft saved.',
}

// The project rail and catalog are separate React trees in the same page.
// Share only the number of mounted, dirty forms, never their contents.
let dirtyForms = 0
export function mayLeaveDraft() {
  return !dirtyForms || window.confirm('Leave this session? Unsaved draft changes will be lost.')
}

type Props = Pick<ThingViewProps<typeof Catalog>, 'held'> & { website: Static<typeof Card> }
export function DraftEditor({ held, website, production }: Props & { production: boolean }) {
  const { id } = website
  const edit = held.can.editDraft
  const action = useAction(held)
  const [draft, setDraft] = useState<Static<typeof Draft>>()
  const [patch, setPatch] = useState<Static<typeof CopyPatch>>()
  const [ticket, setTicket] = useState<Static<typeof Ticket> & { expiresAt: number }>()
  const [status, setStatus] = useState<keyof typeof messages>('opened')
  useEffect(() => {
    if (!ticket) return
    const remaining = ticket.expiresAt - performance.now()
    const timeout = setTimeout(() => setTicket(undefined), Math.max(0, remaining))
    return () => clearTimeout(timeout)
  }, [ticket])
  // Catalog refresh replaces cards even while filtered. Update only the shared
  // head; never reload the draft over local copy or replace its save version.
  const head = useAction(held)
  useEffect(() => {
    const review = held.can.reviewSite
    if (!draft || !review) return
    let current = true
    void head.overlap((ctx) => review.review({ id }, ctx)).then((result) => {
      if (current && result.kind === 'done')
        setDraft((old) => old && { ...old, shared: result.value.revision })
    })
    return () => { current = false }
  }, [website, draft?.version])
  const dirty = !!draft && !!edit && (status === 'dirty' || status === 'suggestion')
  useEffect(() => {
    if (!dirty) return
    dirtyForms++
    return () => { dirtyForms-- }
  }, [dirty])
  if (!edit) return null
  async function prepare() {
    const started = performance.now()
    const issued = await action.run((c) => edit!.previewDraft({ id }, c))
    if (issued.kind !== 'done') return
    const expiresAt = started + (issued.value.linkWindowMs ?? 0)
    setTicket(expiresAt > performance.now() ? { ...issued.value, expiresAt } : undefined)
  }
  async function open() {
    const result = await action.run((c) => edit!.draft({ id }, c))
    if (result.kind !== 'done') return
    setDraft(result.value)
    setStatus('opened')
    const suggestions = await action.run((c) => edit!.suggestions({ id }, c))
    setPatch(suggestions.kind === 'done' ? suggestions.value[0] : undefined)
    await prepare()
  }
  if (!draft)
    return (
      <div className={styles.draft}>
        <strong>Session draft</strong>
        <p>Changes stay in this session until published.</p>
        <button className={styles.primary} disabled={action.pending} onClick={open}>
          Edit session draft
        </button>
        <ErrorLine text={action.error} />
      </div>
    )
  const field = (key: keyof typeof draft.copy, label: string, maxLength: number) => {
    const props = {
      required: true,
      value: draft.copy[key],
      maxLength,
      onChange: (e: { target: { value: string } }) => {
        setDraft({ ...draft, copy: { ...draft.copy, [key]: e.target.value } })
        setStatus('dirty')
      },
    }
    return (
      <label>
        {label}
        {key === 'description' ? <textarea {...props} /> : <input {...props} />}
      </label>
    )
  }
  return (
    <form
      className={styles.draft}
      onSubmit={async (e) => {
        e.preventDefault()
        const result = await action.run((c) =>
          edit.saveDraft({ id, copy: draft.copy, version: draft.version }, c),
        )
        if (result.kind !== 'done') return
        setDraft(result.value)
        setStatus('saved')
        await prepare()
      }}
    >
      <div className={styles.row}>
        <strong>My session draft</strong>
        <button
          type="button"
          disabled={action.pending}
          onClick={() => {
            if (dirty && !window.confirm('Discard unsaved draft changes?')) return
            setStatus('opened')
            setDraft(undefined)
            setTicket(undefined)
          }}
        >
          Close
        </button>
      </div>
      <p>
        Based on {draft.base.slice(0, 8)}
        {draft.base !== draft.shared && ` · Shared now ${draft.shared.slice(0, 8)}`}
      </p>
      {ticket ? (
        <a
          href={`${ticket.origin}/_preview/launch#${ticket.code}`}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => setTimeout(() => setTicket(undefined), 0)}
        >
          Open draft in new tab
        </a>
      ) : (
        <button disabled={action.pending} type="button" onClick={prepare}>
          {action.pending ? 'Preparing…' : 'Resume preview'}
        </button>
      )}
      <ErrorLine text={action.error} />
      <ErrorLine text={head.error} />
      <fieldset disabled={action.pending}>
        {patch && (
          <button
            type="button"
            onClick={() => {
              setDraft({ ...draft, copy: { ...draft.copy, ...patch } })
              setPatch(undefined)
              setStatus('suggestion')
            }}
          >
            Review suggestion
          </button>
        )}
        {field('heading', 'Headline', 120)}
        {field('description', 'Introduction', 500)}
        <details open={status === 'suggestion'}>
          <summary>Brand, audience & button</summary>
          {field('brand', 'Brand', 80)}
          {field('audience', 'Audience message', 240)}
          {field('cta', 'Button label', 80)}
        </details>
        <div className={styles.row}>
          <button className={styles.primary}>Save draft</button>
          <span role="status">{messages[status]}</span>
        </div>
      </fieldset>
      <Integrations held={held} id={id} />
      <p>Saving updates your live preview, not the shared revision.</p>
      <Publish
        production={production}
        key={draft.version}
        held={held}
        id={id}
        disabled={action.pending || status === 'dirty' || status === 'suggestion'}
      />
    </form>
  )
}
