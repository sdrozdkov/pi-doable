# Website starter

This TanStack Start application is an **unauthenticated upstream**, not a
collaborator-facing Preview. Run these commands from `starter/` on the Owner's
machine with Docker Compose v2. Use a trusted checkout and clean environment.

```sh
docker compose up -d --build site
docker compose logs site
docker compose down
```

`site` listens on `http://site:5173/` on the Compose project's internal
`preview` network. It publishes no host port. Never expose or forward Vite
itself. Only the trusted relay for this shared starter should join this network.

The containers run as UID 1000 with no capabilities, a read-only root and
resource limits. Only `src/` is bind-mounted into `site`, read-only. Keep it
dedicated to application files. Never place credentials, Git metadata, or
protected files there. The build context allowlist excludes application source;
dependencies install from the frozen lock without lifecycle scripts. Keep
`relay.mjs`, the build files and configuration under Owner control. Internal
networking alone does not prove isolation from host services or other local
processes. Do not onboard restricted users on this basis.

## Trusted relay for a host gateway

The optional `gateway` profile runs `relay` on the internal network and an
ingress bridge. Only its loopback port `127.0.0.1:5174` is published. The
relay mounts only `relay.mjs`, read-only. The website never joins the ingress
bridge. The relay gives ingress higher network priority because Compose 2.19
intermittently dropped its port binding when the internal network was selected first. This allows a host gateway to connect on Docker Desktop, where
publishing a port on the internal-only network did not work.

Provision the **same** random key to the trusted host gateway and relay.
For a disposable validation run, use a private shell with tracing disabled:

```sh
export PI_DOABLE_RELAY_KEY="$(openssl rand -hex 32)"
docker compose --profile gateway up -d --build relay
# HTTP 401 is expected without the gateway credential.
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:5174/
# Run the trusted host gateway with the same key, then stop both after testing.
docker compose --profile gateway down
unset PI_DOABLE_RELAY_KEY
```

Only the relay receives this environment variable in Compose. Missing or
invalid keys (not 64 lowercase hex characters) prevent it from listening.
Never put the key in source, browser requests, chat, or logs. Docker access
and commands like `docker compose config` or `docker inspect` can reveal it.
Keep the host isolated: older Docker engines can expose loopback ports to LAN
peers, and the relay uses plain HTTP. Rotate by replacing the key in both
trusted processes and recreating the relay.

The host gateway sends `Authorization: Bearer <key>` on GET, HEAD, and
`vite-hmr` WebSocket upgrades, preserving Vite's token query string. The relay
checks that credential, then builds new requests to the fixed `site:5173`
upstream without authorization or cookies. This authenticates **the gateway,
not collaborators**. The host gateway must serve a separate preview origin,
authorize both HTTP and upgrades per user and project for this shared starter, and close revoked
connections. Test only through that gateway. Edit `heading` in
`src/hero.en.json` and verify that “A new beginning” updates on desktop and
phone without manual refresh. Restore the original text afterwards.

## Build and type check

For this trusted checkout with Node 24, run the build first to generate the
route tree under `.tanstack/` outside the read-only source mount.

```sh
npx --yes pnpm@10.30.3 install --frozen-lockfile --ignore-scripts
npx --yes pnpm@10.30.3 build
npx --yes pnpm@10.30.3 typecheck
```

## Optional static 3D views

In `src/App.tsx`, import the viewer only where needed. Its parent must have a
height. Use a stable factory returning a fresh Three.js object and resources;
the viewer owns and disposes them. It renders on first display and resize,
not in a continuous loop. Provide English copy and an accessible alternative
for SSR, loading, invalid models and unavailable WebGL 2.

```tsx
import { ModelViewer } from './model-viewer'
import copy from './content.en.json'

function buildModel(T: typeof import('three')) {
  return new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial())
}

export function Product() {
  return (
    <div style={{ height: 'clamp(240px, 45vw, 540px)' }}>
      <ModelViewer create={buildModel} label={copy.product} fallback={<span>{copy.product}</span>} />
    </div>
  )
}
```

For an **existing** self-contained GLB (8 MiB maximum, no external buffers,
textures or decoder dependencies), use `import url from './models/item.glb?url&no-inline'`
and replace `create={buildModel}` with `src={url}`. This does not add an upload
path. Use letters, digits, underscores or hyphens in the filename stem.

Preview and release builds install the Owner's frozen dependencies. Existing
standalone snapshots retain their own pins. Before building a pre-Three.js
snapshot standalone with new 3D source, migrate its package and lock to the
current starter dependencies, retaining its website package name.
