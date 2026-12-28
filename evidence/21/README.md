# [#21](https://github.com/sdrozdkov/pi-doable/issues/21) · Discover Websites

Playwright captured these unmodified viewports on `4dda064` plus the capture hooks in this commit. The disposable native Pi Roam project contains two synthetic Websites named Studio. Look for **North · city** and **South · rural**; both use the same starter mark.

| Expected state | Desktop Editor · 1280 × 812 | Phone Viewer · 375 × 812 |
| --- | --- | --- |
| Grid · Shared revision screenshots | [Side by side, customized Pi colors](grid-1280.png) | [Stacked, no creation actions](grid-375.png) |
| List · search `STUDIO` | [Two compact favicon rows](list-1280.png) | [Both matches, List focused](list-375.png) |

**Actual: passed, exit 0.** Both images decoded in each view. For `city`, the browser verified a nonuniform 512 × 320 thumbnail and 24 px favicon width. Requesting a thumbnail for the Editor’s saved Personal draft returned no image. The replay also passed empty states, retry, keyboard navigation, Brand and ID filtering, return focus and retained search, unsent comment recovery, release history, brief exit guards, rename, archive and restore.

**Replay update (#21 / #24):** The PNGs above predate per-target status. The current discovery replay also checks Viewer Grid and List when route observations fail, then verifies confirmed absence and unconfigured production in both accessible descriptions. See the [identity replay](../24/README.md#replay) for a disabled target that still has a route. Omit `REDESIGN_EVIDENCE` to preserve these historical PNGs.

## Replay from the repository root

Use a disposable checkout with [plugin and validation dependencies](../../README.md) and [local capture prerequisites](../../plugins/pi-doable/catalog.md#disposable-replay-from-repository-root). Tested with Node 26.15.1, Pi Roam 1.12.0, Docker Compose v2 and Chromium headless shell. Requires Git, OpenSSL, GNU `timeout` and a local Docker daemon.

```sh
(cd renderer && npm ci --ignore-scripts)
export CHROME_BIN=/absolute/path/to/chrome-headless-shell
timeout -k 5 120 env REDESIGN_EVIDENCE=21 CAPTURE=1 WEBSITE_SESSIONS=discovery sh validation/catalog.sh
```

The harness uses temporary HOME, synthetic identities, local TLS and ephemeral loopback ports. Omit `REDESIGN_EVIDENCE` to run without writing PNGs. Dates and relative times vary. Phone is Chromium touch emulation. No physical device, narrow split replay, capture-disabled fallback, stale/revoked image tests, publishing or rollback in this run.

**Historical evidence, separate from this replay:** [independent QA](https://github.com/sdrozdkov/pi-doable/pull/25#issuecomment-8143558723) · [initial static reviews](https://github.com/sdrozdkov/pi-doable/pull/25#issuecomment-8143322874) · [follow-up reviews](https://github.com/sdrozdkov/pi-doable/pull/25#issuecomment-8143986067).
