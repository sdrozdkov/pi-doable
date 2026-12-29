# [#28](https://github.com/sdrozdkov/pi-doable/issues/28) · Review and correct in Edit

**Tested revisions**, based on `1d8fcf32a29d8e424a1c593469710cd2f6988114`:

- `a2831c189dcf5def748bc37daa70c3801c44bbe9` — `edit-selection` captures and the initial `edit` capture attempt.
- `1ab2ed32858b41765c671fcbf262d2bc5f9732a7` — successful `edit` rerun, reopened and closed captures. Same product code; the only change awaited first input in the unrelated failed-Edit replay.
- `8c56cfe227d7f2c53ad55bd0006477d5b25e8e2e` — `edit-limits` captures, typechecks, Catalog tests, generation and navigation checks; omits absent `edit` metadata for unbound sessions and worker reads.
- `754cd2abb0678eca4bbda533f22e457912e2ad03` — discovery replay log now names the sidebar assertion; no change to selectors or product.

Pi Roam 1.12.0, Node 26.15.1, Playwright Chromium, local Compose. Disposable project, scripted Faux chat provider, synthetic River Assembly composition and roles. No live model, private project, installed Pi data or external deployment. Desktop is an Editor at 1280 × 812; phone is a Participant at 375 × 812 with touch emulation.

## Browser walkthrough

All captures were visually checked from the live host. Assertions run against accessible UI, the public Widget, conversation and Catalog contracts and authenticated running Preview, not image comparisons.

| Capture | Observed and tested |
| --- | --- |
| [Full split](split.png) | Generation calls native Open on `edit.pane`. The native Edit region contains Pi’s actual HTML Widget beside the transcript; disclosure remains below input without actions. Local Text target displays an unverified sample. Context, Escape and Clear highlight are exercised separately. |
| [Review](review.png) | Only a person choosing **Review selection** gets verified route/field, recipient and exact disclosure. Enter sends that one message to this session. A changed pick invalidates an open review without retargeting. |
| [Correction](proposal.png) | The original and plain-text replacement are in the native toolbar, not Widget state. Save is a separate operation. Focus, cancellation, duplicate text and double-click near the lower edge are exercised. |
| [Saved](saved.png) | After two saves, Version 3, `/agenda`, correct schedule key and highlight. Review regains focus. Checkpoint history has exactly two new person entries. The running Preview shows both edits literally. |
| [Drawer](drawer.png) → [Touch](touch.png) → [Before Cancel](mobile-cancel.png) | **Projects and sessions → Session draft → Show Edit** opens the same Edit target. Tap to select, review and type. Cancel leaves the checkpoint untouched. No virtual keyboard geometry is simulated. |
| [Pinned](pinned.png) | The other reader remains at Version 1, with Pi’s Go to newest and no Review selection. Historical picks cannot replace current review or typed corrections. |
| [Reopened](reopen.png) → [Closed](closed.png) | Restore and retry do not reopen a closed tab. The native reference and an explicit open use the same Widget and version. In dark mode, closing Edit still leaves Preview and explicit sharing in the sidebar. |
| [Failed Edit, desktop](fallback-1280.png) · [phone](fallback-375.png) | The generated 1,600-item site exceeds the Widget limit. No Show Edit. Preview opens successfully for each person; Share first draft remains available. The replay separately exhausts a two-version budget and checks stale review is disabled. |

[Selection replay](../../validation/selection.mjs) checks forged labels and invalid keys, no automatic actions or focus on shared data, concurrent picks, wrong recipient/message, wrong purpose, another actor, worker and Viewer denial, stale receipts, no proposal in chat and no Widget sends. It checks context-only reused titles, keyboard-only correction, two unattended refreshes retaining selection/scroll/width, removal of a mapped key and removal of a route. [Edit replay](../../validation/generation.mjs) also exercises the in-pane Share confirmation (dismissed), explicit sidebar confirmation, read-only Shared revision, return to a Session draft, old checkpoints and raw Widget access. [Failure replay](../../validation/edit-session.mjs) covers oversized output, concurrent retries, superseded rendering and access loss.

### Measurements

In `edit-selection`, seven complete HTML versions totaled 92,491 bytes (13,196–13,226 each), excluding state and Pi metadata. Save activation to visible refresh took 8,403 and 8,893 ms. Four subsequent refreshes took 7,396–7,994 ms each. In `edit`, generation to first Edit took 8,896 ms; three versions totaled 54,226 bytes. These are single local runs, not latency guarantees. `edit` compared geometry to actual Preview at Fit, 390 and 768 CSS px. The initial `edit` capture on `a2831c1` timed out (30 seconds, `compare`, `validation/edit-session.mjs`) waiting for the running Preview’s Agenda heading after following its link. The same command passed on a fresh run on `1ab2ed3`, including all six route/width comparisons. No assertion or timeout was relaxed; the cause is unconfirmed.

## Reproduce

Use a disposable checkout prepared as for [#18](../18/README.md): trusted installed Pi Roam package, plugin and validation dependencies, Git, local Compose v2 and Chromium. Run serially from repository root; `validation/live.sh` creates a temporary HOME. Set `CHROME_BIN` to a local Chromium executable. Omit `REDESIGN_EVIDENCE` to leave captures unchanged. The capture commands target only this directory.

```sh
set -e
unset CAPTURE EVIDENCE REDESIGN_EVIDENCE
export PI_ROAM_ROOT=$(cd plugins/pi-doable/node_modules/@earendil-works/pi-roam && pwd -P)
timeout -k 6 90 npm --prefix plugins/pi-doable run check
timeout -k 6 90 npm --prefix validation run typecheck
for mode in edit-selection edit edit-limits; do
  GENERATION=$mode REDESIGN_EVIDENCE=28 timeout -k 6 360 sh validation/catalog.sh
done
for mode in 1 rail discovery; do
  WEBSITE_SESSIONS=$mode timeout -k 6 360 sh validation/catalog.sh
done
GENERATION=1 timeout -k 6 360 sh validation/catalog.sh
(
  tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
  cd plugins/pi-doable
  env -i HOME="$tmp" PATH="$PATH" npm_config_offline=true timeout -k 6 360 node \
    --import @earendil-works/pi-roam/v1/testing/register --test test/catalog.test.ts
)
```

The focused Catalog suite passed seven tests; its optional screenshot-renderer test was skipped without `PI_DOABLE_CAPTURE`. `WEBSITE_SESSIONS=1` passed during the UI slices, including delayed first input and a 375 px Participant. Archiving a running disposable conversation can log native “session closed” notices. The oversized fixture uses direct worker calls without a chat model, so its desktop capture also shows Pi’s model availability notice.

## Original regression notes for independent QA (pre-review revisions above)

`validation/selection.mjs` checks zero buttons in the disclosure container and no disclosure in the conversation before **Send**. It verifies exactly one disclosure after Send and again after Save, Preview and unattended refreshes. `edit-limits` checks the disclosure at first input on both widths. The split and closed captures show the entire composer. Session readers may still see native transcript reference controls **in the transcript**.

The accessible names **Preview session draft**, **Share first draft**, **Website: name · ID** and **Session draft by Pi** remain intentional. For the independent fallback use [sidebar/options](../../validation/session-options.mjs) on mobile before looking for those names; in Edit scope to the **Website Edit** region, not the composer. `validation/rail.mjs` and `validation/discovery.mjs` look for Website by name on desktop, now in the sidebar; the discovery log now names the sidebar. No old “Review selection beside chat” locator remains. `validation/live.mjs` still compares `.widget` IDs to verify actual snapshot reuse, not to open the pane. `design-session` and `iterate` now expand the sidebar for Preview; those two longer replays and `bindings` remain for independent rerun. The `GENERATION=reconnect` branch in `validation/iteration.mjs` still specifically requires **Resume session draft preview** after the renderer exhausts restarts. Verify the phone drawer retains that label across dismissal and reopening. We did not relax the recovery check to accept the initial Preview label.

## Post-review replay changes (`f47a9b1`)

The captures and measurements above remain from their original revisions. To check the new assertions **without replacing captures**, use the same environment as above, unset `REDESIGN_EVIDENCE` and run `GENERATION=<mode> sh validation/catalog.sh` separately for each mode:

- `edit-selection`: confirm the disclosure and retained-history warning in the entire native below-input slot, with no buttons or links there. The other reader changes the pick during disclosure and again during typing. The focused content stays mounted; stale actions are unavailable and typed copy is read-only. Cancel and Escape return focus to **Review selection**.
- `edit-limits`: check the same slot on both widths after failed rendering. Require a positive retry flag for the oversized render error. At the terminal cap the pane directs readers to Preview without suggesting Retry.
- `bindings`: dismiss and reopen the 375 px drawer after sharing. The rail can still appear visible while sliding out, so wait for dismissal before reopening it. Tap the named Website, remove only the Session binding and check that the Personal binding remains.

### Direct-entry timing control

Run `node validation/disclosure-control.mjs` to check the assertion itself in Chromium. It must reject each warning delayed by 500 ms and a sibling button or link outside the notice, and accept both timely warnings without actions. Then run `GENERATION=edit-limits sh validation/catalog.sh` for the actual host: on both widths the replay samples both warnings concurrently as soon as Playwright observes the textbox, without waiting for either warning. This checks observed input availability, not frame-by-frame rendering.

## Boundaries

- The `pane` is a session-local native thing; it has no source, permissions to operate on the draft, or mutable target of its own. The session catalog resolves the binding; Pi’s `HostedView` renders `widget` with native history. The raw Widget (new name **Edit snapshot**) still opens by reference, without the toolbar. On older sessions ask Pi to open Edit to acquire the wrapper. A retryable rendering problem is retried via **Retry Edit** in conversation, not by mounting the pane or interacting with a pick.
- Stock Pi 1.12 does not offer trusted toolbar injection inside the frame, pixel anchors, a standard Coding `SessionParts` header, or Widget fullscreen. The native toolbar adjoins Widget history. The native transcript badge can still read “Shown” immediately after close; the replay waits for the actual Widget to detach. The standard Coding sidebar supplies independent navigation. No change to Pi or the sandbox. Navigating to an Edit thing directly may occupy the main view instead of a split.
- A reader can change shared state, a writer can replace HTML, and retained versions can outlast membership. A highlight is not a private selection. **Verified context** means validated against saved source, not proof of who picked it. Clear highlight is local. Pinned history is a UI guard, not a claim that a server can attest a person's screen. Server checks still apply to every native operation. See [Edit guidance](../../plugins/pi-doable/drafts.md#edit-beside-chat).
- Faux exercises real tool routing, not model adherence. Tests do not establish physical device behavior, iframe-to-host focus transfer, or confidential Widget history. Publish and rollback are separate and unmodified.
