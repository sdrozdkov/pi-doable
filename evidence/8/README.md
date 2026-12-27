# #8 · Release binding checks

Playwright viewport captures from a disposable Pi Roam host with invited test identities, local TLS, real Git, Docker Compose and a built TanStack Start site. Phone is Chromium touch emulation. No model, live accounts, credentials, public services or installation changes.

1. [Participant: approved analytics and exact staging candidate](confirm-phone.png)
2. [Published revision, matching image and successful health check](released-phone.png)
3. [Second candidate: preview CRM is bound but staging rejects it](blocked-phone.png)
4. [Viewer: same authenticated staging tab after reload](still-live-desktop.png)

## Replay from the repository root

Use the [catalog prerequisites](../2/README.md) and [publishing setup](../7/README.md): Pi Roam 1.12.0, compatible Node, recent Git, OpenSSL, Chromium and a local Docker daemon with Compose v2 and BuildKit. Use a trusted development checkout, not an editable project. Install plugin dependencies locally; if using the installed runtime alternative, link it into `plugins/pi-doable/node_modules/@earendil-works/pi-roam` and install the type packages, TypeScript and `htmlparser2@6.1.0` with dependencies **inside the plugin**, not in an ancestor folder.

```sh
# Skip this install if using the preinstalled runtime alternative above.
(cd plugins/pi-doable && npm install --ignore-scripts)
export PI_ROAM_ROOT="$(cd plugins/pi-doable/node_modules/@earendil-works/pi-roam && pwd -P)"
export CHROME_BIN=/absolute/path/to/chrome-headless-shell
(cd plugins/pi-doable && npm run check && node --import @earendil-works/pi-roam/v1/testing/register --test test/release-bindings.test.ts)
(cd validation && npx --yes pnpm@10.30.0 install --frozen-lockfile && npm run typecheck && EVIDENCE=1 BINDINGS_SMOKE=1 npm test -- release-bindings.test.ts)
```

Omit `EVIDENCE` to leave captures untouched. The browser fixture sets only a disposable server's [release policy](../../plugins/pi-doable/publishing.md#release-approvals). Loopback ports are dynamic. Revisions and image IDs vary. Cleanup removes temporary repositories, tagged release images and Compose projects on normal exit; build cache can remain.

## Assertions and limits

- Native authenticated operation tests use real Git with a Docker CLI stand-in and loopback HTTP relay. They exercise exact site, target, operation and version, missing or malformed grants, duplicate and malformed references, edits after checks, revoked permission at confirmation, and references inherited from shared during merge. An embedded object is rejected without echoing its contents.
- Browser test uses real Compose. The Participant binds `mock-analytics`, checks without advancing shared, confirms and verifies the released Git revision. A Viewer opens staging. The Participant saves a different headline (`Not ready for staging`) and binds `mock-crm` in preview. The next check names CRM and offers no confirmation. The test compares all Git refs and reloads the same Viewer tab, verifying the original `Saturday print club` heading.
- These are mock reference approvals, not integration calls from deployed code. Production, rollback, live credentials and external providers are not tested or enabled here.
