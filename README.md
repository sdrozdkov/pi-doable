# pi-doable

A project extension for building websites in Pi Roam. See **[create and discover websites](plugins/pi-doable/catalog.md)** and [browser evidence](evidence/2/README.md). The instructions below cover the original **shared starter preview gate** ([#1](https://github.com/sdrozdkov/pi-doable/issues/1)), not the full [local MVP](SPEC.md). No installation, public tunnel, or account changes are performed automatically.

## Try the gate

1. In a trusted checkout, follow [starter setup](starter/README.md) to start the TanStack Start website and authenticated Compose relay. Use the gateway profile. Do not publish the website port.
2. For this preview-only test on a disposable Pi Roam host, disable inherited **This device** and **Coding tools** at the project before inviting anyone (see [isolation checks](validation/isolation.md)). Follow [plugin setup](plugins/pi-doable/README.md). Configure the same relay key on the trusted Pi server, an explicit project, and a dedicated HTTPS preview host with WebSocket support. Do not reuse an origin that has hosted untrusted workers.
3. From the configured project, open **Shared starter → Prepare preview → Open preview in new tab**. A single-use launch expires in 30 seconds. The host-only session lasts up to 15 minutes. A new request checks current project access, and active HTTP streams and Vite sockets are rechecked every second. A new launch is required after expiry. This gate supports one shared, read-only starter; it grants no editing or publishing capability. Unlike future revision-scoped previews, a grant here follows all edits to that single shared starter until expiry. Never attach a private draft to this listener.

## Automated evidence

- Follow the plugin setup to run the Pi Roam typecheck, plugin check and native permission test. This tests real Pi operations with disposable identities, not browser sign-in.
- In `starter/`, run the build and typecheck shown in its README.
- In `validation/`, use Node compatible with Pi Roam 1.12.0, Docker Compose v2, OpenSSL and port 5174 free. Install the plugin dependencies first or set `PI_ROAM_ROOT` to the trusted installed `@earendil-works/pi-roam` package directory:

```sh
npx --yes pnpm@10.30.0 install --frozen-lockfile
npm run typecheck
npx playwright install chromium
sh isolation.sh
COMPOSE_SMOKE=1 npm test
```

Set `CHROME_BIN` to use an existing Chromium executable. Without `COMPOSE_SMOKE=1` only gateway tests run. The browser test runs a disposable Pi Roam test server with a Coding project and shared session, disables inherited machine and coding tools, and redeems Viewer and Participant invitations in separate Chromium contexts. It checks native launch, hot reload, permission denial and revocation over local TLS with the real gateway, relay and starter. The mobile check uses touch emulation, not a physical phone. The disposable website container is checked for non-root execution, read-only source, and absence of the Docker socket, Git metadata, relay source and relay secret.

The live test caught a browser policy failure missed by the previous simulated form: Pi limits form submissions to its own origin. The native view now opens a link. The preview origin clears the one-use fragment before submitting it locally. The gateway rejects cross-origin POSTs.

## Trusted-team MVP

Use a dedicated development host, trusted collaborators and no production credentials. Pi Roam controls access to tools. A project role or pi-doable action check is not a sandbox: an agent with shell access may have the same filesystem access as its host account.

The preview-only test keeps host tools disabled. For later editing workflows, grant only the native tools needed. Git worktrees separate edits; Compose runs the website, not the agent. Neither confines Pi workers. Keep the plugin and relay under Owner control, the relay private, and website containers free of host sockets and secrets. Do not invite untrusted users.
