# [#18](https://github.com/sdrozdkov/pi-doable/issues/18) · Read-only Edit beside chat

**Original capture code:** `04ee683e99de4edf8ffcfd181617cd0f7cb58c98`, including #23. **Final capture and explicit reopen test:** `090aef68e69297630e941c240b1cc8e2c160188d` (only validation changed). Disposable Pi Roam 1.12.0, Node 26.15.1, Git 2.50.1, Docker Engine 24.0.2 / Compose 2.19.1 and headless Chromium 159.0.8154.6. No production data, real model, public deployment or changes to an installed Pi. This is a session-visible snapshot, not a private editor, an application runtime or #19's mapped editing.

**[Approved exception](../../docs/specs/edit-rendering.md) for #18 on Pi Roam 1.12.0 only:** Documenting the lack of native Widget fullscreen (pane expansion) and Escape focus restoration on exit satisfies this part of criterion 4. Neither behavior was implemented or tested as passing.

| Fresh browser evidence | Browser assertion |
| --- | --- |
| [Full session](session.png) | 1280 × 812. Native transcript card beside the Widget. Session disclosure, checkpoint, Preview and sharing remain outside the frame. |
| [Creation](created.png) | Editor in native chat, Version 1, River Assembly, Fit in a narrow split. |
| [After revision](refreshed.png) | Same Widget, Version 2, River Week, Visit added. The 768 CSS pixel layout scales down, not reflowed at the pane width. |
| [Desktop](desktop.png) | Native Widget view in a second page, dark browser preference, 944 CSS pixels available. Website colors stay light. |
| [Pinned](pinned.png) | Version 1 stays on Agenda through restore. Native **Go to newest** remains available. |
| [Touch](touch.png) | Participant, 375px mobile emulation, branded second session, 390 layout. The illustrated signup is inert. |

All six PNGs are visually checked from one `GENERATION=edit` replay. The full session shows only a synthetic conversation; the other five crop the native Widget. No browser chrome. The checks run on the actual Widget, not the PNGs. Checkpoint prefixes change on replay.

## Replay

Use a dedicated disposable checkout with the trusted installed Pi package, plugin and validation dependencies as in [#16](../16/README.md), local Compose v2, OpenSSL, Git, Chrome and `timeout` with `-k`. Run serially from the repo root. `live.sh` supplies a temporary HOME, loopback test server, Git project and local authenticated origins. The project hides inherited device and coding tools. Only `REDESIGN_EVIDENCE=18` with `GENERATION=edit` writes these images. Omit the capture variable to preserve the committed files.

```sh
set -e
unset CAPTURE EVIDENCE REDESIGN_EVIDENCE
export CHROME_BIN='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
export PI_ROAM_ROOT=$(cd plugins/pi-doable/node_modules/@earendil-works/pi-roam && pwd -P)
h=$(mktemp -d); trap 'rm -rf "$h"' EXIT
timeout 40 npm --prefix plugins/pi-doable run check
timeout 40 npm --prefix validation run typecheck
REDESIGN_EVIDENCE=18 GENERATION=edit timeout -k 10 480 sh validation/catalog.sh
GENERATION=edit-limits timeout -k 10 210 sh validation/catalog.sh
GENERATION=edit-content timeout -k 10 210 sh validation/catalog.sh
GENERATION=edit-cost timeout -k 10 480 sh validation/catalog.sh
(cd plugins/pi-doable && timeout -k 10 360 env -i PATH="$PATH" HOME="$h" node --import @earendil-works/pi-roam/v1/testing/register --test --test-concurrency=1 test/*.test.ts)
GENERATION=operations timeout -k 10 420 sh validation/catalog.sh
DRAFTS=apply timeout -k 8 210 sh validation/catalog.sh
GENERATION=iterate timeout -k 10 420 sh validation/catalog.sh
# Independent #14 host and cold/warm baseline rechecks, not the product Widget:
(cd validation && timeout -k 5 90 env -i PATH="$PATH" HOME="$h" ROAM_ROOT="$PI_ROAM_ROOT" CHROME_BIN="$CHROME_BIN" EDIT_WIDGET=1 node edit-widget.mjs)
# Reserve loopback 5174. Requires cgroup v2 and local Compose.
# If Docker discovers its CLI plugins under HOME, link only those executables.
mkdir -p "$h/.docker/cli-plugins"
for tool in docker-compose docker-buildx; do
  if [ -x "$HOME/.docker/cli-plugins/$tool" ]; then
    ln -s "$HOME/.docker/cli-plugins/$tool" "$h/.docker/cli-plugins/$tool"
  fi
done
(cd validation && timeout -k 10 180 env -i PATH="$PATH" HOME="$h" PI_ROAM_ROOT="$PI_ROAM_ROOT" CHROME_BIN="$CHROME_BIN" node edit-render.mjs)
```

## Results by criterion

1. **Native scope.** The browser checks reader, writer, agent and retention disclosure before the creation prompt. Real native turns use Pi's **scripted Faux provider** and public worker tools, not model planning. It is the session worker, not a privileged surrogate for the person, that makes and updates the Widget. The [#14](../14/README.md) host recheck separately exercises Participant creation in a shared session, later Viewer access, another Participant writing, downgrade to Viewer, removal detaching the peer frame, same-session agent source and a parallel agent with no grants. The creator **retained read/write grants even after removal**. No claim of lifetime privacy. The product scenarios reject Personal and foreign sessions, revoked Catalog access and an independently replaced Widget. No new write authority, Preview ticket or protected diagnostic is passed through the Widget.
2. **Rendering and failures.** The server stages the exact bound checkpoint's site tree in a separate constrained validation slot. It requests the generated routes and Vite direct CSS without redirects or user credentials. It rebuilds allowed elements from parsed SSR, checks visible copy against the composition and matches the compiled CSS token sequence against the generator and validated design pin. The output uses canonical supported rules, container breakpoints, inert vector shapes and mediated WOFF2. Text is escaped. Navigation, forms, arbitrary URLs, imports and site scripts do not cross the boundary. A clipped shadow tree separates the content from the controls. The successful three-version synthetic history had one shell script per version, no `pi.send`, external links or form; the transcript contained no Widget send. No non-navigation requests observed from child frames on the chat and touch pages. The test does not constrain other native authors. `edit-content` uses a disposable external relay to add oversized CSS, unrelated copy or an extra CSS rule. Each refusal precedes the first successful version on retry. `edit-limits` refuses 1,600 vector illustrations with expansion-heavy copy and offers retry/Preview; the next supported revision starts at Version 1. No truncation or partial persistence. The fixture exercises refusal before a frame exists, not network monitoring inside a nonexistent frame.
3. **Lifecycle and ordering.** The agent follows generation with Pi's native workspace Open tool; a raw `generateSession` RPC does not itself open a pane. Worker `generate`, `revise` and `restore` request rendering after successful saves, not per keystroke. Direct Catalog clients must explicitly request `editSession`. An explicit request uses `edit` and native Open. Closing the chat-side view before restore leaves it closed. The original Open card reopens Version 3, not the first version. A subsequent explicit chat request after another close opens the same Version 3 without appending. Duplicate requests coalesce per surface. During a normal overlapping edit and render, the superseded request rejects, the last snapshot stays visible and the winner becomes Version 2. The server serializes commits under the same repository lock as source updates and rechecks checkpoint and native access. This is a single-host writer model. Native writers can still race the check: the host does not offer a conditional write against a version number. Lost acknowledgement can consume budget or leave an unlinked Widget. Snapshots are always marked with checkpoint prefix and **May be stale**; there is no live authoritative stale indicator in historical frames and no actionable edits.
4. **Interaction and cost.** Pointer, Enter, touch, narrow split, route, 768 width and a 32px scroll offset survive the tested refresh. Shared Widget state is an untrusted preference only; whoever uses it last can change the next initial position. No per-person or per-pinned-version guarantee. The browser compared content, layout offsets/sizes, font family and colors for sample nodes after fonts settled in authenticated running Preview vs Edit: **9/9 matched**. Home and Agenda at available 944, 390 and 768; branded signup at available 343, 390 and 768. Not pixel equality, hydration or all routes. FAQ content is static, controls are visual approximations, and arbitrary source, remote assets and custom styles aren't supported. The original captures use browser preferences; the review replay below changes Pi’s own theme. No supported pane expansion/fullscreen or Escape restoration found in the Pi docs, public APIs, Coding or Widget controls. The native host probe found zero fullscreen buttons and only Rename, Share and Settings in the session menu. No browser fullscreen substitute.

### Measurements

- One recorded run: **8,882 ms** from filling the creation prompt to seeing the heading and **9,924 ms** for the structural edit through restored controls and new heading. Includes chat, checkpoint checks, cold validation, rendering and browser automation. No warm renderer is held for Edit; a second one-shot render costs an additional slot while running. These are not throughput or peak-memory estimates.
- Public `readVersion` returned 8,521 / 10,519 / 8,521 UTF-8 bytes for creation, revision and restore: **27,561** retained. Not database size. Up to seven routes per document, one mounted at a time, 8 MiB raw SSR and 512 KiB raw CSS, 2 MiB complete output including shell. Default charge before each persistence attempt: 12 attempts per Website session (at most 24 MiB plugin-written HTML). `PI_DOABLE_EDIT_LIMIT=2` exercised the stop and Preview guidance without losing the next checkpoint. Pi keeps all versions; this is not pruning or a bound on unrelated native authors. See [operation notes](../../plugins/pi-doable/drafts.md#edit-beside-chat).
- Separate unchanged [#14](../14/README.md) baseline: Compose startup 692 ms; cold starter `/` first matching SSR 552.0 ms, warm median 5.85 ms (three reads), static tmpfs read median 0.010 ms after rendering and writing. First matching branded and image-heavy home responses in that worker after fixture changes: 668.5 and 1,412.5 ms; warm medians 1.72 and 43.03 ms. **18/18** authenticated Preview comparisons across two routes and three widths, offline candidates only. The 2,949,321-byte raster-heavy candidate was not persisted. These numbers characterize the starter, not native delivery. Initial replay lacked the Docker CLI plugin in temporary HOME; rerun with the executable links above passed. This is separate from the actual product's generated layout comparisons and vector stress test.

### Regression checks

Both typechecks passed. Plugin suite: 62 passed, 4 optional skips, including successful Publish and rollback operation coverage. `operations` (14 PASS markers), `DRAFTS=apply` (3) and `iterate` (22) passed with the merged #23 controls. The latter logged transient 502 responses during the development route edit; Preview recovered and the authenticated tab, restore and binding assertions passed. No claim of uninterrupted Preview availability. No real release or external service was exercised. The recorded results cover disposable fresh and populated projects, not migration of an active installation.


## PR #25 review replay (#18)

Code `ea40a9b` on `e360a9a` (including #23), same disposable host setup, **without** the capture flag. The PNGs and original timings above are unchanged. Scripted Faux turns test real tool results and native pane behavior, not a live model’s choice of tools.

- **Preview and Edit recover separately.** `edit` interrupts only Git worktree refresh during a restore after a successful revision. The saved checkpoint and `previewProblem` (including identical-request retry guidance) came back with a refreshed Edit. The identical retry under the same fault returned the same checkpoint, problem and Widget. The original pane stayed closed through restore, the pinned page stayed at Version 1, and the native reference reopened the restored Version 3. After another close, **Retry Edit** alone kept it closed. Explicit open reused Version 3. Exactly three versions, 27,561 retained UTF-8 bytes. Creation 24,136 ms and combined revision 28,268 ms on this run.
- **Built-in theme and fidelity.** Set the disposable Editor’s personal `pi.chrome.theme` preference to Dark via Pi’s `MyPreferences` contract (System, Light and Dark are the installed choices). Confirmed the applied native scheme, history control, Fit and Route visible, and identical sampled website geometry, fonts and colors before/after. No website stylesheet changes or simulated theme injection. An independent baseline run had compared a visible SSR heading before Vite styling; diagnostic measurements saw default Times change to generated fonts 43–47 ms after heading visibility. The comparison now waits up to 10 s for the generated body margin reset, bounds font readiness at 10 s and fails on font errors. No retry on mismatched geometry. **9/9** comparisons passed across all three sizes and fixtures, including the touch signup.
- **Custom theme properties remain unverified.** Pi Roam 1.12’s `pi.chrome` docs (Preferences → Appearance) and `pi.chrome.theme` schema offer only System, Light and Dark. Dark is a built-in choice, not custom Elanor colors or user-defined theme properties. No supported property editor was available in this host. Browser overrides or changing the host would not prove that workflow.

### Concurrent Session drafts

`edit-cost` starts paired public `reviseSession` → `editSession` requests on two different websites before awaiting either. Each timing is wall time from revision request through Widget result, including queueing and validation but excluding browser assertions. This measures overlapping requests, not simultaneous commits. In both native views the test checks the original Widget ID, new version, correct checkpoint prefix, session-specific heading and actual stacked/split layout before the next pair.

| Widget version | Change | East ms | West ms | UTF-8 bytes per Widget version | Retained per Widget |
| --- | --- | ---: | ---: | ---: | ---: |
| 1 | Initial split | — | — | 7,806 | 7,806 |
| 2 | Copy only | 13,511 | 17,867 | 7,808 | 15,614 |
| 3 | Stack | 22,333 | 30,409 | 7,572 | 23,186 |
| 4 | Copy only | 22,071 | 31,758 | 7,572 | 30,758 |
| 5 | Split | 20,958 | 30,940 | 7,808 | 38,566 |

One run with two validation slots. Retention is summed HTML only, not storage overhead. Repeated layout changes restored the grid in both views. These timings are not a latency guarantee.

### Other review checks and limits

`edit-content` retained the independent writer’s version. An authorized snapshot request returned a stop/Preview explanation with no Widget to open and no retry recommendation; Personal and foreign sessions were still denied. Both typechecks, `operations` (16 PASS markers, substitute Compose and relay) and `iterate` (22, real Compose) passed. After sharing, replay refreshed the original authenticated tab without another checkpoint. Revocation still blocked Preview. Use the commands above without `REDESIGN_EVIDENCE`; the review replays used a 480 s limit for browser runs and 120 s for operations, with headless Chromium.

This pass did not repeat `edit-limits`, the #14 baselines, the plugin suite or `DRAFTS=apply`. The earlier host constraints still apply: no supported Widget fullscreen/Escape restoration, conditional version write, private grant lifetime or pruning. A detected replacement stops refresh; there is still a race with independent native writes. The snapshot remains read-only and potentially stale.

## Integration replay · Explicit open after sharing and in-budget illustrations

Synthetic local Pi Roam 1.12.0 projects, Node 26.15.1, Docker CLI 24.0.2 / Compose 2.19.1, Git 2.50.1, headless Chromium 159.0.8154.6. Same dependencies and disposable setup as above. Replay code `fa375a5` on `4d0549b`; captures during that change, before the final worker guidance wording and, for the gallery, before the final reference lock recheck. No renderer, layout or fixture changes between captures and that commit. Native Editor, Participant and bound session worker; scripted Faux for chat, no model inference. Launch from the checkout root. These flags write **only** the new synthetic images linked below; omit `REDESIGN_EVIDENCE` to run without writing screenshots. No old captures replaced.

```sh
REDESIGN_EVIDENCE=18-shared GENERATION=edit timeout -k 10 420 sh validation/catalog.sh
REDESIGN_EVIDENCE=18-gallery GENERATION=edit-gallery timeout -k 10 420 sh validation/catalog.sh
GENERATION=operations timeout -k 10 420 sh validation/catalog.sh
```

**[Explicit chat open after Share first draft](shared.png).** The Editor closed Edit and confirmed initial sharing. The next explicit open, without a revision, returned the same native Widget at Version 3. Initial sharing changed the Git commit, not the Website tree. History remained 15,514 / 18,374 / 15,514 bytes (49,402 total), shared base unchanged, no Session checkpoint created. A correction authorized before sharing was refused afterwards, as were a new selection review and a worker open with access revoked. The retained frame can still highlight selections and show its old review hint; there is **no** checked selection or correction on the shared-only snapshot. The host limitations above still apply.

In a fresh bound session the worker rendered **River Assembly**, not the Participant's separately saved Personal heading. Only after explicit confirmation of Apply changes in that session did the next open in the original session refresh the same Widget to Version 4 with the newly shared heading, again without a Session checkpoint. The separate operation replay substitutes Compose/relay; it checks stale completion denial, recognized shared source reaching the renderer and unrecognized source refusal, not visual output.

**Fidelity.** The native `edit` run repeated all nine Home / Agenda / branded signup comparisons above (944 or 343 available, 390 and 768). Creation 12,440 ms; revision 13,456 ms including chat and browser. `edit-gallery` adds 10 sections of 20 illustrated cards on Home plus an Agenda route. The public Edit request took 6,460 ms after generation; the complete sanitized two-route Widget read back as **99,515 UTF-8 bytes**, including shell, selection metadata, embedded shapes and styles, one version. No external images or additional fonts required. The same Editor opened running Session Preview via the authenticated native launch. All three widths matched the existing text/geometry/style samples and **all 200** card vectors at each width: position relative to main, dimensions, fill, transform, viewBox and child shapes/attributes. No scaling at these pane widths. The captures show the first section; the assertions cover the final card too.

| CSS px | Widget | Preview | First illustration width × height, CSS px | Last top, CSS px |
|---|---|---|---|---|
| 944 available | [Edit](gallery-widget-Fit.png) | [Preview](gallery-preview-Fit.png) | 365.375 × 118.734 | 31,889.703 |
| 768 | [Edit](gallery-widget-768.png) | [Preview](gallery-preview-768.png) | 287.922 × 93.563 | 29,413.625 |
| 390 | [Edit](gallery-widget-390.png) | [Preview](gallery-preview-390.png) | 309.219 × 100.484 | 59,012.641 |

This measures the supported generated inline vector path, not arbitrary raster images, pixel equality or active behavior. **Plain starter: unsupported in Edit** (no recognized generated composition), not a comparison pass. Offline #14 candidates and the oversized #18 refusal are not counted.

**Post-merge replay:** `effd4fc` (including `f299cbe`) repeated `GENERATION=edit-gallery` with screenshots disabled and exact **Preview session draft** → **Open session draft in new tab** selectors. All 600 vector comparisons and three geometry checks passed again, same dimensions and 99,515 bytes, 6,982 ms for Edit. Both typechecks passed. This replay did not repeat the chat flow or replace the captures above.

### Shared-only guidance and Preview retry · `59caf84`

Repeated `GENERATION=edit` and `GENERATION=iterate` separately with `timeout -k 8 530 sh validation/catalog.sh`, **without** screenshot flags. Node 26.15.1, Pi Roam 1.12.0, synthetic disposable projects, scripted native worker, headless Chromium and local Compose. The captures above remain historical. Native attachments were skipped with inherited device access disabled.

- `edit` (28 PASS lines): previously the fresh Shared revision offered “Review selection beside chat”. Now it says read-only both before selection and after double-click. The reused version 3 has a clarification beside chat, not a rewritten Widget (15,532 / 18,392 / 15,532 bytes). Revoked access and stale review remained denied. The changed shared tree refreshed without review instructions; the next Session edit restored native review and **Correct text**.
- `iterate` (22 PASS lines): after initial sharing the identical retry returned a historical checkpoint without an Edit or Preview failure, verified via the worker result in the native transcript. The original authenticated tab refreshed, history stayed unchanged and revocation remained effective. The separate `GENERATION=operations` replay (substitute Compose and relay, 260 s bound) verified noncurrent receipts and stale completion rejection; it is not browser evidence.
