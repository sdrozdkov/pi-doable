# Websites

Pi Roam 1.12.0 plugin for a [website catalog and session-visible chat generation](catalog.md), [Personal drafts](drafts.md) and the original shared starter gate. For trusted teams only; [publishing](publishing.md) uses private local Compose targets, never public production. Nothing is installed by checking out this directory.

The plugin ships [Anthropic’s frontend-design skill](skills/frontend-design/SKILL.md) and its [license](skills/frontend-design/LICENSE.txt). Websites agents load it through the read-only `frontend_design` tool before generation and editing, even without project file access. No separate skill installation or changes to the user’s global skills are needed.

## Automatic browser checks

The agent’s `generate`, `revise` and `restore` tools run `verify.mjs` on the saved Session draft before returning. `verify` repeats this without a write. Inline text saves also run the check and expose a screenshot disclosure in the current Edit pane. A failed run leaves the checkpoint recoverable, **not verified**. The agent reviews the desktop and phone screenshots, repairs problems and rechecks before presenting work. Personal drafts and unsaved suggestions are not exposed to the agent.

Use the plugin installer below on the Pi server. The verifier needs sandbox-capable Chromium in the server account’s Playwright cache, or an owner-configured `PI_DOABLE_CHROME` executable. It uses the existing Draft Preview pool; keep a slot available. No signed-in browser, MCP launch link or `PI_DOABLE_CAPTURE` setup is needed. Do not disable the sandbox. If the host is unavailable or busy, fix the host or free capacity and retry `verify` on the same checkpoint.

For the opt-in integration test from this directory, set `VERIFY_PORT` to an unused loopback port and optionally `CHROME_BIN` to a trusted Chromium binary, then run `node --import @earendil-works/pi-roam/v1/testing/register --test test/verification.test.ts` with Docker Compose running. It creates a disposable Pi server, detects a phone-only overflow, revises the source, tests the hydrated button and requires fresh screenshots. The default tests use synthetic fixtures.

## Generated source and Edit

`generate` and `revise` take a complete `source`: a React 19 `app` default export accepting `{path: string}`, responsive `css`, an English `copy` JSON string and Markdown `design`. Home is implicit; `pages` contains up to six additional slug/title pairs. The host owns routing, pinned `design.css` and dependencies. Each checkpoint keeps `src/App.tsx`, `src/content.en.json`, `src/styles.css` and `DESIGN.md` together. Resume before revising. Migrate old structured drafts by supplying full source on their next chat edit.

Edit walks each route’s server-rendered DOM. Select an element to give Pi its route, ancestor labels and DOM position. Inline edits require a unique English copy or hero value and a matching change in the re-rendered page. The initial snapshot and retained history are inert. In the current session pane choose **Live preview** for the running, isolated application, including JavaScript and WebGL. Click or tap to edit mapped copy or ask Pi about a block. In the focused frame, use arrow keys then Enter, Alt+Enter for a block. A canvas selects the scene container, not a mesh. **Interact** enables normal website controls; **Select elements** resumes picking. Use the route selector when moving between pages. **Run live** still opens a separate tab.

Live preview requires a dedicated draft HTTPS namespace, a matching configured Pi origin, a browser supporting partitioned cookies, and capacity for both the running draft and its isolated validation runner (`PI_DOABLE_DRAFT_LIMIT` at least 2, default 4). If these are unavailable, use the snapshot and separate Preview. Neither the retained Widget nor the Pi origin ever runs site code.

### Three.js and model review

The starter includes Three.js and a [model viewer](../../starter/src/model-viewer.tsx) for procedural geometry or self-contained local GLBs. The [bundled model workflow](skills/model-workflow/SKILL.md) uses Pi subagents for concurrent geometry and scene proposals and a separate read-only verification pass. Enable native subagent tools for the website session. Model saves defer Edit creation or refresh; the main agent requests the exact reviewed checkpoint after both reviews pass. The review verdict is an agent workflow requirement, not an access-control boundary. The server checks browser evidence and checkpoint identity; it does not attest to a human or model verdict.

From the checkout root run `node validation/model-viewer.mjs` for isolated GLB, procedural and failure cases. With Docker Compose and the validation dependencies installed run `GENERATION=source sh validation/catalog.sh` for the disposable Pi browser workflow (including a simulated agent review).

## Owner setup on a disposable Pi

1. Use an Owner-controlled **full checkout** outside any editable project. From `plugins/pi-doable/` (keeping `../../starter` and `../../validation/fixtures` alongside for tests), with Node ≥26.15.1 and Pi Roam 1.12.0 available, run `npm install --ignore-scripts`, `npm run check`, `npm test` and `pi-roam plugin check .` there. Install only the plugin folder, not the checkout. Runner exception: plugin operation tests use Node’s native test runner with Pi’s `v1/testing/register` preload in each isolated test process; Vitest runs the separate contracts and workflows under `validation/`. The server test uses Pi's native `kindServer` harness and loopback port 49287. It does not install a plugin.
2. Configure the **Pi server process**, not a project file, with the following. Restart Pi to change them. Use a dedicated development host without production credentials. Treat anyone with host shell access as trusted; the plugin cannot confine Pi workers. Never pass the relay key to website containers.

   | Name | Value |
   |---|---|
   | `PI_DOABLE_PROJECT` | Exact Coding project workspace ID, not Global, a session or a path |
   | `PI_DOABLE_PI_ORIGIN` | Pi's exact browser HTTPS origin, no trailing slash |
   | `PI_DOABLE_ORIGIN` | Dedicated preview HTTPS origin on another host, preferably a separate registrable domain |
   | `PI_DOABLE_PORT` | Unused gateway port on 127.0.0.1, e.g. `8787` |
   | `PI_DOABLE_UPSTREAM` | Trusted relay, e.g. `http://127.0.0.1:5174` |
   | `PI_DOABLE_RELAY_KEY` | Same secret as the trusted relay: 32 random bytes encoded as 64 lowercase hex digits |

3. Route only the preview hostname to the gateway via trusted TLS ingress. Preserve Origin, POST, WebSocket upgrades and cookies; disable caching and credential/body logging. Never expose the relay or dev server. Protect the relay port against local impersonation. A private Pi port forward is not a collaborator route; do not use a public forward.
4. Before invitations, disable inherited **This device** and **Coding tools** at the project; see [isolation validation](../../validation/isolation.md). As Owner, run `npm run install:plugin -- "$HOME/.config/pi/server/<name>/mcp.json"` from this folder with the target Pi name substituted, then enable and Apply. This installs Chromium, registers the plugin folder and adds isolated headless Playwright MCP to that Pi **server-wide**. Keep the trusted plugin folder and Node installation in place. The CLI is available here as `node_modules/.bin/playwright-cli`. Verify the server with `pi-roam config check`. If Playwright MCP already exists, the installer preserves its configuration; to keep a different existing setup, run `pi-roam plugin install /absolute/trusted/path` directly. Direct installs bypass browser provisioning. Removing this plugin does not remove the server entry; remove that entry separately if unused. As Admin create **Shared starter** in that project's Settings → New here. The kind may be listed elsewhere, but only a thing living at the configured project can launch. A Viewer or higher opens that thing from the project/session, chooses **Prepare preview**, then **Open preview in new tab** within 25 seconds. Pi’s `form-action 'self'` policy prohibits a cross-origin form submission. The link carries a short-lived one-use code in the fragment (not sent to HTTP access logs). A gateway-owned page strips the fragment from history immediately, then submits a same-origin POST. Do not copy or share the link. No collaborator install or agent permission is needed for this action.

## Evidence and limits

`test/preview.test.ts` exercises the actual native method in a disposable Pi things host with nested test workspaces. It checks a Viewer, another workspace, exchange after releasing the hold and revoked access. Pi starts the parameterless local object once and awaits `self.open` before serving methods. Its permission checks use `Things.answerOf` with the original person on the held thing, project and project-local thing. The separate Compose browser test verifies the native invitation and launch flow against a disposable Pi server. It does not establish host OS isolation or logout behavior. The preview cookie is a separate short-lived bearer session, not a Pi browser sign-in; revoking project access is distinct from logging out.

**Publish finding:** Pi's `pi.html-widgets` README defines `pi.send` as input to the main agent, not a deterministic RPC. The installed `docs/recipes/rc-counter` and this view use `thingPage` → `held.can` → `useAction` → a typed `thingServer` method with an authenticated caller, no agent. The catalog uses people-only Publish methods that recheck project, target permission and the confirmed immutable candidate on the server.
