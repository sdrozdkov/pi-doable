import assert from 'node:assert/strict'
import type { Reference } from '@earendil-works/pi-roam/v1'
import type { Catalog } from '../contract.ts'

export function assertViewerCatalog(ref: Reference<typeof Catalog.contract>) {
  const restricted: (keyof typeof ref)[] = [
    'draft',
    'previewDraft',
    'saveDraft',
    'suggestions',
    'suggestEdit',
    'startSession',
    'adoptDesign',
    'publishDesign',
    'resolveComment',
  ]
  for (const method of restricted) assert.equal(ref[method], undefined, method)
}
