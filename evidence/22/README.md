# [#22](https://github.com/sdrozdkov/pi-doable/issues/22) · Rename, archive and restore a Website

**Discovery replay passed (exit 0)** on `4dda064` plus capture hooks. Playwright drove a disposable Pi Roam host with synthetic accounts and ephemeral loopback ports. These Websites were **not published**. Deployment checks are separate below.

| Expected | Observed · Editor 1280 × 812 unless noted |
| --- | --- |
| Rename the Website, not its session | [Catalog and mounted composer](renamed-1280.png) changed from Studio to Downtown with ID `city`. [After reload](session-1280.png), Website sessions still listed Studio. |
| Reject stale archive; require confirmation | An older tab showed [“Website changed. Refresh and retry.”](stale-1280.png). Playwright checked the native dialog for Downtown, `city` and “remain live”, canceled once, then confirmed. |
| Hide from default search; retain authorized access | After reload `city` returned no default matches for either role. In Archived websites, the [Viewer at 375 × 812](archived-375.png) could open staging history (empty), but only the [Editor](archived-1280.png) had Restore website. |
| Preserve work and recover | While archived, operation assertions matched the original session ID and saved Personal draft heading. Guidance remained available to the explicitly selected bound session, not its sibling. [After restore and reload](restored-1280.png), Downtown appeared alongside Studio · rural. Recovery also passed with no active Websites. |

## Replay from the repository root

Use Node 26.15.1, Git, OpenSSL, `timeout`, Chromium and [plugin dependencies](../../plugins/pi-doable/README.md) installed locally under the plugin, including Pi Roam 1.12.0. A symlink to another checkout’s entire plugin `node_modules` failed host startup; install in place. With no other smoke flags set:

```sh
(cd validation && npx --yes pnpm@10.30.0 install --frozen-lockfile)
export CHROME_BIN=/absolute/path/to/chrome-headless-shell
timeout -k 4 90 env WEBSITE_SESSIONS=discovery REDESIGN_EVIDENCE=22 sh validation/catalog.sh
```

Omit `REDESIGN_EVIDENCE` to run [the assertions](../../validation/discovery.mjs) without replacing these six viewport PNGs. “No screenshot” is the expected thumbnail fallback with `CAPTURE` unset. Phone is Chromium touch emulation. No host restart while archived, full suite, production access or external deployment in this replay.

## Earlier deployment and review evidence · not rerun here

[Recorded QA](https://github.com/sdrozdkov/pi-doable/issues/22#issuecomment-8144387555) reported unchanged Git refs, receipts and live URL in the authenticated tab through rename and archive. Stock local staging check with the deployment fixture prerequisites: `DRAFTS=1 PUBLISH_FLOW=identity sh validation/catalog.sh`.

A **separate custom two-release test**, not part of that command, denied Viewer rollback and kept release two live on cancel. Explicit rollback while archived restored the first artifact at the same URL; intentional release changes required fresh staging authorization. Earlier operation tests covered concurrent rename, permissions and confirmation. See [review history](https://github.com/sdrozdkov/pi-doable/pull/25#issuecomment-8144150243) and [final review](https://github.com/sdrozdkov/pi-doable/pull/25#issuecomment-8144393492).
