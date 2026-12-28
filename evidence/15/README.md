# [#15](https://github.com/sdrozdkov/pi-doable/issues/15) · Native Website sessions and binding

Fresh Playwright replay on `4dda064` plus capture hooks only. Disposable Pi Roam 1.12.0, synthetic Editor and Participant, ephemeral loopback ports. Unmodified Chromium viewports:

| Editor · 1280 × 812 | Participant · 375 × 812 |
| --- | --- |
| [Already-open Website idea chat gains the Studio button below the composer](bound-1280.png) | [Resume First concept without permission to start a session](sessions-375.png) |
| [Grouped native Rename and Archive while editing a sibling](actions-1280.png) | [Gallery sessions offered while Studio stays bound](offer-375.png) |

## Replay from the repository root

Use a disposable checkout without credentials, Node 26.15.1, Git, OpenSSL, Chromium headless shell and `timeout`. Install [plugin dependencies](../../plugins/pi-doable/README.md) locally (not a symlink to another checkout's node_modules), plus the locked validation and renderer dependencies.

```sh
(cd validation && pnpm install --frozen-lockfile && npm run typecheck)
(cd renderer && npm ci --ignore-scripts)
export CHROME_BIN=/absolute/path/to/chrome-headless-shell
export PI_DOABLE_CHROME="$CHROME_BIN" PI_DOABLE_CAPTURE="$PWD/renderer/render.mjs"
(cd plugins/pi-doable && timeout 60 node --import @earendil-works/pi-roam/v1/testing/register --test test/catalog.test.ts)
REDESIGN_EVIDENCE=15 WEBSITE_SESSIONS=1 timeout -k 5 140 sh validation/catalog.sh
```

Omit `REDESIGN_EVIDENCE` to run without captures. The renderer is for the optional Catalog thumbnail test, not the session flow.

## Expected → observed

Validation typecheck passed. Catalog tests **6/6**: duplicate names required an ID and selection left a general session unbound. [Session replay](../../validation/sessions.mjs) **16 PASS**:

- Start without a form or automatic turn → empty conversation; creation updated the mounted composer and Studio reopened after restart. Failed confirmation stayed retryable; exactly one concurrent confirmation bound the session.
- Preserve navigation and edits → cancel kept unsaved text, confirmed Archive removed only the active row, sibling rename survived. In a real desktop split the Website button fit at x376–532 inside x304–604.
- Keep sessions separate → In a new Website session, the Participant’s Personal draft started from the latest Shared revision. In the original Website session, the Editor still saw “Studio” after the Participant saved “Private idea”. After opening Gallery by name and returning to Studio, the Participant reopened that Personal draft. The list omitted a private Website session, the archived row disappeared and revocation hid Website cards.

No model configured; selection used the authenticated worker operation. Preview of the Personal draft deliberately unavailable (retry, no fallback). Pi emitted session-closed diagnostics during archive; final checks passed. Phone emulation only; no deployment, physical device or long-idle test.

Historical context, not this run: [independent QA summary](https://github.com/sdrozdkov/pi-doable/issues/15#issuecomment-8139736549) · [PR #25 review fixes](https://github.com/sdrozdkov/pi-doable/pull/25).
