# #5 · Apply a versioned design system

Playwright viewport captures from a disposable Pi Roam server with real invitations, Git, local TLS and Docker Compose TanStack Start previews. **No actual Claude Design export was supplied.** [Cove Press](../../validation/fixtures/cove.json) is an authored representative fixture, not vendor output. This proves a manual adaptation workflow, not Claude Design compatibility.

| Capture | Behavior |
| --- | --- |
| [Editor library](library-1280.png) | Two published versions. The Editor attached four files and reviewed the mapping in the native catalog. |
| [First Editions · v1](pinned-1280.png) | After v2 publication: still serif with square rust action. |
| [Shared catalog](adoption-1280.png) | One site explicitly upgraded, one stayed pinned. |
| [First Editions · v2](updated-1280.png) | Same site after opt-in: system font and rounded blue action. |
| [Print Club · v1](pinned-375.png) | Participant, fresh session, phone emulation. Still using v1. |

## Review replay update

The captures above predate the expanded regression. The replay now also attaches `validation/fixtures/dot.woff2` (Fixture Dot, original lowercase **i** drawn from two rectangles for this test, CC0 1.0) and maps reviewed action CSS for v1. Before the change this adaptation was rejected. Both First Editions and Print Club now load the embedded face in Chromium and render 6px corners and 2px letter spacing; the v2 adoption still changes only First Editions. This is a local fixture, not vendor evidence.

## Replay from the repo root

Use a trusted matching Pi Roam runtime (1.12.0; follow its Node engine requirement), Chromium, Git, OpenSSL and Docker Compose v2. Install plugin development dependencies per [plugin setup](../../plugins/pi-doable/README.md), resolving `@earendil-works/pi-roam` to the installed runtime. No live installation, real accounts, model provider, or fixed host port needed.

```sh
export PI_ROAM_ROOT="$(cd plugins/pi-doable/node_modules/@earendil-works/pi-roam && pwd -P)"
export CHROME_BIN=/absolute/path/to/chrome-headless-shell
(cd plugins/pi-doable && npm run check && npm test)
(cd validation && npx --yes pnpm@10.30.0 install --frozen-lockfile && npm run typecheck && DESIGN_SMOKE=1 EVIDENCE=1 npm test -- design.test.ts)
```

Omit `EVIDENCE=1` to avoid overwriting captures. Browser assertions include an uploaded file's bytes, both pins, button color/radius, embedded mark and viewport fit. The authenticated operation test checks archive retrieval, invalid styles, duplicate and missing versions, Viewer/Participant restrictions, demotion, worker selection and guidance, and stale adoption. No live model or actual vendor parsing, arbitrary executable promotion, deployment or draft synchronization tested. See [mapping and limitations](../../plugins/pi-doable/designs.md).
