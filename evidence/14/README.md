# #14 — native HTML Widget Edit feasibility

Confirmed seams (before tests):

* Native Pi UI on a disposable new project, then its existing shared session: observes actual invited-person visibility, history and interactions, not underlying storage.
* Public Pi thing contracts with authenticated callers: checks available Widget operations and session authority, not model behavior.
* HTML Widget and Preview: observe synthetic frame behavior and isolated starter SSR output; a standalone render measurement cannot prove authenticated end-to-end parity.
* Publish/rollback isn't affected or exercised. No production paths change.

## Decision: NO-GO. Keep #18 blocked

A Viewer saw the first version and a second Participant replaced it. The creator still had Widget read/write grants after project membership removal. These are normal shared Widget semantics, **not** Session draft semantics. Session placement, hiding a button, and checking only the current version cannot fix this mismatch. Do not put private content in a Widget. Keep native chat, existing controls and authenticated Preview independent. No screenshot, embedded app or public URL substitute.

### Reproduction

Tested installed Pi Roam **1.12.0**, macOS, Node 26.15.0, Chrome 159.0.8154.113, Docker Engine 24.0.2 / Compose 2.19.1 (Linux containers with cgroup v2). From the repository root:

```sh
cd validation
corepack pnpm install --frozen-lockfile
export PI_ROAM_ROOT='/absolute/path/to/node_modules/@earendil-works/pi-roam'
export CHROME_BIN='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
npm run typecheck
EDIT_WIDGET=1 npm test -- edit-widget.test.ts
EDIT_RENDER=1 npm test -- edit-render.test.ts
```

Use a trusted installed **package**, not an active server or its data directory. Both tests are opt-in. Passing means the observations reproduced, **not** permission to ship. On upgrades, investigate changed results against [the gate](../../docs/specs/edit-rendering.md), not by blindly updating assertions.

* `validation/edit-widget.mjs` runs the host's testing API with temporary HOME, loopback testServer and browser invitations. It uses the native Workspace, Widget and conversation contracts and public capability answers, not model calls or persisted data inspection. Only fixed synthetic markers and handwritten controls enter Pi. The project and already-shared session are test fixtures, not evidence of Participant session creation or a private-to-shared transition.
* `validation/edit-render.mjs` runs the checked-in starter in a separate disposable Compose project, **site only**, no published ports or relay. `validation/edit-sample.mjs` measures HTTP SSR and writes static snapshots to container tmpfs. Rendering, browser layout checks and Pi are separate; no generated code runs in Pi. Normal teardown removes project containers, local project image and temporary copies. Docker build cache is not purged.

### Private lifetime — FAIL

| Synthetic caller or change | Observed on the same Widget |
|---|---|
| Participant author | Authenticated `Workspace.makeThing` succeeded in their existing shared session, no project promotion. This is not creation at project root. |
| Viewer invited after creation | Opened v1, followed v2 live, pinned v1 through v4. **Fails owner-only access**, including history. |
| Another Participant | Opened v1 and wrote v2. Even trusted controls cannot assume exclusive authorship. |
| Peer downgraded to Viewer, then removed | Write method disappeared, old v1 still opened. Removal detached the visible frame. This positive result does not extend to the creator. |
| Editor / Admin | Both opened the shell; each had read and write. |
| Same session / parallel session agent | Same session had read, source and write; session worker read v1 HTML after v2. Parallel session agent had no grants for this target. The session grant is not bound to one person's draft. |
| Author downgraded to Viewer, then removed from project | Public capability answer still included read and write after **each** change. This measures grants, not a fresh sign-in or write after removal. |

Not demonstrated: lifetime isolation across sharing transitions, all alternate references, historical diagnostics/state or cached frames. **Required for go:** host-enforced per-person draft ACLs for creation, current and retained versions, agent source, code execution, state, errors and references. Recheck project and session access on use and retire active views on revocation, including direct creator grants. Retest both transitions and already-open surfaces.

### Rendering and operational cost — FAIL size; remaining proof incomplete

One run, milliseconds. `First` is time until the requested copy appears (includes readiness or bounded polling); only the initial `/` starts cold. Subsequent pairs follow copy and layout changes in the same worker. Warm SSR and static read are medians of three, without Docker CLI startup. Static is a byte-checked snapshot of that SSR response, not a separate production build: generation still pays SSR plus serialization/write. Reads are local tmpfs, not browser delivery.

| Fixture / route | First | Warm SSR | Static write | Static read | Static candidate UTF-8 bytes |
|---|---:|---:|---:|---:|---:|
| Starter `/` | 1028.27 | 4.75 | 0.060 | 0.010 | 11,740 |
| Starter `/details` | 27.37 | 3.62 | 0.078 | 0.011 | 10,590 |
| Branded `/` | 770.08 | 3.21 | 0.064 | 0.010 | 12,515 |
| Branded `/details` | 4.93 | 11.97 | 0.051 | 0.014 | 11,374 |
| Image-heavy `/` | 1950.42 | 40.77 | 34.788 | 24.851 | **2,949,326** |
| Image-heavy `/details` | 14.69 | 3.91 | 0.041 | 0.010 | 11,424 |

Compose startup 650 ms. Two-route batches including CLI, repeated samples and CSS: 1352 / 1023 / 2495 ms. Site cgroup memory at batch end: 223,019,008 / 221,339,648 / 416,395,264 bytes (not peak); cumulative CPU 1.68 / 2.05 / 3.08 seconds. Limits: 2 CPUs, 1 GiB, 128 PIDs. Host browser and Pi costs excluded. The five fitting versions would retain **57,643 bytes of HTML alone** if each saved once. Native history persists; no measured database overhead or proven automatic eviction. Do not extrapolate a throughput guarantee.

* Static candidate = document with restricted fixture `main`, no link destinations or app scripts, compiled responsive CSS, including inline fixture WOFF2 on branded variants. Cove tokens and spacing edits exercise layout; deterministic 800×800 noise PNG stresses lossless asset embedding. Heavy `/` exceeds 2,097,152 bytes **before** shell overhead. Separately the native host refused 2,097,154 UTF-8 bytes; the next valid version was v4, no truncation.
* At 390, 768 and 1280 CSS px, 18/18 offline comparisons matched text, bounding boxes and foreground colors of main, heading, paragraph, link and artwork where present against the corresponding SSR body with scripts and resource links removed and the same CSS. No observed browser requests in these offline checks. **Not** pixel equality, authenticated live Preview parity, hydration, or native pane scaling. Oversized output stayed offline.
* **Required for go:** prove final shell-inclusive budget and authenticated Preview fidelity with mediated private assets and fonts. Measure actual retention/cleanup and concurrent sessions. Bound work, coalesce superseded renders, prove stale completions cannot replace current output. These are unverified; the measurement loop polls for known copy, not an ordering protocol.

### Content, actions and interaction

| Gate | Confirmed | Missing for go |
|---|---|---|
| Content boundary — **blocked** | Fixed offline fixtures only; no non-navigation subresource request observed from the author's child frame during synthetic load, updates, oversized refusal and send. Native Widget docs allow scripts and HTTPS. | No general sanitizer tested. Require parsed, allowlisted HTML/CSS, mediated asset resolution including indirect loads, no executable site content, isolation from trusted controls, and network/message observation including render failures. The fixture filter is **not** safe for arbitrary input. |
| Deliberate disclosure — **pass for synthetic shell only** | Selecting revealed exactly `Hero / Heading`. No Widget send entry before confirmation, including load, refresh and reselection. Tab + Enter posted the synthetic section and role in the session transcript via `pi.send`. | Revalidate recipient and actor at dispatch; ensure no protected text or diagnostics enter shared channels. A transcript message is not write authority. |
| Mapped edits — **blocked** | `plugins/pi-doable/contract.ts` exposes `saveDraft` with id, version and whole copy, and a separate agent suggestion. Neither demonstrates a checked route/key mapping. No draft writes attempted. | Need a separate authenticated operation binding actor, project, session, website, route, version and editable key to trusted source mapping. Prove stale, ambiguous and unmapped refusal, cancel without mutation, plain text commit and exactly one Checkpoint. |
| Interaction — **fails local selection preservation; other checks partial** | Native target opened beside the session; newest followed writes and history stayed pinned. Pointer, keyboard and 375 px touch operated synthetic selection. Refresh reset frame-local selection. No visible button named Fullscreen in this layout. | Prove same-surface restoration of route, viewport, position and selection, closed stays closed, references, stale disable/retry, inline editing and host fullscreen/Escape focus restoration. Zero matching buttons does not exclude a shortcut or menu. Narrow split and custom theme unverified. |

All rows must pass before revisiting [ADR-0001](../../docs/adr/0001-separate-edit-from-preview.md). No production permission, deployment or issue-state changes.
