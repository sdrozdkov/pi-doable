# #6 · Approved integrations in a session draft

Unedited 375 × 812 Chromium touch-emulation screenshots from a disposable Pi Roam server, Participant invitation, local TLS and real Docker Compose TanStack Start preview:

| [Pi Roam · three bindings](bound.png) | [Authenticated draft · three operations](verified.png) |
| --- | --- |
| ![Participant binding controls](bound.png) | ![Visit, mock contact and webhook confirmation](verified.png) |

## Replay

Use the prerequisites and development dependency setup from [#2](../2/README.md). From the repository root, with Git, OpenSSL, Docker Compose v2, Node compatible with the installed Pi Roam 1.12 runtime and Chromium:

```sh
export PI_ROAM_ROOT="$(cd plugins/pi-doable/node_modules/@earendil-works/pi-roam && pwd -P)"
export CHROME_BIN=/absolute/path/to/chrome-headless-shell
(cd plugins/pi-doable && npm run check && npm test)
(cd starter && npx --yes pnpm@10.30.3 install --ignore-scripts --frozen-lockfile && npm run build && npm run typecheck)
(cd validation && npx --yes pnpm@10.30.0 install --frozen-lockfile && npm run typecheck && INTEGRATION_SMOKE=1 EVIDENCE=1 npm test -- integrations.test.ts)
```

Browser only: `INTEGRATIONS=1 DRAFTS=1 EVIDENCE=1 sh validation/catalog.sh`. Omit `EVIDENCE` to avoid replacing screenshots. The browser fixture allocates loopback ports and a random Compose project; the older plugin preview test uses port 49287.

## Proof and limits

- Authenticated catalog tests: isolated drafts, persistence across plugin reload, shared refs unchanged, site-specific approvals, revocation, rejection of bad names, insufficient project roles even with thing-only elevation, and no privileged worker methods.
- The browser fixture calls real Owner and worker operations directly for one-shot delegation, review, approval and revocation. No model or transcript. The invited Participant creates a site, binds all three, opens the real preview and tests the client event, mock form and server webhook. The test observes the event payload and exact POST at a temporary local receiver. It checks wrong scope/version/phase/input, unbound use, redirect refusal, unbinding and project revocation. It looks for receiver markers in captured successful preview response bodies, browser console and Compose logs; this is a targeted check, not an exhaustive secret scan.
- No production provider, arbitrary plugin code, staging approvals, live installation or claim to test the Admin button gestures. See [setup and constraints](../../plugins/pi-doable/integrations.md).
