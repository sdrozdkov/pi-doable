# [#19](https://github.com/sdrozdkov/pi-doable/issues/19) · Select in Edit, act beside chat

**Tested code and capture:** `4e5eb6691ec1a1acc857520fb6df73efc24adeb9` on `65f51ce` (including #18 and #23). Pi Roam 1.12.0, Node 26.15.1, Git 2.50.1, Compose 2.19.1 and headless Chromium 159.0.8154.6. Disposable loopback project and identities; synthetic River Assembly site. Pi’s scripted Faux provider exercises native delivery and tools, not model judgement. No external deployment, personal content, live model or installed Pi data.

## Browser walkthrough

All five PNGs were captured and visually checked from the same `edit-selection` run. The assertions in [selection.mjs](../../validation/selection.mjs) run against the browser and public interfaces, not the PNGs. The two narrow views use touch emulation, not physical hardware.

| Capture | Verified behavior |
| --- | --- |
| [Review](review.png) | Editor, 1280 × 812. Pointer highlights the home heading. **Review selection** beside the native composer shows recipient and literal message. No selection in the transcript yet. |
| [Touch](touch.png) | Participant, 375 × 812. Tap Field tracks → shared selection label in Edit. No correction input in the Widget. |
| [Correction](proposal.png) | Editor. Double-click → **Review selection** beside chat → **Correct text**. The focused native editor shows the original and replacement, including literal angle brackets and ampersand. Only Save or Cancel, no Send. |
| [Saved](saved.png) | Same Widget, Version 3. Version 2 retained the corrected heading selection. On `/agenda`, keyboard selection and correction changed `morning` → `keynote` → text, not its title or key. Highlight restored and focus back on Review selection. |
| [Pinned](pinned.png) | Participant stayed at Version 1 while the Editor saved the schedule. Historical taps could neither open a historical correction nor replace the current selection or typed correction. **Go to newest** belongs to Pi. |

### Measured in that run

| Widget version | UTF-8 HTML bytes | Cumulative HTML bytes | Save to refreshed Edit |
| --- | ---: | ---: | ---: |
| 1 · initial | 11,560 | 11,560 | — |
| 2 · heading | 11,668 | 23,228 | 8,935 ms |
| 3 · schedule item | 11,670 | 34,898 | 7,887 ms |

One local sample per change, not a latency guarantee. [selection.mjs](../../validation/selection.mjs) times from immediately before Playwright clicks **Save correction** or presses Enter to seeing the corrected text and expected Widget version. [widgetVersions](../../validation/edit-session.mjs) measures the complete HTML read through Pi's public Widget contract; excludes host metadata and shared state.

## Replay

Use a disposable checkout of `5680f2c` for seven versions, or `4e5eb66` for the original three. Start with the checkout prepared as for [#18](../18/README.md) with the trusted installed Pi package, plugin and validation dependencies, starter, local Compose v2, Chrome and `timeout` supporting `-k`. Run serially from the repository root. `validation/live.sh` supplies temporary HOME, synthetic local Git and authenticated Preview origins. Only use `REDESIGN_EVIDENCE=19` to replace these images; omit it to verify without capturing.

```sh
set -e
unset CAPTURE EVIDENCE REDESIGN_EVIDENCE
export CHROME_BIN='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
export PI_ROAM_ROOT=$(cd plugins/pi-doable/node_modules/@earendil-works/pi-roam && pwd -P)
timeout 50 npm --prefix plugins/pi-doable run check
timeout 50 npm --prefix validation run typecheck
GENERATION=edit-selection timeout -k 8 420 sh validation/catalog.sh
GENERATION=edit timeout -k 8 420 sh validation/catalog.sh
GENERATION=edit-content timeout -k 8 420 sh validation/catalog.sh
GENERATION=edit-limits timeout -k 8 420 sh validation/catalog.sh
```

[Independent QA](https://github.com/sdrozdkov/pi-doable/pull/25#issuecomment-8155458622) used `3860102`, identical in tree to integration at `5680f2c`. The eight-version extension was a disposable variant, not part of `edit-selection`. To replay the independent plugin suite (63 passed, 3 skipped), use the Chrome path above and configure the renderer. Without `PI_DOABLE_CAPTURE` the Catalog screenshot test skips.

```sh
(cd renderer && npm ci --ignore-scripts)
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
renderer="$PWD/renderer/render.mjs"
env -i HOME="$tmp" PATH="$PATH" PI_DOABLE_CHROME="$CHROME_BIN" PI_DOABLE_CAPTURE="$renderer" npm_config_offline=true timeout -k 8 420 npm --prefix plugins/pi-doable test
```

## Results and boundaries

- **Context.** Clicking, tapping, or Enter/Space on selectable text identifies a route and semantic field, not a DOM path. The test uses pointer, tap and Enter. **Send selection to Pi** uses the signed-in person’s `AgentConversation.submit` for this session’s main conversation. Exact tested message: `Selection only (no change requested): / · Hero · Heading`. No page copy, proposal or diagnostic in that message. Transcript checked before send and after both refreshes: one exact disclosure, no Widget send entries or proposed replacements. Ordinary chat is separate. Selection alone is not an instruction to edit.
- **Correction.** Select in Edit; verify the shared target beside chat before choosing **Correct text**. This consumes a short-lived context review and rechecks the current selection before issuing a separate correction review. Replacement text stays in the native editor until **Save correction**. The server rechecks the person, access, saved composition, Widget version, route, key and checkpoint, validates recomposed source and requires a single changed English JSON file. `resumeSession` returned three checkpoints: creation by the session worker (session ID), two corrections marked `person` without exposing the person's ID. Authenticated Preview displayed the literal heading and schedule on their separate routes.
- **Focus and pointer.** The native disclosure takes focus. Tab → Send or Tab twice → Correct text. Tab from the editor reaches Save after a change. Escape from disclosure or editor, Cancel, Send and both saves returned focus to Review selection. In a 1280 × 812 split session, the second of two identical paragraphs at the pane edge remained at y = 777.078125 CSS px across two double-clicks with intervening native editing and Cancel. Both selected `tracks · sources · Text`, displayed the correction hint and opened the verified editor via Review → Correct text. The status area reserves space rather than moving the target. Cancellation left the checkpoint unchanged.
- **Refusals.** Changed session, disclosure, actor or editable key; wrong receipt purpose; changed current selection before correction entry or save; Viewer downgrade; worker; old checkpoint; historical-only selection; synthetic directional override. The reused Agenda title stayed context only. Static notices and navigation are also context only. Unsupported renders can refuse the entire snapshot. No claim of arbitrary website support.
- **Host limits.** Pi offers no authoritative pinned signal in the frame. All generated snapshots say **May be stale** and only select; no proposal entry, private bridge or Widget send. Shared picks and view preferences are checkpoint-scoped and untrusted. Reselect after refresh: inherited highlights do not authorize review. Earlier generated or independently authored HTML cannot be retroactively changed. Independent native authors can replace a Widget; Pi does not offer a conditional version write. No fullscreen claim. The inherited device was disabled; attachment path skipped.
- **Other regression runs.** Both typechecks passed. Separate `edit` fixture: dark theme, nine sampled geometry comparisons against Preview, route/width/scroll, pin, retry, restore, branded touch signup. 9,388 ms creation, 9,919 ms chat refresh; 15,486 / 18,426 / 15,566 HTML bytes (49,478 retained). `edit-content` verified SSR and CSS refusals, retry, Personal/foreign denial and independent replacement. `edit-limits` passed oversized refusal, coalescing, revocation, supersession and retained cap. No live Publish or rollback.

### Follow-up: consecutive refreshes and pinned readers (#19)

The seven-version replay uses the same command and synthetic environment above (without `REDESIGN_EVIDENCE`); the captures and three-version table above remain the original run. On the Participant’s pinned Version 1, setting 390 and selecting Field tracks did not change the heading or Fit on a fresh open of Version 2. Next, after the two native corrections and Preview checks, the Editor selected the schedule text via Space with `/agenda`, width 390 and 32 CSS px scroll in a 1280 × 560 window. Two worker edits to the **home** heading preserved all four, with no interaction in the current version. Between them the Participant changed the route, width and selection on pinned Version 3. No inherited highlight was reviewable.

Replacing the selected item with the same copy but a different ID cleared the highlight. After a fresh pick, changing `/agenda` to `/program` returned to the top of `/` without a selection and retained width 390. The public conversation still contained the one original disclosure. Re-run `GENERATION=edit-selection` for the exact assertions.

The server saves a bounded, display-only snapshot in shared Widget state before writing each new version. This is isolated from **ordinary** changes by older frames, not tamper-proof: Pi shares one writable state object. It is not used for review, Send or correction. No prior version's HTML is rewritten. The Widget state and HTML writes are separate operations; a failed version write can leave an unused display entry.

Tested code: `25d80c393ab0be594dc483360b02b0529112ff9f`. One local run, Versions 1–7: 11,588 / 11,616 / 11,618 / 11,594 / 11,594 / 11,610 / 11,615 HTML bytes (81,235 total). Save to Versions 2 and 3: 7,400 / 9,396 ms. Worker request through refresh and review refusal for Versions 4–7: 8,575 / 8,542 / 7,694 / 7,375 ms.
