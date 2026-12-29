import { useLayoutEffect } from 'react'

// The rail and catalog mount independently. Count mounted forms, including
// hidden websites, without sharing form contents.
const pending = { draft: 0, comment: 0, design: 0 }

export function useLeaveGuard(kind: keyof typeof pending, dirty: boolean) {
  useLayoutEffect(() => {
    if (!dirty) return
    pending[kind]++
    return () => { pending[kind]-- }
  }, [kind, dirty])
}

export function mayLeave() {
  const work = [
    pending.draft && 'unsaved draft changes',
    pending.comment && 'unsent comments',
    pending.design && 'your unpublished design review',
  ].filter(Boolean).join(' and ')
  return !work || window.confirm(`Leave Websites? You will lose ${work}.`)
}
