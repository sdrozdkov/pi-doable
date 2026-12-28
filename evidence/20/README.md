# [#20](https://github.com/sdrozdkov/pi-doable/issues/20) · Authenticated Preview after idle

Fresh Playwright replay of `4dda064` plus capture hooks. Disposable Pi Roam 1.12.0, synthetic members and websites, local TLS and real Compose-backed TanStack Start. Viewport screenshots without browser chrome, except for the native Shared revision panel (element capture).

| Phone · 375 × 812 touch emulation | Desktop · 1280 × 812 |
| --- | --- |
| Open Studio · [expired Personal draft link](expired-375.png) → [renewed, awaiting click](renewed-375.png) | Open Studio · [other editor’s live Personal draft](live-1280.png) |
| [Resumed Personal draft](resumed-375.png) → [second route](details-375.png) | Broken page · [Viewer prepares the Shared revision](shared-1280.png) |
| Broken page · [Participant recovery options](repair-375.png) | |

## Replay from repository root

Use a disposable checkout with Git, OpenSSL, a local Docker Compose v2 daemon, [plugin dependencies](../../plugins/pi-doable/README.md) including trusted Pi Roam, and Chromium. Tested with Node 26.15.1 and Chrome for Testing 159. Run serially; the catalog fixture allocates ephemeral ports. Leave `EVIDENCE` unset.

```sh
(cd validation && npx --yes pnpm@10.30.0 install --frozen-lockfile && npm run typecheck)
export CHROME_BIN=/absolute/path/to/chrome-headless-shell
timeout -k 10 360 env DRAFTS=1 REDESIGN_EVIDENCE=20 sh validation/catalog.sh
```

Omit `REDESIGN_EVIDENCE` to run without captures. Synthetic revision IDs vary. This build labels a private Personal draft “My session draft”; it does not demonstrate a session-visible draft.

## Expected → observed · replay passed

- Saving should update only the caller’s Personal draft Preview. “Ink on paper” and “Bookbinding by hand” appeared in separate tabs with open sockets and unchanged shared refs. An unauthenticated draft request returned HTTP 403. Revoking the Editor closed their socket and returned 403 on reload.
- Idle should stop draft containers and require renewal. With a 16 s idle setting the containers stopped, reload was denied and Pi showed expiry. **Resume preview** opened no tab; **Open draft in new tab** restored “Ink on paper”. Navigation to details and back worked. A separate 375 × 240 details tab retained its route and scroll (24 → 24 px) on manual reload after renewal, not automatic restoration in the new tab. The saved heading survived a Pi restart.
- An application render failure should allow retry but restrict repair. Both roles saw Retry on the same Shared revision; only the Participant could request a repair prompt. Staging history showed no releases.

Scope: [draftFlow](../../validation/drafts.mjs), including editor clock skew and an intentionally broken starter. No physical phone, actual device sleep, integration replay, Publish test or comprehensive public fallback audit.

Historical evidence, not this run: [static review](https://github.com/sdrozdkov/pi-doable/pull/25#issuecomment-8140574712) · [follow-up review and independent QA, including expiry gestures and local mock integrations](https://github.com/sdrozdkov/pi-doable/pull/25#issuecomment-8141138927).
