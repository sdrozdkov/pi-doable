# #1 — Shared starter preview

Playwright screenshots from one passing run of `validation/browser.test.ts` at `3c0e7d5`, using disposable Pi Roam 1.12.0 invitations and a Compose-hosted TanStack Start site. Read each row left to right.

| Invited collaborator | Pi session after Prepare preview | Newly opened preview tab | Same tab after source edit |
| --- | --- | --- | --- |
| Viewer · 1280 × 812 | ![Desktop session](viewer-session.png) | ![Desktop starter](viewer-starter.png) | ![Desktop edit](viewer-edit.png) |
| Participant · 375 × 812 touch emulation | ![Mobile session](participant-session.png) | ![Mobile starter](participant-starter.png) | ![Mobile edit](participant-edit.png) |

The harness edits `hero.en.json` in the disposable starter, not via chat. Both tabs showed “Changed in session” without a manual refresh. The screenshots show page content only. The test separately asserted the distinct preview origin, absent opener, anonymous denial, open HMR connections, socket closure and HTTP 403 after project role removal. It also checked inherited device and coding tool restrictions and site container safeguards. This is a shared preview, not a session draft, physical phone test, logout test or worker sandbox certification.

## Replay

Use a clean disposable checkout of the evidence commit, Docker Compose, Node 26, OpenSSL and the installed runtime and Chromium headless shell. Set the paths below to the local equivalents. The patch temporarily moves the relay's loopback binding to **45174** (must be free) and adds screenshot calls. Running this overwrites the six PNGs.

```sh
export PI_ROAM_ROOT='/absolute/path/to/node_modules/@earendil-works/pi-roam'
export CHROME_BIN='/absolute/path/to/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell'
(
  set -e
  (cd validation && npx --yes pnpm@10.30.0 install --frozen-lockfile)
  git apply evidence/1/capture.patch
  trap 'git apply -R evidence/1/capture.patch' EXIT
  (cd validation && COMPOSE_SMOKE=1 node_modules/.bin/vitest run browser.test.ts)
)
```

Expected: `PASS: anonymous denial, both launches, edit, socket and HTTP revocation` and one passing Vitest test. The test tears down its own Compose project; no live Pi installation or real account is needed.
