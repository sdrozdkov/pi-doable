# [#19](https://github.com/sdrozdkov/pi-doable/issues/19) · Select in Edit, act beside chat

**Tested code and capture:** `6e6753190f74795469b9d3749148ddf617426992` on `fe57b47` (including #18 and #23). Pi Roam 1.12.0, Node 26.15.1, Git 2.50.1, Compose 2.19.1 and headless Chromium 159.0.8154.6. Disposable loopback project and identities; synthetic River Assembly site. Pi’s scripted Faux provider exercises native delivery and tools, not model judgement. No external deployment, personal content, live model or installed Pi data.

## Browser walkthrough

All five PNGs were captured and visually checked from the same `edit-selection` run. The assertions in [selection.mjs](../../validation/selection.mjs) run against the browser and public interfaces, not the PNGs. The two narrow views use touch emulation, not physical hardware.

| Capture | Verified behavior |
| --- | --- |
| [Review](review.png) | Editor, 1280 × 812. Pointer highlights the home heading. **Review selection** beside the native composer shows recipient and literal message. No selection in the transcript yet. |
| [Touch](touch.png) | Participant, 375 × 812. Tap Field tracks → **Propose correction** → type Water trails. The editor warns about shared proposals. Sharing stages the proposal; cancelling native review does not save. |
| [Proposal](proposal.png) | Editor. The earlier explicit send appears once in chat. Double-click → type → Escape returned focus without a checkpoint. A second proposal contains angle brackets and an ampersand. Native review shows the original and literal replacement, no send button. |
| [Saved](saved.png) | Same Widget, Version 3. Version 2 retained the corrected heading selection. On `/agenda`, keyboard selection and correction changed `morning` → `keynote` → text, not its title or key. Highlight restored. |
| [Pinned](pinned.png) | Participant stayed at Version 1 after both updates. The historical frame can still share a proposal. The server refused review of that proposal. **Go to newest** belongs to Pi. |

## Replay

Use a disposable checkout prepared as for [#18](../18/README.md) with the trusted installed Pi package, plugin and validation dependencies, starter, local Compose v2, Chrome and `timeout` supporting `-k`. Run serially from the repository root. `validation/live.sh` supplies temporary HOME, synthetic local Git and authenticated Preview origins. Only use `REDESIGN_EVIDENCE=19` to replace these images; omit it to verify without capturing.

```sh
set -e
unset CAPTURE EVIDENCE REDESIGN_EVIDENCE
export CHROME_BIN='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
export PI_ROAM_ROOT=$(cd plugins/pi-doable/node_modules/@earendil-works/pi-roam && pwd -P)
h=$(mktemp -d); trap 'rm -rf "$h"' EXIT
timeout 50 npm --prefix plugins/pi-doable run check
timeout 50 npm --prefix validation run typecheck
REDESIGN_EVIDENCE=19 GENERATION=edit-selection timeout -k 8 220 sh validation/catalog.sh
GENERATION=edit timeout -k 8 420 sh validation/catalog.sh
GENERATION=edit-content timeout -k 8 240 sh validation/catalog.sh
GENERATION=edit-limits timeout -k 8 240 sh validation/catalog.sh
(cd plugins/pi-doable && timeout -k 8 300 env -i PATH="$PATH" HOME="$h" node --import @earendil-works/pi-roam/v1/testing/register --test --test-concurrency=1 test/*.test.ts)
```

## Results and boundaries

- **Context.** Clicking, tapping, or Enter/Space on selectable text identifies a route and semantic field, not a DOM path. The test uses pointer, tap and Enter. **Send selection to Pi** uses the signed-in person’s `AgentConversation.submit` for this session’s main conversation. Exact tested message: `Selection only (no change requested): / · Hero · Heading`. No page copy, proposal or diagnostic in that message. Transcript checked before send and after both refreshes: one exact disclosure, no Widget send entries or proposed replacements. Ordinary chat is separate. Selection alone is not an instruction to edit.
- **Correction.** A Widget-local dialog edits a proposal, never the running application or source. The trusted control is **Save correction** outside the Widget. Native review and save are person-only Catalog methods. The server resolves the field against the saved Session composition, checks roles, Widget version, route and checkpoint, consumes a matching short-lived review and checks again before persistence. It validates recomposed source and requires a single changed English JSON file. Public `resumeSession` returned three checkpoints total (creation plus two edits), the literal heading and the same keyed schedule item. A separately authenticated running Preview displayed both changes. The shared revision and Publish are not part of this action.
- **Refusals.** Changing the reviewed session, disclosure, person or editable key failed. So did changed proposal, Participant downgrade to Viewer before send or save, worker calls, retained stale save, pinned proposal review and a synthetic directional override. The reused Agenda title remained context only on double-click. Static notices and navigation are also context only; dynamic application content isn't a source map. Supported generated text runs must agree with SSR tags, copy and order. No guessed lookup by text or executable website code. Unsupported renders can refuse the entire snapshot. No claim of support for arbitrary websites or every possible hostile string.
- **Host limits.** No private frame-to-plugin action channel is assumed. Selection and explicitly shared proposals are untrusted, visible to Widget readers and replaceable by others. Review the exact target and replacement. Cancel does not erase shared state. The server never uses authorship, state or chat as write authority. The frame has no authoritative live pinned/stale indicator; **May be stale** applies even on the newest view. Preserved highlights do not renew old reviews. Select again after refresh to send. A historical proposal can replace the shared preference but cannot be accepted against a newer checkpoint. Independent native authors can replace a Widget; Pi does not offer a conditional version write. No fullscreen claim. Escape was tested in the correction editor, independently of #18's host exception.
- **Regression.** Both typechecks passed. `edit` passed nine sampled geometry comparisons against Preview, pinned history and retry/restore. One replay: 7,894 ms creation, 10,439 ms chat revision, 16,069 / 18,929 / 16,069 UTF-8 bytes per Widget version (51,067 retained). These are #18 regression fixtures with the new shell, not isolated inline-save timings. `edit-content` and `edit-limits` passed including Personal/foreign denial, independent replacement, over-budget content and superseded renders. Plugin tests: 62 passed, 4 optional skips. Not a fresh live Publish/rollback test.
