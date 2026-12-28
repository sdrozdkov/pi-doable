import { useEffect, useRef, useState } from 'react'
import type { Static } from '@earendil-works/pi-roam/v1'
import { ErrorLine, type ThingViewProps, useAction } from '@earendil-works/pi-roam/v1/web'
import type { ApplyPlan, Catalog } from './contract.ts'
import styles from './catalog.module.css'

type Props = Pick<ThingViewProps<typeof Catalog>, 'held'> & {
  id: string; sessionDraft: boolean; disabled?: boolean; onApplied: (revision: string) => void
}

export function Apply({ held, id, sessionDraft, disabled, onApplied }: Props) {
  const action = useAction(held)
  const edit = held.can.editDraft
  const [plan, show] = useState<Static<typeof ApplyPlan>>()
  const [success, announce] = useState('')
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLElement>(null)
  useEffect(() => {
    if (plan) {
      panel.current?.focus({ preventScroll: true })
      panel.current?.scrollIntoView({ block: 'center' })
    }
  }, [plan])
  if (!edit) return null
  async function review() {
    announce('')
    const result = await action.run(c => edit!.planApply({ id, sessionDraft }, c))
    if (result.kind === 'done') show(result.value)
  }
  function close() {
    show(undefined)
    requestAnimationFrame(() => trigger.current?.focus())
  }
  async function confirm(candidate: string) {
    const result = await action.run(c => edit!.confirmApply({ id, sessionDraft, candidate }, c))
    close()
    if (result.kind === 'done') {
      announce(`Applied to shared · ${candidate.slice(0, 12)}. No deployment.`)
      onApplied(candidate)
    }
  }
  const lines = (title: string, entries: string[]) => !!entries.length && <>
    <strong>{title}</strong>
    <ul>{entries.map((entry, i) => <li key={i}>{entry}</li>)}</ul>
  </>
  return <div className={styles.apply}>
    {!plan ? <button type="button" ref={trigger} disabled={disabled || action.pending} onClick={review}>
      Apply changes
    </button> : <section tabIndex={-1} ref={panel} aria-label="Review changes" onKeyDown={event => {
      if (event.key === 'Escape' && !action.pending) { event.stopPropagation(); close() }
    }}>
      <strong>{sessionDraft ? 'Session draft' : 'Personal draft'} → Shared · {id}</strong>
      <p>Updates website source for the project. No deployment.</p>
      <details>
        <summary>Base {plan.base.slice(0, 9)} · Shared {plan.head.slice(0, 9)}</summary>
        {sessionDraft ? 'Checkpoint' : 'Draft version'} <code>{plan.draft}</code>
        Merge base <code>{plan.base}</code>
        Shared head <code>{plan.head}</code>
      </details>
      {lines('Newer shared work', plan.newer)}
      {lines('Draft changes', plan.changes)}
      {lines('Resolve conflicts', plan.conflicts)}
      {plan.conflicts.length ? <p>Compare these edits with your collaborators. Start a new session on the latest shared version to combine them.</p>
        : plan.candidate ? <>Candidate <code aria-label="Apply candidate">{plan.candidate}</code></> : <p>No new changes to apply.</p>}
      <div className={styles.row}>
        <button type="button" disabled={action.pending} onClick={close}>Cancel</button>
        {plan.candidate && <button type="button" className={styles.primary} disabled={disabled || action.pending}
          onClick={() => confirm(plan.candidate)}>Confirm Apply</button>}
      </div>
    </section>}
    <span role="status">{action.pending ? ' Checking…' : success}</span>
    <ErrorLine text={action.error} />
  </div>
}
