# [#16](https://github.com/sdrozdkov/pi-doable/issues/16) · Native prompt to Session draft

Real Pi Roam 1.12, Chrome, Git and local Compose in a disposable project. **Scripted Faux provider**: native turns execute the public tools using predetermined synthetic page data. The attachment is a synthetic blue swatch, not a private asset. The replay verifies sending the reference, not image interpretation, autonomous planning or model quality.

| Native chat · 1280 × 812 | Authenticated Preview |
| --- | --- |
| [Session disclosure and attached swatch before sending](prompt.png) | [Independent conference and field tracks · desktop](conference.png) |
| [Sent request, agent checkpoint notice and separate Preview and Share actions](generated.png) | [Pinned waitlist after local signup · mobile emulation](waitlist.png) |

The Editor sends the first brief; a Participant sends a retry to Pi in that conversation. The test checks the session agent's Git attribution and opens the second native turn’s steps to match its tool result to the original checkpoint, then verifies unchanged state. Before creation and again before retry, the disposable fixture sets the session agent’s Catalog role to None and checks denied generation and metadata reads, unchanged binding and recovery after removing that override. No sender check. The Catalog remains empty. A Viewer cannot share or obtain Preview; revocation also denies an existing tab. After restart, the Participant cancels and then confirms the exact checkpoint. Only then does the conference appear in the Catalog, with the Participant recorded as the sharing actor. No deployment.

A second native creation session generates a pinned waitlist in the now-populated project. A separate person-only RPC checks Personal draft isolation. Public operation replays cover cross-session denial, invalid input, concurrent identical names, pin contrast, matching-brand suggestions, unavailable capacity, route failures and a simulated lost Git acknowledgement followed by restart and a collision. This is not a crash or full migration test.

## Reproduce from the repository root

Use Node ≥26.15.1, Git, OpenSSL, Chrome, Docker Compose v2 with a local daemon, and installed [plugin](../../plugins/pi-doable/README.md), validation and starter dependencies. Run serially with disposable data. The normal run hides inherited device and coding tools. **Optional capture only**: the isolated test server keeps its default device for native uploads; coding tools remain hidden. No change to real Pi settings. Screenshots are browser content only, never launch URLs. Capture overwrites the four PNGs in `evidence/16/`; use a disposable checkout.

If using the macOS Pi-bundled Node executable, its signing policy can prevent loading Rolldown’s native binding. For the standalone validation Vitest command only, set `VITEST_BIN_DIR` to a Vitest-compatible Node bin directory (tested with Node 22.23.4). Keep the plugin, typechecks and live checks on Node ≥26.15.1.

```sh
set -e
export CHROME_BIN='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
home=$(mktemp -d); trap 'rm -rf "$home"' EXIT
(cd plugins/pi-doable && timeout 60 npm run check && timeout 360 env -i PATH="$PATH" HOME="$home" npm test)
(cd validation && timeout 60 npm run typecheck && timeout 360 env -i PATH="${VITEST_BIN_DIR:+$VITEST_BIN_DIR:}$PATH" HOME="$home" npm test)
GENERATION=1 timeout -k 10 600 sh validation/catalog.sh
REDESIGN_EVIDENCE=16 GENERATION=attachments timeout -k 10 600 sh validation/catalog.sh
WEBSITE_SESSIONS=1 timeout -k 5 240 sh validation/catalog.sh
WEBSITE_SESSIONS=discovery timeout -k 5 240 sh validation/catalog.sh
```

## Coverage and limits
Agreed seams before testing:
- Public Catalog operations / worker tools: check scope and checkpoint behavior, not actual model reasoning.
- Native Pi UI, fresh and populated disposable projects: check New website and first editable composer under delayed native replies, two senders and explicit sharing, not physical devices.
- Authenticated Compose Preview: check generated routes and access, not external infrastructure.
- Publish/rollback: check unavailable before sharing and existing release regressions only, no external deployment.
- HTML Widget: not used for generation; no Edit or widget rendering claim.

## Recorded runs

**Supported runtime:** Node 26.15.1, Pi Roam 1.12.0. For the generation replays check out `550f07063dad663ba71193a969102e3f10092a66` and use the commands above from that root (capture writes to `evidence/16/`). The no-device replay exited 0 with 22 PASS markers and the expected attachment skip. The subsequent serial attachment replay exited 0 with 23 PASS markers; all four PNGs above are from this one run. Both replays include checking disclosure for the second person on arrival at the saved Session draft, before their first input.

Both typechecks passed. Default plugin tests: 62 passed, 4 optional skipped. Standalone validation Vitest on Node 22.23.4 only: 4 passed, 12 optional skipped. Native `WEBSITE_SESSIONS=1` and `WEBSITE_SESSIONS=discovery` passed.

**Reliability:** Live tests can time out during invitation, generation or Preview on a busy host. An earlier attachment attempt reached the scripted answer but not the checkpoint notice; another reached the existing relay failure check but got “Preview is unavailable” instead of the expected page error. Neither is counted as a passing run. The unchanged 503 checks passed in both completed replays. Cause not established.

**Historical (below supported minimum):** Node 26.15.0; both generation replays exited 0. The original four PNGs were from the attachment replay (`a2876c2`, including `54b6f69`, plus the two-design browser script committed in `2464700`), 21 PASS markers. The final no-device replay on the `2464700` tree had 20 PASS markers and the expected native attachment skip. Both typechecks passed. Default plugin tests: 62 passed, 4 optional skipped, including passing Publish/rollback operation regressions. Validation: 4 passed, 12 optional skipped. `WEBSITE_SESSIONS=1` and `WEBSITE_SESSIONS=discovery` passed; Pi logged three session-closed notifications on Archive. No Widget test, external deployment or live model was run.
