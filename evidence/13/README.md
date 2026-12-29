# [#13](https://github.com/sdrozdkov/pi-doable/issues/13) · Upgrade to Websites

**Passed on `4dda064` plus capture hooks.** The catalog title should change, not the author's words. Playwright saw **Landing sites** on `f75263b`, then **Websites** after switching plugin and starter and restarting the same disposable Pi Roam host. The original website, comment and the Participant’s Personal draft were seeded through authenticated operations before restart, not recreated afterward.

| Participant · 375 × 812 touch emulation | Viewer · 1280 × 812 |
| --- | --- |
| [Original website in Websites](workshop-375.png) | [Original alongside the newly created sibling](catalog-1280.png) |
| [Shared preview](shared-375.png) | [Shared preview after sibling creation](shared-1280.png) |
| [Participant’s Personal draft](draft-375.png) | |

Both roles found **Landing sites workshop**, opened its shared heading and exact goal “How to write about landing sites.” in a separate-origin tab, and saw “Keep the workshop title.” in Pi (below the phone crop). The Participant opened **Workshop draft** with the same goal and created **Another workshop**. The Viewer had no **Edit session draft** button. The legacy negative check names **New website**, not today's **Create from brief**; the desktop image shows the latter absent, not an authorization test. Card thumbnails were disabled.

## Replay from the repository root

Use a trusted full checkout with [upgrade prerequisites](../../plugins/pi-doable/catalog.md#disposable-verification), installed plugin and validation dependencies, local Docker Compose and `timeout`. Tested with Node 26.15.1, Chromium headless shell, synthetic accounts, temporary Pi state and ephemeral loopback ports.

```sh
unset EVIDENCE
export CHROME_BIN=/absolute/path/to/chrome-headless-shell
node --check validation/upgrade.mjs && sh -n validation/live.sh
(cd validation && npm run typecheck)
REDESIGN_EVIDENCE=13 UPGRADE_SMOKE=1 timeout -k 5 175 sh validation/catalog.sh
```

Syntax and typecheck passed. Browser exit 0: `PASS upgrade participant`, `PASS upgrade viewer`. Omit `REDESIGN_EVIDENCE` to skip the five viewport PNGs. Synthetic revision IDs and times can vary.

This replay covers one upgrade, not fresh-project setup, release history, deployment, physical devices or a full terminology audit. Earlier work, separate from this run: [QA and compatibility results](https://github.com/sdrozdkov/pi-doable/issues/13#issuecomment-8138788221) · [static review](https://github.com/sdrozdkov/pi-doable/pull/25#issuecomment-8138726225).
