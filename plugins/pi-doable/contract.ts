import { arr, opt, participant, admin, method, obj, str, viewer } from '@earendil-works/pi-roam/v1'
import { sites } from './plugin.ts'

export const messages = sites.messages({
  en: {
    title: 'Shared starter',
    catalog: 'Landing sites',
    createSite: 'Create site',
    failed: 'Check the brief, unique identifier, version and project configuration, then retry.',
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

export const Brief = obj({
  name: str({ min: 1, max: 80 }),
  goal: str({ min: 1, max: 320 }),
  id: opt(str({ max: 48 })),
  brand: opt(str({ max: 80 })),
  designSystem: opt(str({ max: 80 })),
  audience: opt(str({ max: 120 })),
  cta: opt(str({ max: 80 })),
  assets: opt(str({ max: 240 })),
  integrations: opt(str({ max: 240 })),
  constraints: opt(str({ max: 240 })),
})
export const Card = obj({
  id: str(),
  name: str(),
  brand: str(),
  designSystem: str(),
  warning: str(),
})
export const Catalog = sites.thing('catalog', {
  version: 1,
  make: { atLeast: admin, for: 'people' },
  placeAtLeast: admin,
  methods: {
    suggest: method(Brief, obj({})),
    pending: method(undefined, arr(Brief)),
    select: method(obj({ name: str() }), Card),
    focus: method(undefined, str()),
    prepare: method(obj({ id: str() }), Ticket),
    find: method(obj({ query: str() }), arr(Card)),
    create: method(Brief, Card),
  },
  ticks: {
    launchSite: {
      label: messages.message('prepare'),
      gives: ['prepare'],
      atLeast: viewer,
      for: 'people',
    },
    browse: { label: messages.message('preview'), gives: ['find', 'focus'], atLeast: viewer },
    propose: {
      label: messages.message('catalog'),
      gives: ['browse', 'suggest', 'select'],
      atLeast: participant,
    },
    createSite: {
      label: messages.message('createSite'),
      gives: ['propose', 'pending', 'create'],
      atLeast: participant,
      for: 'people',
    },
  },
})
export const CatalogView = sites.view('catalog')
