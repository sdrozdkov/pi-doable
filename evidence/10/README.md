# #10 · Inspect releases and roll back

Unmodified Chromium viewport captures from a disposable Pi Roam host with local test invitations, real Git revisions, Docker Compose and the TanStack Start site. **Production is a private local simulation only.**

1. [Viewer opens the newer release](before.png) — Sunday clay club.
2. [Editor sees a failed rollback and the previous route](failed.png) — the disposable host temporarily lacks the Compose template. A new Viewer launch still renders Sunday clay club.
3. [Editor reviews the original image and replacement target](confirmation.png) — the subsequent rollback has only the trusted Compose template and relay available, not the build inputs.
4. [Viewer reads the successful and failed attempts after restart](history.png) and [opens the restored release](restored.png) — Saturday print club.

## Replay from the repository root

Use the [catalog prerequisites](../2/README.md) and [publishing dependencies](../9/README.md): compatible Node, Pi Roam 1.12.0, recent Git, OpenSSL, local Docker Engine with Compose v2 and BuildKit, Chromium. Install the plugin development packages as in [setup](../../plugins/pi-doable/README.md), or link the trusted installed Pi runtime under the plugin's `node_modules/@earendil-works/pi-roam` alongside TypeScript, type packages and plugin-local `htmlparser2@6.1.0` with dependencies.

```sh
export PI_ROAM_ROOT="$(cd plugins/pi-doable/node_modules/@earendil-works/pi-roam && pwd -P)"
export CHROME_BIN=/absolute/path/to/chrome-headless-shell
(cd plugins/pi-doable && npm run check && node --import @earendil-works/pi-roam/v1/testing/register --test test/rollback.test.ts)
(cd validation && npx --yes pnpm@10.30.0 install --frozen-lockfile && npm run typecheck && EVIDENCE=1 ROLLBACK_SMOKE=1 npm test -- rollback.test.ts)
```

Omit `EVIDENCE` to leave captures untouched. The fixture uses dynamic loopback ports, local TLS and Chromium hostname mapping. Normal exit removes its temporary directories, tagged images and Compose projects. Docker build cache may remain. Identifiers, timestamps, revisions and digests vary.

## What this proves and limits

- Real browser: an Editor publishes Garden Club, then publishes two Open Studio revisions, restarts Pi, encounters a startup failure and confirms a fresh rollback. Shared HEAD stays on the second revision. After another restart the first release's image ID matches both the rollback receipt and the running container. Replaying the Editor request returns that receipt without replacing the container or adding history. After failed rollback, successful rollback and restart, the Viewer opens Garden Club and the replay verifies its routed digest and running container ID are unchanged. The Viewer has no rollback control and a worker reference has no redeploy method.
- Authenticated operation tests: disposable Git, Pi kind server, substitute Docker CLI and loopback relay. Covers restoration of a mismatched descriptor, scoped confirmation, ten-minute expiration, revoked permissions, missing images, changed binding policy, failed health probe, competing and duplicate confirmations, and retry of a merged artifact but not a failed pre-merge confirmation.
- Tests restart Pi with Docker still running, not power loss during a switch, Docker daemon restart, disaster restore, external targets or real integration traffic. See [operation and recovery limits](../../plugins/pi-doable/publishing.md).
