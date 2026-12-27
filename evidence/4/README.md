# #4 · Review a shared revision

Playwright screenshots of a disposable Pi Roam test server, two invited people and a real local Compose preview over TLS. No external account, LLM or live Pi installation.

1. [Viewer’s separate shared preview tab](shared-preview.png) — TanStack Start site created by the Participant.
2. [Viewer after reloading Landing sites](viewer-reloaded.png) — open feedback, author, time and shared commit label (1280 × 812).
3. [Participant resolves the same note](participant-resolved.png) — phone-size Chromium touch emulation (375 × 812).

## Replay

From the repo root use the dependencies in [the catalog replay](../2/README.md): Pi Roam 1.12.0 and compatible Node, plugin development dependencies, Git, OpenSSL, Chromium, Docker Compose v2 with a local daemon. The plugin's `node_modules/@earendil-works/pi-roam` must resolve to the same runtime as the fixture. Use disposable test state, not a running installation. Captured with Node 26.15.0, one patch below the runtime's declared minimum; prefer ≥26.15.1.

```sh
export PI_ROAM_ROOT="$(cd plugins/pi-doable/node_modules/@earendil-works/pi-roam && pwd -P)"
export CHROME_BIN=/absolute/path/to/chrome-headless-shell
(cd plugins/pi-doable && npm run check && node --import @earendil-works/pi-roam/v1/testing/register --test test/review.test.ts)
(cd validation && npx --yes pnpm@10.30.0 install --frozen-lockfile && npm run typecheck && REVIEW_SMOKE=1 EVIDENCE=1 npm test -- review.test.ts)
```

Omit `EVIDENCE=1` to test without replacing screenshots. The browser test allocates dynamic loopback ports and a random shared Compose project; it does not use host port 5174.

## What was checked

- Browser and authenticated host: Participant creates a site. Viewer prepares and opens it, posts a comment and reloads. The review label and stored full commit match Git; the author matches the invited Viewer. Participant resolves it, Viewer refreshes and sees the change. Git HEAD is unchanged. Advancing HEAD while composing rejects stale feedback and requires explicit revision selection without losing text. Filtering a reviewed card out and back in after HEAD changes preserves the reviewed commit and blocks posting against the new one.
- The Viewer can read the native agent conversation but cannot send. After downgrading the Participant to Viewer, invoking the previously granted `submit` with a harmless prompt returns `forbidden`. Inherited device and coding tools are disabled. The authenticated Viewer Catalog reference exposes no draft read, save, draft preview, creation, edit suggestion, design publication or resolution operation. Site publishing authorization is tested separately under #7, not inferred from absent methods here.
- Operation test: two sessions, Pi reload, authenticated author and server time, worker exclusion, wrong site, stale revision, invalid input, revocation and resolution of historical feedback. Even an extra Editor grant on the catalog alone cannot authorize a project Viewer to resolve, edit a draft or create a site.

This covers the **shared revision** alternative only; no private draft sharing, visual annotations, physical phone or untrusted-user sandbox. Feedback is per catalog, not part of the site or Git history. See [usage and storage](../../plugins/pi-doable/catalog.md#shared-revision-review).
