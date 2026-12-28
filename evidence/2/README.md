# #2 · Create and discover a landing site

Captured by Playwright against a disposable Pi Roam host, two invited identities and real Compose-backed TanStack Start previews over local TLS. No live installation, model account or public address. Each screenshot is the unmodified page viewport.

| Phone · 375 × 812 | Desktop · 1280 × 812 |
| --- | --- |
| [Participant reviews a worker proposal](brief-375.png) | [Viewer opens the catalog focused by name in another session](catalog-1280.png) |
| [Both created sites and warnings](catalog-375.png) | [Open Studio preview](preview-1280.png) |
| [Field Notes preview](preview-375.png) | |

## Current replay from the repo root

The captures and brief/creation assertions below are historical. After [#26](../26/README.md), the Participant workflow opens two seeded shared Websites; only the Viewer session selects Open Studio by name. The replay no longer exercises a proposal, direct creation or the overlapping-ID fixture. Leave `EVIDENCE` unset to preserve these captures.

Use Node compatible with Pi Roam 1.12.0 (≥26.15.1), Git, OpenSSL, Docker Compose v2 with a local daemon and Chromium. Install the plugin development dependencies as in `plugins/pi-doable/README.md` or resolve `@earendil-works/pi-roam` from the trusted installed runtime in the plugin's node_modules alongside TypeScript, @types/react and @types/node. Use trusted copies, outside an editable project.

```sh
export PI_ROAM_ROOT="$(cd plugins/pi-doable/node_modules/@earendil-works/pi-roam && pwd -P)"
export CHROME_BIN=/absolute/path/to/chrome-headless-shell
(cd plugins/pi-doable && npm run check && npm test)
(cd starter && npx --yes pnpm@10.30.3 install --ignore-scripts --frozen-lockfile && npm run build && npm run typecheck)
(cd validation && npx --yes pnpm@10.30.0 install --frozen-lockfile && npm run typecheck && CATALOG_SMOKE=1 npm test -- catalog.test.ts)
```

For the browser step alone: `sh validation/catalog.sh`. The catalog fixture allocates loopback ports dynamically. The older standalone operation test uses port 49287. Do not enable the unrelated `COMPOSE_SMOKE` unless port 5174 is available.

## Historical review replay update

The original captures predate the overlapping-ID regression. In the updated replay, Field Notes has the ID `open-studio-summer`. Selecting Open Studio originally showed two cards; it now shows one. A spaces-only CTA originally exposed no named action; it now exposes “Find out more”. Opening Field Notes originally changed the Open Studio tab to Field Notes on reload. Both tabs now retain their own sites on reload and navigation in the same profile, with wildcard DNS simulated in Chromium.

## Historical assertions and limits

- Operation test: Viewer creation denied, bad ID and invalid pin rejected, missing starter leaves no entry, retry and duplicate race yield exactly one site, malformed manifests skipped, worker selection, revoked access.
- Browser: the fixture invokes the same authenticated worker **operations** as chat to suggest a brief and select by name. No LLM, no simulated transcript and no claim to test model choices or the tool-to-open gesture. A Participant confirms the first brief and creates the second directly. Another account in another session sees the selected site without a create control. Both search and open separate tabs. Checks anonymous and revoked denial, SSR heading, no horizontal page overflow, noindex, second route, robots and sitemap.
- Phone is Chromium touch emulation. This tests shared sites only, not editing, publishing, third-party asset import, exhaustive accessibility, or worker sandboxing. Warnings are review prompts, not claim verification. See the [catalog setup and interfaces](../../plugins/pi-doable/catalog.md).

## Workspace replay

Run in a disposable checkout with the trusted plugin dependencies above, pnpm 10.30.3 on `PATH`, and no credentials. No Docker or real project needed. The test creates synthetic Studio and Field sites via the authenticated catalog operation, checks out the committed tree in a temporary directory, and copies Studio alone elsewhere **before** installing dependencies. Only this explicit test runs the generated commands, never the Pi plugin.

```sh
cd plugins/pi-doable
WORKSPACE_SMOKE=1 node --import @earendil-works/pi-roam/v1/testing/register --test test/workspace.test.ts
```

On `82d363a` the creation assertion failed twice: `missing pnpm-workspace.yaml after creating Studio`. The generated index contained the app only. After the fix the run passed 3/3 on Node 26.15.0, pnpm 10.30.3 and Turbo 2.8.12. Selected output (paths and timings omitted):

```text
Scope: all 7 workspace projects
Lockfile is up to date, resolution step is skipped
studio: art.tsx matches @landing/assets@1.0.0
studio: tokens.css matches @landing/design@1.0.0
studio: integrations.tsx matches @landing/integrations@1.0.0
studio: integrations.en.json matches @landing/integrations@1.0.0
• Packages in scope: landing-studio
 Tasks:    2 successful, 2 total
field: art.tsx matches @landing/assets@1.0.0
field: tokens.css matches @landing/design@1.0.0
field: integrations.tsx matches @landing/integrations@1.0.0
field: integrations.en.json matches @landing/integrations@1.0.0
• Packages in scope: landing-field
 Tasks:    2 successful, 2 total
Lockfile is up to date, resolution step is skipped
```

Both installs used `--ignore-scripts --frozen-lockfile`. Each filtered Turbo run built client and SSR output and typechecked; Studio's build left Field without `dist`, the workspace stayed clean, and the standalone Studio build and typecheck also passed. Creation preserved the original site tree and rejected a modified shared package without advancing HEAD.

Separate regression runs on disposable copies: plugin `npm run check && npm test` (44 passed, 3 opt-in skips), standalone starter frozen install/build/typecheck, validation typecheck and Vitest (3 passed, 10 opt-in skips). This workspace replay did not run Compose, browser or deployment smoke tests. See [workspace layout, package upgrades and trust boundary](../../plugins/pi-doable/catalog.md#generated-workspace).

Review follow-up: the replay now checks `pnpm list -r --depth -1 --json` for both sites and tooling rather than matching YAML spelling. Quoting the site importer keys in a disposable generator broke the old assertion but passed the revised frozen replay (3/3). With a fourth synthetic tooling dependency, its source file and a regenerated tooling lock in a separate disposable template, pnpm discovered 8 projects and both sites reported `sample.ts matches @landing/sample@1.0.0` (3/3). Neither mutation is shipped. The unchanged template passed plugin typecheck and `WORKSPACE_SMOKE=1 npm test` (45 passed, 2 opt-in skips).
