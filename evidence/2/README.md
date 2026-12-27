# #2 · Create and discover a landing site

Captured by Playwright against a disposable Pi Roam host, two invited identities and real Compose-backed TanStack Start previews over local TLS. No live installation, model account or public address. Each screenshot is the unmodified page viewport.

| Phone · 375 × 812 | Desktop · 1280 × 812 |
| --- | --- |
| [Participant reviews a worker proposal](brief-375.png) | [Viewer opens the catalog focused by name in another session](catalog-1280.png) |
| [Both created sites and warnings](catalog-375.png) | [Open Studio preview](preview-1280.png) |
| [Field Notes preview](preview-375.png) | |

## Replay from the repo root

Use Node compatible with Pi Roam 1.12.0 (≥26.15.1), Git, OpenSSL, Docker Compose v2 with a local daemon and Chromium. Install the plugin development dependencies as in `plugins/pi-doable/README.md` or resolve `@earendil-works/pi-roam` from the trusted installed runtime in the plugin's node_modules alongside TypeScript, @types/react and @types/node. Use trusted copies, outside an editable project.

```sh
export PI_ROAM_ROOT="$(cd plugins/pi-doable/node_modules/@earendil-works/pi-roam && pwd -P)"
export CHROME_BIN=/absolute/path/to/chrome-headless-shell
(cd plugins/pi-doable && npm run check && npm test)
(cd starter && npx --yes pnpm@10.30.3 install --ignore-scripts --frozen-lockfile && npm run build && npm run typecheck)
(cd validation && npx --yes pnpm@10.30.0 install --frozen-lockfile && npm run typecheck && CATALOG_SMOKE=1 EVIDENCE=1 npm test)
```

For the browser step alone: `EVIDENCE=1 sh validation/catalog.sh`. Omit EVIDENCE to avoid writing screenshots. The catalog fixture allocates loopback ports dynamically. The older standalone operation test uses port 49287. Do not enable the unrelated `COMPOSE_SMOKE` unless port 5174 is available.

## Review replay update

The original captures predate the overlapping-ID regression. In the updated replay, Field Notes has the ID `open-studio-summer`. Selecting Open Studio originally showed two cards; it now shows one. A spaces-only CTA originally exposed no named action; it now exposes “Find out more”. Opening Field Notes originally changed the Open Studio tab to Field Notes on reload. Both tabs now retain their own sites on reload and navigation in the same profile, with wildcard DNS simulated in Chromium.

## Assertions and limits

- Operation test: Viewer creation denied, bad ID and invalid pin rejected, missing starter leaves no entry, retry and duplicate race yield exactly one site, malformed manifests skipped, worker selection, revoked access.
- Browser: the fixture invokes the same authenticated worker **operations** as chat to suggest a brief and select by name. No LLM, no simulated transcript and no claim to test model choices or the tool-to-open gesture. A Participant confirms the first brief and creates the second directly. Another account in another session sees the selected site without a create control. Both search and open separate tabs. Checks anonymous and revoked denial, SSR heading, no horizontal page overflow, noindex, second route, robots and sitemap.
- Phone is Chromium touch emulation. This tests shared sites only, not editing, publishing, third-party asset import, exhaustive accessibility, or worker sandboxing. Warnings are review prompts, not claim verification. See the [catalog setup and interfaces](../../plugins/pi-doable/catalog.md).
