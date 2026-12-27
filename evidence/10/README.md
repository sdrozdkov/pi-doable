# #10 · Inspect releases and roll back

Unmodified Chromium viewport captures from a disposable Pi Roam host with local test invitations, real Git revisions, Docker Compose and the TanStack Start site. **Production is a private local simulation only.**

1. [Viewer opens the newer release](before.png) — Sunday clay club.
2. [Editor inspects older Pi state against the newer route](skew.png) — a mismatch warning appears before any rollback request.
3. [Editor sees a failed rollback and the previous route](failed.png) — the disposable host temporarily lacks the Compose template. A new Viewer launch still renders Sunday clay club.
4. [Editor reviews the original image and replacement target](confirmation.png) — the subsequent rollback has only the trusted Compose template and relay available, not the build inputs.
5. [Viewer reads the successful and failed attempts after restart](history.png) and [opens the restored release](restored.png) — Saturday print club.

## Replay from the repository root

Use the [catalog prerequisites](../2/README.md) and [publishing dependencies](../9/README.md): compatible Node, Pi Roam 1.12.0, recent Git, OpenSSL, local Docker Engine with Compose v2 and BuildKit, Chromium. Install the plugin development packages as in [setup](../../plugins/pi-doable/README.md), or link the trusted installed Pi runtime under the plugin's `node_modules/@earendil-works/pi-roam` alongside TypeScript, type packages and plugin-local `htmlparser2@6.1.0` with dependencies.

```sh
export PI_ROAM_ROOT="$(cd plugins/pi-doable/node_modules/@earendil-works/pi-roam && pwd -P)"
export CHROME_BIN=/absolute/path/to/chrome-headless-shell
(cd plugins/pi-doable && npm run check && node --import @earendil-works/pi-roam/v1/testing/register --test test/rollback.test.ts)
(cd validation && npx --yes pnpm@10.30.0 install --frozen-lockfile && npm run typecheck && EVIDENCE=1 RESTORE_SMOKE=1 ROLLBACK_SMOKE=1 npm test -- rollback.test.ts)
```

Omit `EVIDENCE` to leave captures untouched. Omit `RESTORE_SMOKE` for the restart-only variant. Allow local disk space for three release images and temporary copies. The fixture uses dynamic loopback ports, local TLS and Chromium hostname mapping. Normal exit removes its temporary directories, tagged images and Compose projects. Docker build cache may remain. Identifiers, timestamps, revisions and digests vary.

## Cold restore drill

[Restore helper](../../validation/restore.mjs) and [browser assertions](../../validation/rollback.mjs), using only the test server's temporary directory and synthetic sites:

1. Stop Pi after the first Open Studio publish and copy its data directory. Restart, publish the second revision, then stop Pi again. Snapshot the new Pi state, bare Git repository, linked drafts and private runner directory. Save all three tagged release images with `docker image save`.
2. Tear down both fixture Compose projects, remove just those release tags and check that the image IDs cannot be inspected. Move the original directories offline. Restore Git, drafts and runner metadata from copies at the original paths, with the **older** Pi snapshot. Run `git fsck --full`, load the image archive and compare all image IDs. Recreate both projects without building, update only the dynamic loopback addresses in the private descriptors and verify the running site image IDs.
3. Start Pi and check that the Editor sees the mismatch and only the first receipt. Stop Pi and substitute the **matching** snapshot. Confirm both receipts, the second as current, the running image, shared HEAD and the Viewer’s Sunday page. Garden Club has a new container and the same image. Continue through failed and successful rollback and a further Pi restart.

Selected test output for these captures (Node 26.15.1, Pi Roam 1.12.0, Docker Engine 24.0.2, Compose 2.19.1; one browser test passed in 98.53 s). IDs follow publication order: Garden Club, Saturday, Sunday.

```text
Published Community planting day fdfbf57351cfac4da16d803ac9cb1b397a7a7cda
Published Saturday print club ebd7d327acb76609208861a116a02e656312611a
Published Sunday clay club a5337654ad0eb28ae434d2af26900c9a710ee33b
PASS: Git fsck, image save/remove/load IDs sha256:b4a1b505094e7cb41907e104f9469f377590e8105e73be4fd414f66c0acdbdad sha256:d6ab746535db45cbf0f89a772294a0c6163d96eca512b724e1aadaeb8ea5c0d8 sha256:52de9a5cb6a0edbfc4a370478466e30dc1567114b0db7d083276a774e8a4a999
PASS: older Pi warning, aligned history, running image and Viewer route
PASS: same artifact, unchanged shared, durable rollback, idempotent retry
```

## What this proves and limits

- Real browser: an Editor publishes Garden Club, then publishes two Open Studio revisions, restarts Pi, encounters a startup failure and confirms a fresh rollback. Shared HEAD stays on the second revision. After another restart the first release's image ID matches both the rollback receipt and the running container. Replaying the Editor request returns that receipt without replacing the container or adding history. After failed rollback, successful rollback and restart, the Viewer opens Garden Club and the replay verifies its routed digest and running container ID are unchanged. The Viewer has no rollback control and a worker reference has no redeploy method.
- Authenticated operation tests: disposable Git, Pi kind server, substitute Docker CLI and loopback relay. Covers restoration of a mismatched descriptor, scoped confirmation, ten-minute expiration, revoked permissions, missing images, changed binding policy, failed health probe, competing and duplicate confirmations, and retry of a merged artifact but not a failed pre-merge confirmation.
- The cold restore uses the same machine, paths, trusted runtime, relay base image and running Docker daemon. No cross-host migration, power loss during a switch, Docker daemon restart, external targets or real integration traffic tested. Backups, runner files and launch URLs are not evidence and must stay private. See [operation and recovery limits](../../plugins/pi-doable/publishing.md).
