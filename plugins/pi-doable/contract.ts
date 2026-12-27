import { admin, method, obj, str, viewer } from '@earendil-works/pi-roam/v1'
import { sites } from './plugin.ts'

export const messages = sites.messages({
  en: {
    title: 'Shared starter',
    preview: 'Preview',
    prepare: 'Prepare preview',
    open: 'Open preview in new tab',
    denied: 'Preview unavailable. Check project access and host configuration.',
  },
})
export const PreviewView = sites.view('preview')
export const Ticket = obj({ origin: str(), code: str() })
export const Preview = sites.thing('preview', {
  version: 1,
  make: { atLeast: admin, for: 'people' },
  placeAtLeast: admin,
  methods: { launch: method(undefined, Ticket) },
  ticks: {
    preview: {
      label: messages.message('preview'),
      gives: ['launch'],
      atLeast: viewer,
      for: 'people',
    },
  },
})
