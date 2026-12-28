# [#27](https://github.com/sdrozdkov/pi-doable/issues/27) · Design System in a creation session

Browser capture: `756f857` (integrated with #26 `f5c1af4`). Upgrade replay: `6fc941e` (after integration `0549ce8`). Real Pi Roam 1.12, disposable project and Git store, Chromium and local Compose. A deterministic Faux provider sends the prescribed tool calls, not a production model. Original synthetic examples only.

[Editor mapping and rights review](review.png) → [approved pin back in the same session, **not** selected](returned.png). The Editor explicitly asks for that version in chat. A [one-off request](attachments.png) uses native references instead. The browser exercises the same generated conference and agenda at 1280×844 and 390×844 CSS pixels on authenticated Preview origins.

| Design | Desktop | Phone viewport | Normal text / action contrast |
|---|---|---|---|
| [Cove Press 1](../../validation/fixtures/cove.json): cream, serif, rust hourglass, square action | [Home](print-home-1280.png) · [Agenda](print-agenda-1280.png) | [Home](print-home-390.png) · [Agenda](print-agenda-390.png) | 12.18 / 5.72 |
| [Cove Press 2](../../validation/design-session.mjs): midnight, monospace, mint diamond, custom rounded action, stacked layout and orbits | [Home](night-home-1280.png) · [Agenda](night-agenda-1280.png) | [Home](night-home-390.png) · [Agenda](night-agenda-390.png) | 15.54 / 12.15 |
| One-off text reference: system sans heading and blue `#273e7f` action; no pin or mark | [Home](reference-home-1280.png) · [Agenda](reference-agenda-1280.png) | [Home](reference-home-390.png) · [Agenda](reference-agenda-390.png) | 13.38 / 10.09 |

Contrast ratios use sRGB relative luminance from the expected color pairs. The replay checks actual computed styles, mapped mark fills and paths, custom action padding and tracking, route navigation, and no horizontal overflow. These are browser viewports, not physical phones.

## Replay

From a disposable checkout with [plugin dependencies](../../plugins/pi-doable/README.md), validation and starter prerequisites installed, Chrome, OpenSSL, Git, Docker Compose v2 and Node ≥26.15.1. Run serially. The live harness isolates HOME and test server; native uploads retain the test device as in [#16](../16/README.md), with coding tools hidden. No changes to real Pi. The capture flag overwrites **only** the synthetic #27 images; omit it to run assertions without capture.

```sh
export CHROME_BIN='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
(cd plugins/pi-doable && timeout 60 npm run check && timeout 60 node --import @earendil-works/pi-roam/v1/testing/register --test --test-concurrency=1 test/design.test.ts test/worker.test.ts)
DESIGN_FLOW=1 timeout -k 10 500 sh validation/catalog.sh
GENERATION=design-upgrade timeout -k 10 240 sh validation/catalog.sh
GENERATION=padding-upgrade timeout -k 10 240 sh validation/catalog.sh
GENERATION=design-session timeout -k 10 500 sh validation/catalog.sh
```

- Public Catalog tests cover rights refusal, upload byte and count limits, invalid mapping (including incomplete commands, open subpaths and out-of-box mark coordinates before pin reservation), same-pin collision, immutable retrieval, role loss and worker denials. Two existing Websites stay pinned until a separate authorized adoption; the existing-site browser replay verifies this with both Editor and Participant, including the mapped WOFF2. A disposable worker harness checks that `Studio@Home` returns both authorized versions, and a literal pin beats a different Brand of the same name.
- In the [Session replay](../../validation/design-session.mjs), the picker rejects an oversized file and recovers after a real browser `FileReader` is deliberately aborted during a multi-file read. The replay checks that no version appeared and no publication control became available before reselection. It corrects a malformed mark, rechecks rights and verifies the exact reselected originals. The script checks no automatic generation, unavailable guidance, rejected legacy starter, ambiguous Brand summaries and exact-pin guidance, Brand mismatch, source-derived `sessionInfo.designSystem`, stable retry and earlier Checkpoint, unchanged shared catalog and denied Release preparation for drafts. No live deployment, rollback, or Personal draft access requested.
- The native one-off upload includes long text and an unsupported binary. The script demonstrates transport and an agreed approximation, **not** a model reading the whole attachment, making a clarification decision or resisting prompt injection. Worker discovery tests check the guidance for truncated and unsupported mentions. Natural-language selection and consent are agent instructions, not inference from a human identity on worker calls. The trusted library independently enforces human publication. Return suggestions are local to the current browser visit; otherwise copy the pin. No vendor import, arbitrary paths or archive unpacking. [Supported mapping and limits](../../plugins/pi-doable/designs.md).

## Unpublished review leave guard

On `642b1a5`, selecting one original and reopening **Design System** produced no confirmation in two disposable browser runs. The `d206f5c` replay passed with Node 26.15.1 and Chromium (`GENERATION=design-session timeout -k 5 350 sh validation/catalog.sh`, no recapture). It cancels reentry after file selection, **Show more** after a rejected mark and **Return to session** beside an existing pin during another review. It checks retained mapping and rights, verifies archived original bytes after correction, and returns without prompting after successful publication and after **Clear**. This checks plugin navigation, not browser reload recovery. The screenshots above are historical.

## Previously pinned Checkpoints

The `design-upgrade` replay requires Git history through `0549ce8`. It runs that reviewed plugin and starter from a disposable archive, publishes the synthetic Cove package, and generates an actual pinned Session draft via the old public contract. It restarts Pi on the current plugin **before the first Edit request**. With just the new layout grammar this failed with “Unsupported layout or styles.” The replay also publishes a previously accepted malformed mark through the old contract and checks that its summary remains readable after upgrade. It checks a newly created Widget and identical `sessionInfo` including pin and Checkpoint. Compatibility requires an exact match to a known generated token sequence for the selected pin. There is no CSS import from the draft into the widget, silent migration, or new shared revision.

## Responsive action follow-up

The historical Night screenshots above used 23px padding. The disposable replay now maps **200px per side** and checks the action bounds, computed padding and document overflow in authenticated Chromium Preview. No screenshots were replaced. With this fixture on `642b1a5`, the 375px viewport showed the action from x=22.5 to 434.55 (200px padding). On `4ffc0ab` the same viewport showed x=22.5 to 352.5 (66px); at 390px it showed x=23.39 to 366.61 (68.64px). At 1280px the bounds stayed x=76.80 to 693.56 with 200px on both runs. Both routes passed at all three widths for each design and the independent reference. The responsive Checkpoint returned an Edit Widget.

The two upgrade runs use the same synthetic custom action on the historical generators. `padding-upgrade` requires `642b1a5` (#27, human rights confirmation); `design-upgrade` uses `0549ce8` (pre-mark). Without the fixed-padding grammar, Edit on the #27 Checkpoint failed with “Unsupported layout or styles.” Both passed with the compatibility change in `f34bca7` on Node 26.15.1, creating a fresh Widget after restart with unchanged pin and Checkpoint. Earlier Checkpoints retain their original CSS, not a retroactive layout fix.
