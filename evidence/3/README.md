# #3 · Edit and resume a session draft

Playwright viewport captures from one run on a disposable Pi Roam test server with invited identities, a bare Git repository and real Docker Compose TanStack Start apps. Both sessions started from **Open Studio**, base `37aecc23` in this run. The authenticated previews were already open when the people saved; no reload during these edits. No real accounts, model login, production credentials or public endpoints.

| Participant · Chromium touch 375 × 812 | Editor · Chromium 1280 × 812 |
| --- | --- |
| [Reviewed and saved “Ink on paper”](saved-375.png) | [Saved “Bookbinding by hand”](saved-1280.png) |
| [Live phone preview](live-375.png) | [Live desktop preview](live-1280.png) |

## Replay from the repo root

Use Node compatible with Pi Roam 1.12.0, Git, OpenSSL, Chromium, and Docker Compose v2 with a local daemon able to mount the temporary directory. Resolve plugin dependencies as in [#2](../2/README.md): install the development dependencies, or link `plugins/pi-doable/node_modules/@earendil-works/pi-roam` to the trusted installed runtime alongside TypeScript and the declared type packages. Do not install this plugin into your live Pi for the test.

```sh
export PI_ROAM_ROOT="$(cd plugins/pi-doable/node_modules/@earendil-works/pi-roam && pwd -P)"
export CHROME_BIN=/absolute/path/to/chrome-headless-shell
(cd plugins/pi-doable && npm run check && npm test)
(cd validation && npx --yes pnpm@10.30.0 install --frozen-lockfile && npm run typecheck && DRAFT_SMOKE=1 EVIDENCE=1 npm test)
```

For the browser alone: `CATALOG=1 DRAFTS=1 EVIDENCE=1 sh validation/live.sh .`. Omit `EVIDENCE` to avoid replacing screenshots. The fixture allocates dynamic ports (the unrelated plugin starter method test needs 49287). IDs and base commit vary. See [Owner setup, limits and interfaces](../../plugins/pi-doable/drafts.md).

### Current replay (#26)

The captures above are historical. At `b7d8243`, `DRAFTS=1 sh validation/catalog.sh` passed with Node 26.15.1, emulated Chromium and disposable local Compose, without recording new images. The separate private work here is now called a **Personal draft**. The replay seeds existing Websites in disposable Git, not through production creation. While an old Review response is held, Summer Studio advances shared HEAD without opening another Catalog. The Editor refreshes, sees Summer, switches to Winter Studio and back, and verifies both the newer Shared revision and unchanged unsaved text.

## Assertions and limits

- Authenticated operation tests check separate detached worktrees for two people and two sessions, shared refs unchanged, stale writes and path traversal refused, session-local suggestions, reload and Viewer downgrade. The gateway test checks wrong-host launch and cookie rejection.
- Browser test opens a seeded site and opens two private drafts concurrently. The Participant accepts a suggestion submitted through the real worker operation; no LLM transcript or model behavior simulated. The worker cannot directly read or save private drafts. The Editor edits manually. The two live headings differ, Vite sockets remain open, and shared refs do not move. A Viewer has no editor and a URL without the preview cookie returns 403. Revocation closes the Editor socket and denies HTTP.
- The test inspects the fixture's actual containers (1 CPU, 1 GiB each, non-root, read-only root), rejects a third launch at capacity two, waits for the 16-second idle policy, verifies both projects stop, then reopens the Participant draft before and after a Pi test-server restart. A second session in the **same browser profile** opens the original copy while the first still serves “Ink on paper” after reload.
- This is copy editing, not arbitrary code editing or release. The restart is a Pi host restart, not power loss, OS reboot or a Docker daemon failure. Local TLS uses a disposable self-signed certificate and emulated DNS. Phone-size Chromium is not a physical phone. Trusted team only: native permissions and worktrees do not sandbox agents with machine access.
