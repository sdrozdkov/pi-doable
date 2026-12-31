import { ModelChoice } from '@earendil-works/pi-roam/v1/harness'
import { uploadLimits } from './design-upload.ts'
import {
  arr,
  lit,
  union,
  PersonId, ThingId,
  WorkspaceId,
  bool,
  opt,
  num,
  editor,
  participant,
  admin,
  method,
  obj,
  str,
  viewer,
} from '@earendil-works/pi-roam/v1'
import { websites } from './plugin.ts'
import { EditIdentity, EditScene } from './edit-scene-contract.ts'
export {
  EDIT_CLASSES, EDIT_HTML_TAGS, EDIT_INERT_ROLES, EDIT_SCENE_READ_RETRY, EDIT_SVG_PROPS, EDIT_SVG_SHAPES, EDIT_TAGS,
  EditBlock, EditClass, EditIdentity, EditInertRole, EditNode, EditScene, EditSvg, EditTag, validEditSvgProps,
} from './edit-scene-contract.ts'

export const messages = websites.messages({
  en: {
    edit: 'Edit',
    publish: 'Publish to staging',
    routeMismatch: 'Live route mismatch: no release history for this target.',
    production: 'Publish to local production',
    resolve: 'Resolve comments',
    review: 'Review shared revision',
    reviewFailed: 'Review unavailable. Check the comment and refresh the shared revision.',
    configureHook: 'Approve preview webhooks',
    integrationError: 'Connection unavailable. Check website approvals and refresh.',
    draft: 'Edit Personal and Session drafts',
    draftFailed: 'Draft unavailable or changed. Reopen it in your session and try again.',
    title: 'Shared starter',
    catalog: 'Websites',
    createSite: 'Create website',
    manage: 'Manage design systems',
    designError: 'Check the adaptation, version and current website pin. Refresh before retrying.',
    failed: 'Check the brief, unique identifier, version and project configuration, then retry.',
    preview: 'Preview',
    prepare: 'Prepare preview',
    open: 'Open preview in new tab',
    ambiguous: 'Multiple websites match. Choose a website by ID.',
    denied: 'Preview unavailable. Check project access and host configuration.',
  },
})
export const PreviewView = websites.view('preview')
export const Ticket = obj({
  origin: str(),
  code: str(),
  revision: opt(str()),
  linkWindowMs: opt(num()),
})
export const Preview = websites.thing('preview', {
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
  archived: opt(bool()),
  version: opt(str()),
  id: str(),
  name: str(),
  brand: str(),
  designSystem: str(),
  warning: str(),
})
const heroFields = {
  heading: str({ min: 1, max: 120 }),
  description: str({ min: 1, max: 500 }),
  cta: str({ min: 1, max: 80 }),
}
export const DraftCopy = obj({
  ...heroFields,
  brand: str({ min: 1, max: 80 }),
  audience: str({ min: 1, max: 240 }),
})
export const CopyPatch = obj({
  heading: opt(str({ min: 1, max: 120 })),
  description: opt(str({ min: 1, max: 500 })),
  brand: opt(str({ min: 1, max: 80 })),
  audience: opt(str({ min: 1, max: 240 })),
  cta: opt(str({ min: 1, max: 80 })),
})
export const ApplyPlan = obj({
  base: str(), head: str(), draft: str(), changes: arr(str()), newer: arr(str()), conflicts: arr(str()), candidate: str(),
})
export const DraftChange = obj({ id: str(), version: str(), copy: DraftCopy })
export const Draft = obj({ sessionBindings: opt(bool()), base: str(), shared: str(), version: str(), copy: DraftCopy })
export const Guidance = obj({ pin: str(), untrustedGuidance: str() })
export const Design = obj({ pin: str(), brand: str(), paper: str(), ink: str(), accent: str() })
export const Release = obj({
  action: opt(str()),
  source: opt(str()),
  merged: opt(bool()),
  request: opt(str()),
  state: str(),
  message: str(),
  checks: arr(str()),
  candidate: str(),
  artifact: str(),
  shared: str(),
})
export const ReleaseRecord = obj({
  routed: opt(bool()),
  health: opt(str()),
  observedRevision: opt(str()),
  mismatch: opt(bool()),
  id: str(),
  target: str(),
  actor: PersonId,
  at: str(),
  result: Release,
})
export const DiscoveryRoute = obj({
  target: union([lit('staging'), lit('production')]),
  configuration: union([lit('enabled'), lit('disabled'), lit('unconfigured')]),
  state: union([lit('observed'), lit('absent'), lit('unknown'), lit('unsupported')]),
})
export const ReleaseHistory = obj({
  rows: arr(ReleaseRecord),
  status: obj({
    state: str(),
    revision: opt(str()),
    artifact: opt(str()),
    health: opt(str()),
    mismatch: opt(bool()),
  }),
})
export const Feedback = obj({
  id: str(),
  revision: str(),
  key: str(),
  author: PersonId,
  name: str(),
  at: str(),
  text: str(),
  resolved: opt(obj({ by: PersonId, at: str() })),
})
export const Review = obj({
  revision: str(),
  history: arr(obj({ revision: str(), actor: opt(str()), at: str() })),
  comments: arr(Feedback),
})
const ConnectionList = obj({ available: arr(str()), bound: arr(str()), inactive: arr(str()) })
export const WebsiteSession = obj({ session: WorkspaceId, id: str(), draftName: opt(str()) })
const title = str({ min: 1, max: 80, pattern: '\\S' })
const paragraph = str({ min: 1, max: 320, pattern: '\\S' })
const Section = obj({
  id: title, kind: title, heading: title,
  items: arr(obj({ id: title, title, text: paragraph }), { max: 20 }),
})
const source = obj({
  app: str({ min: 1, max: 100000, pattern: '\\S' }),
  css: str({ min: 1, max: 60000, pattern: '\\S' }),
  copy: str({ min: 2, max: 60000 }),
  design: str({ min: 1, max: 16000, pattern: '\\S' }),
})
// Worker tools expose source, never the legacy section/layout vocabulary.
const website = {
  name: opt(title), assumptions: paragraph, designSystem: opt(title), brand: opt(title), source,
  pages: arr(obj({ slug: title, title }), { max: 6 }),
}
export const WebsiteGeneration = obj({ ...website, heading: title, description: paragraph, cta: title })
export const WebsiteRevision = obj({ ...website, ...heroFields })
// Retain the shape of old checkpoints for resume, restore and Edit.
const structure = {
  source: opt(source),
  name: opt(title), assumptions: paragraph,
  designSystem: opt(title), brand: opt(title), accent: opt(title),
  typography: opt(union([lit('serif'), lit('sans'), lit('mono')])),
  composition: opt(union([lit('stack'), lit('split')])),
  illustration: opt(union([lit('waves'), lit('mountains'), lit('orbit')])),
  home: opt(arr(Section, { max: 20 })), previewTests: opt(bool()),
  signup: opt(obj({ label: title, confirmation: paragraph })),
  pages: arr(obj({ slug: title, title, sections: arr(Section, { max: 20 }) }), { max: 6 }),
}
export const Generation = obj({ ...structure, source, heading: title, description: paragraph, cta: title })
// Resuming and editing shared copy must round-trip the full Personal range.
export const RevisionInput = obj({ ...structure, ...heroFields })
export const restoreFields = { id: title, base: title, request: title, restore: title }
export const Restoration = obj(restoreFields)
export const revisionFields = { id: title, base: title, request: title, summary: paragraph, input: RevisionInput }
export const Revision = obj(revisionFields)
export const SessionBase = obj({ id: title, base: title })
export const EditResult = obj({ pane: opt(ThingId), version: opt(num()), snapshotVersion: opt(num()), widget: opt(ThingId), problem: opt(str()), retryEdit: opt(bool()), created: opt(bool()) })
const visualFields = {
  passed: bool(), issues: arr(str({ max: 512 }), { max: 128 }),
  captures: arr(obj({
    route: str({ max: 81 }), width: num(), checks: arr(str({ max: 512 }), { max: 128 }),
    images: arr(str({ max: 1500000, pattern: '^/9j/[a-zA-Z0-9+/]+=*$' }), { max: 10 }),
  }), { max: 14 }),
}
export const VisualReport = obj(visualFields)
export const Verification = obj({ checkpoint: str(), ...visualFields, modelReview: opt(bool()) })
export const checkpointFields = { superseded: opt(bool()), previewProblem: opt(str()), retryPreview: opt(bool()), edit: opt(EditResult), checkpoint: str(), base: str(), request: str(), time: str(), actor: union([WorkspaceId, lit('person')]), summary: str() }
export const Checkpoint = obj(checkpointFields)
export const FailedEdit = obj({ input: RevisionInput, request: title, attempts: num(), remaining: num() })
export const Composition = obj({ failed: opt(FailedEdit), input: RevisionInput, history: arr(Checkpoint) })
export const EditTarget = obj({
  identity: EditIdentity,
  route: str({ pattern: '^/[a-z0-9-]*$', max: 81 }),
  key: str({ pattern: '^[a-z0-9.-]+$', max: 180 }),
  purpose: union([lit('text'), lit('prompt')]),
})
const EditActionReceipt = str({ min: 1, max: 80 })
export const EditTargetInfo = obj({
  receipt: EditActionReceipt, route: str(), label: str(), recipient: str(),
  context: opt(str()), original: opt(str()), limit: opt(num()),
})
export const sessionInfoFields = {
  edit: opt(EditResult),
  sharedBase: opt(str()), sessionDraft: opt(bool()), checkpoint: opt(str()), assumptions: opt(str()), designSystem: opt(str()), suggestedPins: opt(arr(str())),
  project: WorkspaceId, creating: bool(), confirmedOnly: opt(bool()), id: opt(str()), name: opt(str()), selected: opt(str()),
}
export const SessionInfo = obj(sessionInfoFields)
export const Catalog = websites.thing('catalog', {
  version: 1,
  make: { atLeast: admin, for: 'people' },
  placeAtLeast: admin,
  state: { bound: bool(), privateReady: bool(), draftVersion: str() },
  methods: {
    stagingEnabled: method(undefined, bool()),
    productionEnabled: method(undefined, bool()),
    openProduction: method(obj({ id: str() }), Ticket),
    openStaging: method(obj({ id: str() }), Ticket),
    checkRelease: method(obj({ id: str(), target: str() }), Release),
    publish: method(
      obj({ id: str(), target: str(), candidate: str(), request: opt(str()) }),
      Release,
    ),
    redeploy: method(
      obj({ id: str(), target: str(), source: str(), request: opt(str()) }),
      Release,
    ),
    releaseHistory: method(obj({ id: str(), target: str() }), ReleaseHistory),
    releases: method(obj({ id: str(), target: str() }), arr(ReleaseRecord)),
    resolveComment: method(obj({ id: str(), revision: str(), key: str() }), obj({})),
    review: method(obj({ id: str() }), Review),
    comment: method(obj({ id: str(), revision: str(), text: str({ min: 1, max: 1500 }) }), obj({})),
    allowHookProposal: method(obj({ id: str() }), obj({})),
    hookProposal: method(obj({ id: str() }), str()),
    suggestHook: method(obj({ id: str(), event: str({ max: 32 }) }), obj({})),
    configureHook: method(obj({ id: str(), event: str({ max: 32 }), enabled: bool() }), obj({})),
    connections: method(obj({ id: str(), sessionDraft: opt(bool()) }), ConnectionList),
    bindPreview: method(obj({ id: str(), sessionDraft: opt(bool()), connection: str(), enabled: bool() }), ConnectionList),
    suggestEdit: method(obj({ id: str(), copy: CopyPatch }), obj({})),
    suggestions: method(obj({ id: str() }), arr(CopyPatch)),
    previewDraft: method(obj({ id: str(), sessionDraft: opt(bool()) }), Ticket),
    draft: method(obj({ id: str(), sessionDraft: opt(bool()) }), Draft),
    sessionChanges: method(obj({ id: str() }), arr(Checkpoint)),
    planApply: method(obj({ id: str(), sessionDraft: bool() }), ApplyPlan),
    confirmApply: method(obj({ id: str(), sessionDraft: bool(), candidate: str({ min: 1 }) }), ApplyPlan),
    saveDraft: method(DraftChange, Draft),
    shareFirst: method(obj({ id: str(), checkpoint: str() }), obj({})),
    generate: method(Generation, obj({})),
    restoreSession: method(Restoration, Checkpoint),
    reviseSession: method(Revision, Checkpoint),
    editScene: method(EditIdentity, EditScene),
    verifySession: method(obj({ checkpoint: str() }), Verification),
    editSession: method(obj({ checkpoint: opt(str()) }), EditResult),
    resumeSession: method(SessionBase, Composition),
    generateSession: method(Generation, obj({})),
    select: method(obj({ name: opt(str()), id: opt(str()) }), Card),
    websiteSessions: method(undefined, arr(WebsiteSession)),
    openEditTarget: method(EditTarget, EditTargetInfo),
    commitEditText: method(obj({ receipt: EditActionReceipt, proposal: str({ max: 500 }) }), obj({ ...checkpointFields, verification: Verification })),
    submitEditPrompt: method(obj({ receipt: EditActionReceipt, instruction: str({ max: 2000 }) })),
    sessionInfo: method(undefined, SessionInfo),
    startSession: method(obj({ id: opt(str({ min: 1 })), model: opt(ModelChoice) }), WorkspaceId),
    focus: method(undefined, str()),
    prepare: method(obj({ id: str() }), Ticket),
    thumbnail: method(obj({ id: str(), revision: str() }), obj({ image: opt(str()), icon: opt(str()) })),
    discovery: method(obj({ id: str() }), obj({ revision: str(), changed: opt(str()), live: arr(str()), routes: arr(DiscoveryRoute) })),
    recent: method(undefined, arr(Card)),
    find: method(obj({ query: str(), includeArchived: opt(bool()) }), arr(Card)),
    archiveWebsite: method(obj({ id: str(), version: str(), action: union([lit('confirmArchive'), lit('restore')]) }), Card),
    renameWebsite: method(obj({ id: str(), version: str(), name: str({ min: 1, max: 80 }) }), Card),
    publishDesign: method(obj({ reviewedRights: bool(), source: str({ max: uploadLimits.characters }) }), Design),
    designSource: method(obj({ pin: str() }), str()),
    designs: method(undefined, arr(Design)),
    adoptDesign: method(obj({ id: str(), from: str(), to: str() }), Card),
    creationGuidance: method(obj({ pin: title }), Guidance),
    guidance: method(undefined, Guidance),
  },
  ticks: {
    publishProduction: {
      label: messages.message('production'),
      gives: ['publishStage'],
      atLeast: editor,
      for: 'people',
    },
    publishStage: {
      label: messages.message('publish'),
      gives: ['checkRelease', 'publish', 'redeploy'],
      atLeast: participant,
      for: 'people',
    },
    resolveFeedback: {
      label: messages.message('resolve'),
      gives: ['resolveComment'],
      atLeast: participant,
      for: 'people',
    },
    reviewSite: {
      label: messages.message('review'),
      gives: ['review', 'comment'],
      atLeast: viewer,
      for: 'people',
    },
    manageHooks: {
      label: messages.message('configureHook'),
      gives: ['configureHook', 'allowHookProposal', 'hookProposal'],
      atLeast: admin,
      for: 'people',
    },
    editDraft: {
      label: messages.message('draft'),
      gives: ['editScene', 'openEditTarget', 'commitEditText', 'submitEditPrompt', 'sessionChanges', 'planApply', 'confirmApply', 'connections', 'bindPreview', 'draft', 'saveDraft', 'suggestions', 'previewDraft'],
      atLeast: participant,
      for: 'people',
    },
    launchSite: {
      label: messages.message('prepare'),
      gives: ['thumbnail', 'discovery', 'prepare', 'openStaging', 'openProduction', 'stagingEnabled', 'productionEnabled', 'releases', 'releaseHistory'],
      atLeast: viewer,
      for: 'people',
    },
    browse: {
      label: messages.message('preview'),
      gives: ['find', 'recent', 'bound', 'privateReady', 'draftVersion', 'websiteSessions', 'sessionInfo', 'focus', 'designs'],
      atLeast: viewer,
    },
    propose: {
      label: messages.message('catalog'),
      gives: ['browse', 'creationGuidance', 'generateSession', 'verifySession', 'editSession', 'resumeSession', 'reviseSession', 'restoreSession', 'select', 'guidance', 'suggestEdit', 'suggestHook'],
      atLeast: participant,
    },
    createSite: {
      label: messages.message('createSite'),
      gives: ['propose', 'generate', 'startSession', 'renameWebsite', 'archiveWebsite', 'shareFirst', 'adoptDesign'],
      atLeast: participant,
      for: 'people',
    },
    manageDesigns: {
      label: messages.message('manage'),
      gives: ['publishDesign', 'designSource'],
      atLeast: editor,
      for: 'people',
    },
  },
})
export const CatalogView = websites.view('catalog')

// An address in the session, not a grant. Only the catalog binds a Widget.
export const EditPane = websites.thing('edit', {
  version: 1, make: { atLeast: editor }, placeAtLeast: editor,
  methods: {}, ticks: { read: { label: messages.message('edit'), gives: [], atLeast: viewer } },
})
export const EditView = websites.view('edit')
