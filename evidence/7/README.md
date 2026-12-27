# #7 · Publish a draft to local staging

Playwright viewport captures from the real Pi Roam plugin on a disposable test host, invited test identities and loopback TLS. The app is a built TanStack Start site on Docker Compose, not the development server. No model, external account, public route or live Pi installation.

- [Participant checks the exact candidate on a 375 px phone](confirm-phone.png)
- [Healthy release and matching revision](released-phone.png)
- [Viewer opens staging on desktop](live-desktop.png)
- [Second promotion blocked by the health gate](health-phone.png)

## Replay from the repo root

Use the [catalog replay prerequisites](../2/README.md) (Pi Roam 1.12.0, compatible Node, plugin dependencies including TypeScript and type packages), recent Git, OpenSSL, local Docker with BuildKit and Compose v2, and Chromium. Allow room for concurrent Compose networks and builds. All published ports are dynamically allocated loopback ports.

Install dependencies **inside the trusted plugin copy** before launching Pi. In particular, `htmlparser2` must resolve from `plugins/pi-doable/node_modules`, not an ancestor directory. Native Node tests can pass with an ancestor installation that Pi rejects at startup. If using the trusted runtime alternative from the catalog prerequisites, also install `htmlparser2@6.1.0` and its dependencies plugin-locally.

```sh
(cd plugins/pi-doable && npm install --ignore-scripts && npm ls --depth=0 htmlparser2)
export PI_ROAM_ROOT="$(cd plugins/pi-doable/node_modules/@earendil-works/pi-roam && pwd -P)"
export CHROME_BIN=/absolute/path/to/chrome-headless-shell
(cd plugins/pi-doable && npm run check && PUBLISH_SMOKE=1 node --import @earendil-works/pi-roam/v1/testing/register --test test/publish.test.ts)
(cd validation && npx --yes pnpm@10.30.0 install --frozen-lockfile && npm run typecheck && EVIDENCE=1 PUBLISH_SMOKE=1 npm test -- publish.test.ts)
```

Omit `EVIDENCE` to leave captures untouched. The tests remove their own temporary repositories, Compose projects and tagged release images on normal exit; Docker build cache may remain. Hashes and image IDs change on replay.

## Assertions and limits

- Authenticated operations: reject forged production target and unreviewed candidate, secret-like copy, revoked Participant even with a thing-level grant, stale shared and draft inputs, competing copy conflicts, type/build failures and a broken internal link. Preserve a concurrent unrelated site. Compare the confirmed commit and digest with Git HEAD and the actual running image, revision label, non-root user, read-only root and empty mount list.
- Browser: select staging, check without advancing shared, confirm, verify Git revision and matching rendered content in an invited Viewer's separate tab. Worker has no publish method. No launch cookie means HTTP 403. Visit details. Save and open a changed draft; reload staging to verify unchanged content. For the second confirmation the disposable host supplies a relay that responds HTTP 503 **only to the new rollout**. Check the failure shown in Pi, merged source and previous working live page after reload. No UI or operation is stubbed.
- Phone is Chromium emulation. The fault is controlled, not a daemon crash. No coverage claim for durable jobs, production, external integrations, rollback or exhaustive link and secret scans. See [configuration and limitations](../../plugins/pi-doable/publishing.md).
