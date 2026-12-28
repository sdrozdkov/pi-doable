# #14 — native HTML Widget Edit feasibility

> **Decision addendum — investigation complete.** The original NO-GO below applies to private content. [ADR-0003](../../docs/adr/0003-session-visible-drafts.md) removes private Widget lifetime as a prerequisite for session-visible content only. #18 may proceed after #17. Keep Personal drafts out of Widgets; verify rendering, retention, ordering and interaction in #18 and selection and authenticated mapped edits in #19 under the [revised contract](../../docs/specs/edit-rendering.md). This is a scope change, not a pass. The original investigation called private work a “Session draft”; this page now uses **Personal draft** for private work and **Session draft** for session-visible work.

## Native Widget replay — investigation only

These crops show the actual Pi Widget version bar and handwritten synthetic content, not a working Website editor. One disposable shared session, desktop Chrome at 1280 × 812. No running app, Personal draft or real conversation was captured.

| Participant selects in v3 | Same view after v4 replaces the frame content |
|---|---|
| ![Version 3 offers Send selection to Pi: Hero / Heading](selection.png) | ![Version 4 shows Refresh and no selection disclosure](refresh.png) |

The selection was lost. “Image unavailable” is the deliberate invalid PNG fallback. Only after reselection and explicit keyboard confirmation did the scripted session receive the section and role. This was a transcript message, not a mapped write.

| Reopened from the transcript | Same pane after releasing the older render |
|---|---|
| ![Version 5 shows Later](reopened.png) | ![Version 6 shows Earlier](stale.png) |

The delayed result replaced the newer one. Meanwhile the invited Viewer stayed on v1, with **Go to newest** available:

![Viewer pinned to Version 1, Sample one](pinned.png)

### Replay these five PNGs

The five PNGs were captured on `12bdfe1` with the opt-in screenshot hook in `validation/edit-widget.mjs` committed alongside them in `76b79c9`. That was the only code change from the base. These revisions apply to the replay, not the original investigation below.

From the repo root, use Bash, `timeout` with `-k`, Corepack, npm, a trusted installed Pi Roam package with testing API, local Chrome and loopback access. Verified on macOS 27.2.1, Node 26.15.0, Pi Roam 1.12.0, Chrome 159.0.8154.113 and Playwright 1.66.1. The offline install assumes a populated pnpm store; omit `--offline` for initial dependency setup. No Docker or live Pi instance required. The Vitest wrapper deliberately filters environment variables, so run its same child directly with a temporary HOME for capture, then run the unmodified wrapper separately.

```bash
(
  set -eu
  cd validation
  export PI_ROAM_ROOT='/absolute/path/to/node_modules/@earendil-works/pi-roam'
  export CHROME_BIN='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  timeout 40 corepack pnpm install --offline --frozen-lockfile
  mkdir -p /tmp/pi-redesign-baba
  lock=/tmp/pi-redesign-baba/proof-live.lock
  mkdir "$lock" || exit 1 # if busy, retry later
  trap 'rmdir "$lock"' EXIT
  (
    h=$(mktemp -d)
    trap 'rm -rf "$h"' EXIT
    timeout -k 5 80 env -i PATH="$PATH" HOME="$h" ROAM_ROOT="$PI_ROAM_ROOT" \
      CHROME_BIN="$CHROME_BIN" EDIT_WIDGET=1 REDESIGN_EVIDENCE=14 node edit-widget.mjs
  )
  EDIT_WIDGET=1 timeout -k 5 100 npm test -- edit-widget.test.ts
)
```

**Verified:** capture exited successfully; separate Vitest run passed 1/1. Both reported the stale overwrite, 4,162 / 4,174 / 4,188 readable HTML bytes through v4/v5/v6 and creator `read,write` grants after project removal. All five crops were visually checked for personal details and secrets. This replay did not repeat the Docker rendering measurements or Catalog regressions below. Passing reproduces the failures; it does not establish production support.

## Original investigation

Confirmed seams (before tests):

* Native Pi UI on a disposable new project, then its existing shared session: observes actual invited-person visibility, history and interactions, not underlying storage.
* Public Pi thing contracts with authenticated callers: checks available Widget operations and session authority, not model behavior.
* HTML Widget and Preview: compare isolated synthetic candidates against an authenticated running Preview; this does not prove native scaling or safe rendering of arbitrary input.
* Publish/rollback is not a prerequisite for the measurements. Only the existing Catalog UI changes: keyboard focus transfer and updated shared metadata for open editors.

## Original decision: NO-GO. Keep #18 blocked

A Viewer saw the first version and a second Participant replaced it. The creator still had Widget read/write grants after project membership removal. These are normal shared Widget semantics, **not** Personal draft semantics. Session placement, hiding a button, and checking only the current version cannot fix this mismatch. Do not put private content in a Widget. Keep native chat, existing controls and authenticated Preview independent. No screenshot, embedded app or public URL substitute.

### Reproduction

Tested installed Pi Roam **1.12.0**, macOS, Node 26.15.0, Chrome 159.0.8154.113, Docker Engine 24.0.2 / Compose 2.19.1 (Linux containers with cgroup v2). From the repository root:

```sh
cd validation
corepack pnpm install --frozen-lockfile
export PI_ROAM_ROOT='/absolute/path/to/node_modules/@earendil-works/pi-roam'
export CHROME_BIN='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
npm run typecheck
EDIT_WIDGET=1 npm test -- edit-widget.test.ts
EDIT_RENDER=1 npm test -- edit-render.test.ts # reserve loopback 5174; run serially
DRAFT_SMOKE=1 npm test -- drafts.test.ts # separate Catalog regressions
```

Use a trusted installed **package**, not an active server or its data directory. All three tests are opt-in; install plugin dependencies per the repo instructions first. Passing means the observations reproduced, **not** permission to ship. On upgrades, investigate changed results against [the gate](../../docs/specs/edit-rendering.md), not by blindly updating assertions.

* `validation/edit-widget.mjs` runs the host's testing API with temporary HOME, loopback testServer and browser invitations. It uses the native Workspace, Widget and conversation contracts and public capability answers, with Pi’s scripted test model provider only (no external model or persisted data inspection). Only fixed synthetic markers, tiny fixture assets and handwritten controls enter Pi. The project and already-shared session are test fixtures, not evidence of Participant session creation or a private-to-shared transition.
* `validation/edit-render.mjs` runs the checked-in starter in a separate disposable Compose project, starting the site alone for cold measurement, then its authenticated relay (loopback 5174) for live comparison. `validation/edit-sample.mjs` measures HTTP SSR and writes static snapshots to container tmpfs. Each fixture supplies its heading and expected layout class independently to the sampler; changing copy does not select a layout. For each fixture `live.sh` uses a fresh disposable Pi host and invited Viewer; normal Preview preparation, anonymous 403, launch, WebSocket and running app in a separate tab precede the geometry capture. No application scripts run in Pi. Normal teardown removes project containers, local project image and temporary copies. Docker build cache is not purged.

* `validation/drafts.mjs` checks Enter → Search websites → Tab → Refresh, then Enter on All websites → restored Focus website → Tab → Prepare preview. With dirty copy filtered out, Playwright holds the first Refresh’s real Review response (frame containing history and revision). Another person creates a second Website. Refresh again, choose All websites and wait for the new card before releasing the old response. Expect the new Shared revision, original base and unchanged unsaved headline. Before the fix, the label stayed at “Based on …” alone: the replacement read was refused as busy while the first read was no longer current. This tests manual refresh, not automatic subscription.

### Private lifetime — FAIL

| Synthetic caller or change | Observed on the same Widget |
|---|---|
| Participant author | Authenticated `Workspace.makeThing` succeeded in their existing shared session, no project promotion. This is not creation at project root. |
| Viewer invited after creation | Opened v1, followed v2 live, pinned v1 through v6. **Fails owner-only access**, including history. |
| Another Participant | Opened v1 and wrote v2. Even trusted controls cannot assume exclusive authorship. |
| Peer downgraded to Viewer, then removed | Write method disappeared, old v1 still opened. Removal detached the visible frame. This positive result does not extend to the creator. |
| Editor / Admin | Both opened the shell; each had read and write. |
| Same session / parallel session agent | Same session had read, source and write; session worker read v1 HTML after v2. Parallel session agent had no grants for this target. The session grant is not bound to one person's draft. |
| Author downgraded to Viewer, then removed from project | Public capability answer still included read and write after **each** change. This measures grants, not a fresh sign-in or write after removal. |

Not demonstrated: lifetime isolation across sharing transitions, all alternate references, historical diagnostics/state or cached frames. **Required for go:** host-enforced per-person draft ACLs for creation, current and retained versions, agent source, code execution, state, errors and references. Recheck project and session access on use and retire active views on revocation, including direct creator grants. Retest both transitions and already-open surfaces.

### Rendering and operational cost — FAIL size, ordering and bounded retention

One run, milliseconds. `First` is time until the requested copy appears (includes readiness or bounded polling); only the initial `/` starts cold. Subsequent pairs follow copy and layout changes in the same worker. Warm SSR and static read are medians of three, without Docker CLI startup. Static is a byte-checked snapshot of that SSR response, not a separate production build: generation still pays SSR plus serialization/write. Reads are local tmpfs, not browser delivery.

| Fixture / route | First | Warm SSR | Static write | Static read | Static candidate UTF-8 bytes |
|---|---:|---:|---:|---:|---:|
| Starter `/` | 923.51 | 3.33 | 0.041 | 0.010 | 11,735 |
| Starter `/details` | 17.42 | 2.27 | 0.033 | 0.008 | 10,590 |
| Branded `/` | 915.56 | 2.08 | 0.070 | 0.012 | 12,510 |
| Branded `/details` | 3.34 | 2.07 | 0.037 | 0.009 | 11,374 |
| Image-heavy `/` | 385.55 | 12.72 | 7.439 | 5.733 | **2,949,321** |
| Image-heavy `/details` | 3.17 | 1.60 | 0.042 | 0.008 | 11,424 |

Compose site startup 586 ms. Two-route batches including CLI, repeated samples and CSS: 1202 / 1255 / 679 ms. Site cgroup memory at batch end: 232,017,920 / 238,055,424 / 428,339,200 bytes (not peak); cumulative CPU 1.54 / 2.69 / 3.88 seconds. Subsequent cumulative readings include prior Preview activity. Limits: 2 CPUs, 1 GiB, 128 PIDs. Browser, relay and Pi costs excluded. The five fitting candidates total **57,633 bytes**, not retained storage.

* Static candidate = document with restricted fixture `main`, no link destinations or app scripts, compiled responsive CSS, including inline fixture WOFF2 on branded variants. Cove tokens and spacing edits exercise layout; deterministic 800×800 noise PNG stresses lossless asset embedding. Heavy `/` exceeds 2,097,152 bytes **before** shell overhead. Separately the native host refused 2,097,154 UTF-8 bytes; the next valid version was v4, no truncation.
* **Sampled fidelity pass**: 18/18 matched at 390, 768 and 1280 CSS px (900 high). `edit-geometry.mjs` measures text, rectangles, foreground, background and font family of main, heading, paragraph, link and artwork after fonts and images settle. Baseline: authenticated running Preview including app JS and normal style loading on both routes, no CSS injected. Candidate: offline, JS disabled, compiled fixture CSS; zero observed requests. Not pixel equality, a native frame fit test or proof of a general sanitizer. Oversized candidate never entered Pi. Raw `firstMatchingResponseMs` polls copy and (on `/`) the layout class, since JSON and JSX can invalidate separately.
* **Retention FAIL for bounded cleanup:** the same session worker re-read every numbered version through `readVersion` on the actual disposable host. Cumulative UTF-8 HTML bytes at v4/v5/v6: **4,162 / 4,174 / 4,188**. All six still readable (4,188 bytes) after author project removal. Not database footprint. Installed `pi.html-widgets` docs specify every version kept; no per-version eviction operation or TTL in the published interface. Teardown discards the test host, not a product cleanup policy.
* **Ordering FAIL:** synthetic completion order, real host writes. The earlier render waits behind a controlled promise. A later render writes v5 while another session creates and updates a separate Widget (v2). The author's live view shows Later. Releasing the earlier render produces v6, **Earlier**, both on screen and in newest-version readback. Viewer remains pinned on v1. This demonstrates stale overwrite through ordinary whole-version writes, not a race observed in a production Edit worker (none exists). No claim about simultaneous server transaction ordering or throughput. Require bounded retention, coalescing and a source-version check before committing; no render-loop proof.

### Content, actions and interaction

| Gate | Confirmed | Missing for go |
|---|---|---|
| Content boundary — **blocked** | `edit-assets.mjs` parses one synthetic CSS rule with offline CSSOM, accepts only a sample color and rejects padding. Resolves only fixed asset IDs; rejects an unknown ID before persistence. Native frame verified Cove color, decoded 24 px PNG and loaded Dot WOFF2. Deliberately invalid inline PNG displayed local fallback. No non-navigation subresource request observed from author's child frame during load, failed decode, updates, oversized refusal or send. Native Widget docs allow scripts and HTTPS. | No general sanitizer tested. Compiled app CSS stayed offline in candidates, not passed through this narrow native probe. Require parsed, allowlisted HTML/CSS, mediated asset resolution including indirect loads, no executable site content, isolation from trusted controls, and network/message observation including render failures. The fixture filter is **not** safe for arbitrary input. |
| Deliberate disclosure — **pass for synthetic shell only** | Selecting revealed exactly `Hero / Heading`. No Widget send entry before confirmation, including load, refresh and reselection. Tab + Enter posted the synthetic section and role in the session transcript via `pi.send`. | Revalidate recipient and actor at dispatch; ensure no protected text or diagnostics enter shared channels. A transcript message is not write authority. |
| Mapped edits — **blocked** | `plugins/pi-doable/contract.ts` exposes `saveDraft` with id, version and whole copy, and a separate agent suggestion. **Failed prerequisite: no mapped-edit operation** in either that authenticated contract or the installed Widget API. Neither a whole-copy save nor a transcript send is such an operation. Authorized and stale mapping submissions unavailable, not passed. Only ordinary draft saves in the separate Catalog regression. | Need a separate authenticated operation binding actor, project, session, website, route, version and editable key to trusted source mapping. Prove stale, ambiguous and unmapped refusal, cancel without mutation, plain text commit and exactly one Checkpoint. |
| Interaction — **fails local selection preservation; other checks partial** | On desktop the scripted reply to the deliberate send used `pi__things__workspace__open` via code mode. Sample v4 (“Refresh”) opened beside the transcript. Close Sample removed the tab and frame. After v5 appeared in the separate live view, both remained absent in the session. The transcript card’s Open Sample reopened **v5** (“Later”), not v4. That pane followed v6 (“Earlier”) while the Viewer stayed pinned to v1. Pointer, keyboard and 375 px touch operated synthetic selection. Refresh reset frame-local selection. Local synthetic input: Enter, type, Escape restored button focus and reopening showed the unchanged sample. Zero fullscreen buttons; keyboard-opened session Actions listed Rename, Share…, Settings. Escape closed the menu (immediate focus reading varied across runs). Installed Widget docs, `web.tsx` and `widget-view.tsx` expose no Widget fullscreen action or shortcut. | Prove same-surface restoration of route, viewport, position and selection, stale disable/retry, mapped commit and host fullscreen/Escape focus restoration. No supported Widget fullscreen entry found to exercise; browser fullscreen is not a substitute. Narrow split and custom theme unverified. |

All rows must pass before revisiting [ADR-0001](../../docs/adr/0001-separate-edit-from-preview.md). No production permission, deployment or issue-state changes.
