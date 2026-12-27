# pi-doable

A project extension for building landing sites in Pi Roam. This checkout implements the **shared starter preview gate** ([#1](https://github.com/sdrozdkov/pi-doable/issues/1)), not the full [local MVP](SPEC.md). No installation, public tunnel, or account changes are performed automatically.

## Try the gate

1. In a trusted checkout, follow [starter setup](starter/README.md) to start the TanStack Start site and authenticated Compose relay. Use the gateway profile. Do not publish the site port.
2. On a disposable Pi Roam host, follow [plugin setup](plugins/pi-doable/README.md). Configure the same relay key on the trusted Pi server, an explicit project, and a dedicated HTTPS preview host with WebSocket support. Do not reuse an origin that has hosted untrusted workers.
3. From the configured project, open **Shared starter → Prepare preview → Open preview in new tab**. A single-use launch expires in 30 seconds. The host-only session lasts up to 15 minutes. A new request checks current project access, and active HTTP streams and Vite sockets are rechecked every second. A new launch is required after expiry. This gate supports one shared, read-only starter; it grants no editing or publishing capability. Unlike future revision-scoped previews, a grant here follows all edits to that single shared starter until expiry. Never attach a private draft to this listener.

## Automated evidence

- Follow the plugin setup to run the Pi Roam typecheck, plugin check and native permission test. This tests real Pi operations with disposable identities, not browser sign-in.
- In `starter/`, run the build and typecheck shown in its README.
- In `validation/`, with Node 24+, Docker Compose v2, OpenSSL and port 5174 free:

```sh
npx --yes pnpm@10.30.0 install --frozen-lockfile
npm run typecheck
npx playwright install chromium
COMPOSE_SMOKE=1 npm test
```

Set `CHROME_BIN` to use an existing Chromium executable. Without `COMPOSE_SMOKE=1` only gateway tests run. The browser test uses a disposable source copy, local test TLS, a simulated Pi launch form, and the real gateway, relay and starter. It checks both desktop and phone-sized Chromium, not a physical phone.

## Stop before onboarding restricted users

The live-host gate remains open. A site container's limits do **not** restrict Pi's own agent tools. On a disposable installation, the Owner must verify the following without exposing real drafts or production credentials:

- Mount only trusted plugin code outside project-editable paths. Ensure restricted users and their agents cannot run host commands, read server environment or protected files, access the Docker daemon, alter the relay, or enable more powerful tools. Use a separate isolated worker and dummy canaries. If any check fails, disable access; do not rely on prompts.
- Invite non-owner Viewer and Participant test accounts. Launch from the actual project and a child session on desktop and mobile. Check successful reload after a starter copy edit; check that an anonymous tab and an unrelated project cannot open the preview.
- Revoke project access during a live session. Verify subsequent HTTP and WebSocket requests fail and the existing socket closes. Verify the Pi host's sign-out policy separately: project role checks do not invalidate a browser cookie merely because Pi signed out.
- Confirm the people-only native action works without an agent. Keep future Publish on the authenticated native operation path, not widget messages. Record the host version and evidence on #1 before closing it. Leave dependent tickets blocked if this cannot be established.
