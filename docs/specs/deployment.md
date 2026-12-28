# Deployment inside pi-doable — deferred

**No deployment changes in the core redesign.** Preserve the current controls, permissions and [local release implementation](../../plugins/pi-doable/publishing.md), including confirmed direct publishing from a draft. This document defines the later internal module boundary, not another Pi Roam extension or an external hosting commitment.

## Three different actions

| Action | Effect |
|---|---|
| Preview | Open the running application on the Pi host with an expiring authenticated grant. No release. |
| Apply changes | Later: explicitly advance the shared revision after reconciliation. No target changes. |
| Publish | Confirm an exact candidate and a configured destination. May merge a draft as part of the same workflow. Only that target's live release changes on success. |

For example, a project-hosted staging domain can serve version 12 while a custom production domain continues serving version 9. Neither means the editor is on either version. Today both targets are local simulations. Public domains and external providers require separate infrastructure approval.

## Internal contract

- Authorized maintainers configure provider, target, domain, allowed operations and credential references outside editable source. End users select an authorized target, not a provider account. Missing configuration must not prevent creation, editing, Preview or review.
- Core owns the actor and role checks, exact merge candidate, build checks, explicit confirmation, immutable artifact identity, target serialization, idempotency, audit and recovery. Pi can explain or prepare, not confirm. A changed candidate requires fresh confirmation. Keep blockers distinct from warnings.
- Adapters report capabilities, verify artifact availability, promote the pinned artifact, report observed identity and health, and restore eligible previous artifacts. Retain provider receipts for interruption reconciliation. Local Compose is the first adapter. Evaluate Heroku, Vercel, Coolify and Dokploy separately; none is promised. Reject unsupported guarantees explicitly rather than silently rebuilding or claiming rollback.
- **Publish**, **Status**, **History**, **Rollback** are consistent across destinations. History is durable evidence, not proof of current health. Show requested versus actually serving revision, actor, time, outcome and checks; expose exact digests in details. Keep each target's history separate. Rollback requires permission and confirmation, restores a retained successful same-target artifact without rebuilding, and never rewrites source or drafts.
- Preserve the last healthy route on failure. A post-merge deployment failure does not undo shared work. Offer an authorized retry by eligible artifact. Reconcile interruptions before promoting a second request. Do not expose provider credentials to workers, website code, browser, logs or chat.

## Later validation

Run the existing release tests against the unchanged implementation, then against the internal adapter plus a fake second provider. Check staging 12 / production 9, denied target, changed candidate, concurrent requests, timeout after promotion, unhealthy deployment, missing retained artifact, rollback to an earlier staging version with production unchanged, and unconfigured operation. No external account is needed.
