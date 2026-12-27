# Publish to local staging

Start with [catalog setup](catalog.md) and [drafts and wildcard ingress](drafts.md). Use a dedicated trusted-team host, recent Git with `merge-tree --write-tree`, local Docker Engine with BuildKit and Compose v2, and the matching trusted starter (including `serve.mjs`). No production credentials. Keep the server, plugin, repo, starter, Docker control and repository siblings outside editable folders. Reserve `<repo>.staging/` exclusively for this installation. Keep this directory private: it contains local relay keys. Allow `s-<site>.<draft wildcard parent>` on the same dedicated HTTPS wildcard ingress as drafts. Do not publish loopback ports.

1. As a project Participant or above, open **Landing sites** in your session. Edit a session draft and **Save draft**. Preview is independent of staging.
2. In **Publish saved draft**, choose **Staging · local** → **Check release**. Check the candidate hash, immutable image ID and results. Nothing is live yet. Only people with publish permission can run this; no worker or model call is involved.
3. **Confirm publish** merges exactly that commit into the shared revision and starts a fresh Compose project pinned by local image ID. A successful health probe switches the staging route. A failed rollout leaves the commit shared and keeps the last healthy release. Check Docker, server rendering and the relay; run checks and confirm again. On conflict compare with the latest shared site and reconcile changes in a new session. The editor never resets a draft or overwrites the shared branch to resolve conflicts.
4. As Viewer or higher use **Prepare staging** → **Open staging in new tab**. Prepare again after replacement, expiry or restart. Never share launch links. The gateway checks grants against the current deployment and Pi permissions.

## Release approvals

The Owner may set `PI_DOABLE_RELEASE_BINDINGS` on the Pi server for its configured project, then restart. Example (non-secret JSON; never supply endpoints or credentials):

```sh
export PI_DOABLE_RELEASE_BINDINGS='[{"site":"open-studio","target":"staging","connection":"mock-analytics","operation":"track","version":1}]'
```

Each entry must match all five fields exactly. Use the site ID, not the display name. Supported mock v1 pairs: `mock-analytics` / `track` (client visit) and `mock-crm` / `submit` (server mock contact). Missing or malformed JSON grants nothing. Invalid entries grant nothing. No wildcards, deployment webhooks or inherited preview grants. Do not reuse approvals when repurposing a project or site ID.

In **Edit session draft → Preview integrations**, **Bind** adds a reference to the draft immediately. **Check release** validates the merged candidate's references, not the preview grant. Empty lists are allowed. The first blocker identifies the connection or malformed slot. **Remove** unapproved references or ask the Owner, then recheck. A reference inherited only from shared may require a fresh session to remove. Confirmation rechecks the exact commit under the same target before advancing shared. This validates references; the test panel and execution remain preview-only. No connection data is injected into the build.

[Binding checks and browser replay](../../evidence/8/README.md)

## Boundaries and handoff

- `publish.ts` captures only `sites/<id>` against the session's detached base with a private index in a disposable bare clone. Only after scanning the snapshot and merged site does Git import the candidate. Merge commits record the shared first parent and snapshot second parent; repeat checks merge against the previous snapshot from this draft. Git compare-and-set, current-person authorization and a per-site promotion guard protect confirmation. One ready candidate per draft and target in memory for ten minutes, bounded to 128 entries. Restart or stale draft/shared input requires rechecking. Checks can create unreachable Git objects even if blocked. Never enter credentials into drafts.
- Checks support the trusted starter's build settings and frozen dependencies, regular source files up to 8 MiB each, and approved mock integration references. Secret detection is heuristic (key patterns and assignments); internal links are bounded to 32 distinct path/query combinations from SSR anchors, including fragment checks against IDs and named anchors, not JavaScript or external URLs. Type and build failures are categorized without exposing generated output. No claim of comprehensive security or accessibility audits.
- `staging.ts`: `build` prepares trusted dependencies separately, then builds with networking disabled, no mounts, as the image's non-root user. `links` tests the image in a temporary Compose project. `deploy` starts a different project with the same ID, probes `/`, atomically renames the live descriptor and retires the previous project. `current` is server-only, **never** serialize it to clients. Each deployment has an internal app network and a keyed relay with a dynamic loopback port. Keep local `doable-release:<commit>` images for future recovery. Compose projects `stage-*` persist beyond Pi shutdown; project names match runner directories under `<repo>.staging/`. Do not prune active projects or release images. A crash may require manual inspection of orphan projects, tags and build cache; a Docker restart may require redeployment.
- This slice targets one server and local staging. Persistent job history, idempotency, restart reconciliation, production policy, rollback and retention are separate work. No OS confinement of Pi agents or guarantee against shell/Docker access.

[Disposable test replay and captures](../../evidence/7/README.md)
