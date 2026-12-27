# #9 · Publish to local production

Unmodified Playwright viewport captures on a disposable Pi Roam test server. All identities were local test invitations. Both sites ran from real TanStack Start images in private Docker Compose projects; **production is a local simulation only**.

- [Editor checks Open Studio and confirms a specific commit](confirmation.png)
- [Viewer reads the matching release record after Pi restarts](receipt.png)
- [Open Studio after publishing Field Notes and restarting Pi](after-restart.png)

## Replay from repository root

Follow [catalog prerequisites](../2/README.md) and [publishing dependencies](../7/README.md): compatible Node and Pi Roam 1.12.0, recent Git, OpenSSL, local Docker with BuildKit and Compose v2, Chromium. In a trusted checkout install the plugin's development packages, or link the trusted installed Pi runtime as `plugins/pi-doable/node_modules/@earendil-works/pi-roam` with TypeScript, type packages and **htmlparser2@6.1.0 plus its dependencies installed plugin-locally**.

```sh
export PI_ROAM_ROOT="$(cd plugins/pi-doable/node_modules/@earendil-works/pi-roam && pwd -P)"
export CHROME_BIN=/absolute/path/to/chrome-headless-shell
(cd plugins/pi-doable && npm run check && node --import @earendil-works/pi-roam/v1/testing/register --test test/production.test.ts)
(cd validation && npx --yes pnpm@10.30.0 install --frozen-lockfile && npm run typecheck && EVIDENCE=1 PRODUCTION_SMOKE=1 npm test -- production.test.ts)
```

Omit `EVIDENCE` to leave the captures intact. The fixture uses dynamic loopback ports, local TLS and Chromium hostname mapping. It sets `PI_DOABLE_PRODUCTION=local` only inside the disposable host. Normal exit removes its own projects, tagged images and temporary files. Docker build cache may remain. Commit IDs, digests, times and request IDs vary.

## Assertions and limits

- Authenticated operation tests use the Pi kind harness, disposable Git and the staging CLI/relay substitute. They check disabled and unknown targets, stale project role despite a thing grant, wrong revision/request, intervening shared update, same-request retries, two different Editors racing, exact-target binding policy and revocation at confirmation.
- Browser test uses real Compose. A worker reference in an Editor session exposes no publish methods. Checking leaves Git unchanged, each confirmation advances HEAD to the displayed candidate, and an unlaunched browser cannot reuse the Viewer URL. The first Viewer tab still renders Open Studio after Field Notes goes live separately. After Pi restart the Viewer can relaunch and read the receipt; a repeated authenticated Editor request returns that receipt without replacing the running container, adding a record or changing HEAD.
- This tests Pi restart with Docker still running, not power loss, interruption during the descriptor switch, daemon recovery, rollback, public deployment, real integration traffic or model behavior. See [setup and recovery boundaries](../../plugins/pi-doable/publishing.md).
