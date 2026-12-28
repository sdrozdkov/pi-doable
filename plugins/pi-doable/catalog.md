# Websites catalog

For a trusted team on a dedicated development host. Start with [Owner setup](README.md) for the plugin, permissions and dedicated HTTPS ingress. For catalog-only use **omit** `PI_DOABLE_UPSTREAM` and `PI_DOABLE_RELAY_KEY`: those are only for the original Shared starter. Keep `PI_DOABLE_PROJECT`, `PI_DOABLE_PI_ORIGIN`, `PI_DOABLE_ORIGIN` and `PI_DOABLE_PORT`. The server needs Git and Docker Compose v2 with a local daemon, not Docker access inside a website. Set these additional Owner-controlled variables:

- **Shared preview ingress change:** use a dedicated DNS parent such as `PI_DOABLE_ORIGIN=https://shared.preview.example.net` (not an IP address). Route `*.shared.preview.example.net` with wildcard DNS and TLS to this gateway. Preserve Host including nonstandard port, Origin, POST, cookies and WebSocket upgrades; no caching or credential logging. Keep Pi and private drafts outside that wildcard. If also using the original Shared starter, continue routing the parent itself for that action.
- `PI_DOABLE_STARTER`: absolute path to a trusted, read-only-for-collaborators copy of `starter/` including Compose, relay, dotfiles, frozen lockfile and the complete `workspace/` template. Never point to a draft.
- `PI_DOABLE_REPO`: absolute path to an initialized **bare** shared Git repository with HEAD pointing at the shared branch. Keep it outside agent-editable folders and separate from the plugin. For a new disposable example from this repo root:

```sh
export PI_DOABLE_STARTER="$PWD/starter"
export PI_DOABLE_REPO="$(mktemp -d)/sites.git"
git init --bare -b main "$PI_DOABLE_REPO"
(
  cd "$PI_DOABLE_REPO" || exit 1
  tree=$(git mktree </dev/null)
  base=$(git -c user.name=Setup -c user.email=setup@example.invalid commit-tree "$tree" -m 'Start catalog')
  git update-ref HEAD "$base"
)
```

As Admin create **Websites** at the configured project via Settings → New here. Keep This device and Coding tools disabled. A Participant can open it in a session, select New website and supply just a name and short brief. Customize the brief to override defaults. IDs start with a lowercase letter; use lowercase letters, digits and single hyphens (up to 48 characters). Generated IDs prefix numeric names with `site-`, truncate at 48 characters and strip a trailing hyphen. For names with no ASCII letters or digits supply a custom ID. A conflicting Git update or taken ID cannot overwrite any website: refresh, check the ID and retry. Viewer and higher can search and use Prepare preview → Open preview in new tab. Don't share a launch link. For a quick disposable demonstration see [browser replay](../../evidence/2/README.md).

For chat, enable the plugin worker facet and native things tools in a session directly under the project. The optional project skill is `.pi/skills/create-website/SKILL.md`; tool instructions work independently of filesystem access. The agent can search, select by name or suggest a prefilled brief. It cannot create or launch. Session-native ticks and placement of the inherited project catalog are checked; no project role is added to the agent. A Participant must review and confirm using their own authenticated page. Refresh an already-open catalog to pick up a new selection or suggestion. Proposals and selection are bounded ephemeral session UI state, not saved content.

## Generated workspace

Creation commits a pnpm 10.30.3 workspace and Turbo 2.8.12 configuration in the same compare-and-set as `sites/<id>`. The root lock includes each website and `packages/*`. On an older catalog without these root files the next creation bootstraps the workspace for existing starter-compatible apps too; it does not rewrite their trees. This assumes one shared starter dependency set. Custom root files, changes to the managed packages or a different root lock require Owner reconciliation before creation. Do not use an unrelated project as the catalog repository.

Only in a **disposable, isolated checkout of trusted reviewed source** (for example the synthetic [workspace replay](../../evidence/2/README.md#workspace-replay)), with no credentials, from the generated root:

```sh
pnpm install --ignore-scripts --frozen-lockfile
pnpm pins studio
pnpm exec turbo run typecheck --filter=landing-studio
```

Replace `studio` with a website ID. `typecheck` runs that website's `build` first to generate routes. `pnpm exec turbo run build --filter=landing-studio` builds just that app. A checkout's scripts, build plugins and app code are **not trusted** by Pi. The plugin never runs workspace commands; it assembles the root lock from the two trusted, disjoint v9-format lockfiles. Preview and release still use the isolated starter dependency path, never root dependencies or Turbo cache outputs.

`@landing/tooling` links exact workspace versions of `@landing/assets`, `@landing/design` and `@landing/integrations`. Their source comes from `starter/src` using the template package file lists. Creation materializes the illustration, base theme and preview integration component/copy from these packages into the new website's `src`; React and Tailwind consume these local snapshots. `pnpm pins <id>` compares them with the linked sources, without writing. A difference can be an intentional edit or a website predating these packages; it is not a release gate. Project design pins and `src/design.css` remain separate.

To upgrade shared sources, review the Owner template, bump package versions and the tooling's exact workspace dependencies, regenerate `starter/workspace/pnpm-lock.yaml` there with the pinned pnpm, and verify a disposable two-website replay. For an existing catalog reconcile managed files and root lock in a reviewed Git migration first. Opt existing websites in by reviewing source updates per website; package changes do not refresh website snapshots, publish or redeploy anything.

## Interfaces for follow-up work

- `catalog.ts` exposes `listWebsites(repo, revision?)` and `createWebsite(repo, brief, person)` behind the authenticated thing methods in `server.ts`. HEAD is the shared revision. Creation writes an isolated index and advances HEAD only by compare-and-set. Discovery reads only `sites/<id>/landing.json` from Git. Strict schema: `id`, `name`, `brand`, `designSystem` (`slug@x.y.z`), `language` (`en`), `bindings`, `domains`, `targets` (arrays of reference strings, never permissions). New websites resolve the pin against the [design library](designs.md) or the built-in starter. Notes in `brief.json` are not active assets, integrations or authorizations. English copy is in `src/hero.en.json` and `src/details.en.json`.
- Every generated website includes its own package, lock, TS/Vite settings and routes. For a standalone build, copy only that website tree outside the workspace and build it like the starter. The private-preview defaults disallow indexing. `/sitemap.xml` intentionally lists no URLs unless a public `VITE_CANONICAL_ORIGIN` is supplied at build time.
- `shared.ts` resolves an exact shared website tree to an authenticated loopback relay. It reads regular Git source blobs only (8 MiB per file), using trusted starter configuration and dependencies, not website-provided container or build instructions. The gateway binds that route and a current-person access check to a single launch. No client-provided host, port or ref. Four concurrent shared trees; cleanup 16 minutes after last prepare or on orderly shutdown. An interrupted Docker daemon or host crash may require manual cleanup of the corresponding `shared-*` Compose project.
- Each shared launch uses a fresh random hostname with a host-only cookie. Tabs retain their own selected trees across navigation and reload while authorized; after expiry prepare a fresh preview. For editing, configure [session drafts and their separate wildcard ingress](drafts.md).

## Shared revision review

Use one Websites catalog for the project. A Viewer or higher can choose **Prepare preview** → **Open preview in new tab**, then return to **Shared review** on the same card to **Post comment**. The commit label comes from the prepared preview. **Review comments** reopens feedback after a reload; **Refresh comments** checks for replies and resolutions. If HEAD moved (including another website's creation), prepare the latest preview and review it before moving unsent text with **Use current revision**. Older comments keep their original revision label. A Participant or higher can **Resolve** feedback on a current or earlier revision.

Choose **Review comments → Shared revision history** to see up to 50 recent changes to this website, newest first. Creation, design adoption and publishing record the acting Pi person ID in Git without a personal email. Times are Git commit times (for publication, candidate creation), not deployment times. The list follows the shared branch’s first parents, not draft snapshots. Releases without a source change appear in deployment receipts rather than as website changes. Older or external commits without plugin attribution show **Not recorded**. This relies on the host keeping the shared Git repository trusted; Git author metadata is not a signature.

Only the current shared revision accepts new comments. No draft access is granted. Plain text (1–1500 characters) is visible to people reviewing this website across sessions, not sent to an agent. Do not post credentials or private information. Author IDs, display names at posting, timestamps, website IDs, full commit IDs and resolutions persist with the catalog thing in Pi state, not Git. Back up Pi state; deleting that thing deletes its feedback. Keep this catalog paired with the same repository and stable IDs. This small-team log is not paginated. [Browser and operation replay](../../evidence/4/README.md).
