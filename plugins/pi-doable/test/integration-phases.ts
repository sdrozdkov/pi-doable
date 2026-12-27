import type { Integration } from '../integrations.ts'

// Type-check declarations without registering any providers in preview.
export const examples = [
  { version: 1, operation: 'track', phase: 'hybrid', schema: 'visit' },
  { version: 1, operation: 'send', phase: 'build', schema: 'empty' },
] satisfies Integration[]
