# [#30](https://github.com/sdrozdkov/pi-doable/issues/30) · Contextual Edit

Tested with the installed Pi Roam **1.12.0**, Node **26.15.1**, Chromium via Playwright and local Compose. A disposable project uses the synthetic River Assembly draft and scripted Faux provider. Desktop is a 1280 × 812 Editor; phone is a 375 × 812 Participant with touch emulation. No live model, external deployment, private project or real Pi account. [#28](../28/README.md) remains history of the replaced forms, not instructions for #30.

| Native capture | Behavior |
| --- | --- |
| [Inline cancel](inline-cancel.png) · [Saved literal](inline-saved.png) | One click puts the native caret in the heading. Escape discards without writing. Enter makes one person Checkpoint, leaving `<i>` literal in both Edit and Preview. |
| [Element prompt](prompt.png) · [Applied](agent-applied.png) | Clicking the Headwaters card outside its text opens a compact prompt at the click. It labels the element and main chat, with the precise context envelope available under disclosure. Explicit Enter creates one user entry. Faux revises only that card; the same Edit refreshes. |
| [Phone edge](phone-edge.png) | Tap at the card’s bottom/right edge. Prompt stays usable in the viewport; × sends nothing. Touch text also has ×/✓, and text long-press targets the whole block without editing copy. |
| [Dark mode](dark-prompt.png) | The prompt uses Pi theme colors without recoloring Website content. |
| [Fallback, desktop](fallback-1280.png) · [phone](fallback-375.png) | An oversized Edit does not hide authenticated Preview or explicit sharing. |
| [Native history](history.png) | A second reader remains on a pinned real Widget version, with no source editor or prompt. Current Edit uses the same Widget and pane IDs across revisions. |

The native replay checks exact identity and sender, one Checkpoint per literal save, route and stable element identifiers, independent Preview, Edit scene access and mixed schedule text runs, ambiguous and reused copy, no actions from shared picks, revoked/worker/incorrect-purpose and stale receipt denials, a fully readable long phone target, rejection of synthetic button clicks, and preservation of an unsent editor as read-only during a concurrent source update, a transient Catalog refresh failure and another person’s first share. Confirmed loss of access clears the editor instead. Dismissal returns focus to its origin or the owned read-only pane. The stock Widget never supplies trusted actions, coordinates or credentials. Latest source is rendered by the same validated inert scene used for retained Widget versions; Preview remains the running application.

## Tested revisions

- `3f627714ccb3fcf84bba1db9ea60a8baa95c2233`: full native contextual replay including delayed and failed authenticated Catalog lookup, immediate freeze at the Checkpoint watch, an explicit recheck, no lost input while access remains, true role-loss cleanup and first sharing while another person types. The Git fixture excludes the old staging base. No new action is armed after recheck.
- `63630f11996e9c655456803359b6a8061d0a4097`: final-scope typechecks and 14 focused public-operation passes (one optional screenshot skip). The Widget-only oversize fallback retains exact v1/v2 history, including after sharing, and denies contextual reads/actions. `edit-limits` verified bounded first-render recovery advice without a pane and independent Preview/Share at desktop and phone widths.
- `18f30a84d8a0d18188fb36dc8be9bee4b65f50d1`: native contextual replay and all direct editing, chat, phone, history and dark-mode captures above. The first inline refresh completed in about 8.9 seconds. The first four Widget versions totaled 43,745 UTF-8 bytes (not including native metadata). These are single local measurements.
- `031e1d41a742d023fe6dfdb7c3a525f13179c6d4`: legacy `edit` replay (route, scroll and viewport, branded and unbranded Preview parity, native reopen/pin/share), both typechecks and 14 focused public-operation passes. The optional discovery screenshot case was skipped without its renderer opt-in.
- `80fdffe`: `edit-limits` and `edit-content`, including the two independent fallback captures. A 1,600-item synthetic site exceeds the Edit size limit. Preview still opened and Share first draft still showed its explicit, non-deploying confirmation at each width. The underlying browser fixture uses direct worker operations with no chat model in that case.
- See the replays below for the applicable artifact and browser seams. A successful render and exact stored revision are always prerequisites for the current-scene read; a typed transient read failure can be retried without a new Widget version or Checkpoint. The focused Catalog tests inject storage-read and post-Widget-write failures at that boundary, not in the rendered app.

## Replay from repository root

Prepare disposable local dependencies as in [#18](../18/README.md). Use serial, bounded invocations, Node ≥26.15.1, Git, Docker Compose v2 and a local Chromium. `validation/live.sh` uses a temporary `HOME`. Without `REDESIGN_EVIDENCE` the replay does not replace captures.

```sh
set -e
unset CAPTURE EVIDENCE REDESIGN_EVIDENCE
export PI_ROAM_ROOT=$(cd plugins/pi-doable/node_modules/@earendil-works/pi-roam && pwd -P)
# Export CHROME_BIN with the local Chromium executable before running.
timeout -k 6 90 npm --prefix plugins/pi-doable run check
timeout -k 6 90 npm --prefix validation run typecheck
GENERATION=edit-selection REDESIGN_EVIDENCE=30 timeout -k 6 330 sh validation/catalog.sh
GENERATION=edit-limits REDESIGN_EVIDENCE=30 timeout -k 6 330 sh validation/catalog.sh
GENERATION=edit timeout -k 6 330 sh validation/catalog.sh
GENERATION=edit-content timeout -k 6 330 sh validation/catalog.sh
(
  tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
  cd plugins/pi-doable
  env -i HOME="$tmp" PATH="$PATH" npm_config_offline=true timeout -k 6 90 node \
    --import @earendil-works/pi-roam/v1/testing/register --test --test-concurrency=1 \
    test/edit-scene.test.ts test/edit-scene-retry.test.ts test/edit-actions.test.ts test/catalog.test.ts
)
```

## Scope and limits

Pi 1.12.0 cannot put trusted controls into its opaque Widget frame. This version keeps the real Widget for history and projects the same verified scene in Edit for trusted actions. Its clipped shadow tree uses an adopted stylesheet like Pi’s native text editor; no exception to host CSP. History and shared, stale or legacy snapshots do not authorize operations; a browser pin is a presentation guard, not evidence of someone's screen. If only the interactive scene exceeds its budget, the supported native Widget remains available as read-only. Preview and Share are independent sidebar actions. No change to Preview recovery or release behavior. Faux exercises native message attribution and routing, not model understanding. The phone run checks touch and viewport clamping, with a smaller viewport as a keyboard-layout proxy; it does not simulate a physical OS keyboard. Retained Widget versions remain session-visible and subject to native grants, which can outlast membership changes.
