# Landing sites catalog

For a trusted team on a dedicated development host. Start with [Owner setup](README.md) for the plugin, permissions and dedicated HTTPS ingress. For catalog-only use **omit** `PI_DOABLE_UPSTREAM` and `PI_DOABLE_RELAY_KEY`: those are only for the original Shared starter. Keep `PI_DOABLE_PROJECT`, `PI_DOABLE_PI_ORIGIN`, `PI_DOABLE_ORIGIN` and `PI_DOABLE_PORT`. The server needs Git and Docker Compose v2 with a local daemon, not Docker access inside a site. Set these additional Owner-controlled variables:

- **Shared preview ingress change:** use a dedicated DNS parent such as `PI_DOABLE_ORIGIN=https://shared.preview.example.net` (not an IP address). Route `*.shared.preview.example.net` with wildcard DNS and TLS to this gateway. Preserve Host including nonstandard port, Origin, POST, cookies and WebSocket upgrades; no caching or credential logging. Keep Pi and private drafts outside that wildcard. If also using the original Shared starter, continue routing the parent itself for that action.
- `PI_DOABLE_STARTER`: absolute path to a trusted, read-only-for-collaborators copy of `starter/` including Compose, relay, dotfiles and frozen lockfile. Never point to a draft.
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

As Admin create **Landing sites** at the configured project via Settings → New here. Keep This device and Coding tools disabled. A Participant can open it in a session, select New site and supply just a name and short brief. Customize the brief to override defaults. IDs start with a lowercase letter; use lowercase letters, digits and single hyphens (up to 48 characters). Generated IDs prefix numeric names with `site-`, truncate at 48 characters and strip a trailing hyphen. For names with no ASCII letters or digits supply a custom ID. A conflicting Git update or taken ID cannot overwrite any site: refresh, check the ID and retry. Viewer and higher can search and use Prepare preview → Open preview in new tab. Don't share a launch link. For a quick disposable demonstration see [browser replay](../../evidence/2/README.md).

For chat, enable the plugin worker facet and native things tools in a session directly under the project. The optional project skill is `.pi/skills/create-landing-site/SKILL.md`; tool instructions work independently of filesystem access. The agent can search, select by name or suggest a prefilled brief. It cannot create or launch. Session-native ticks and placement of the inherited project catalog are checked; no project role is added to the agent. A Participant must review and confirm using their own authenticated page. Refresh an already-open catalog to pick up a new selection or suggestion. Proposals and selection are bounded ephemeral session UI state, not saved content.

## Interfaces for follow-up work

- `catalog.ts` exposes `listSites(repo, revision?)` and `createSite(repo, brief, person)` behind the authenticated thing methods in `server.ts`. HEAD is the shared revision. Creation writes an isolated index and advances HEAD only by compare-and-set. Discovery reads only `sites/<id>/landing.json` from Git. Strict schema: `id`, `name`, `brand`, `designSystem` (`slug@x.y.z`), `language` (`en`), `bindings`, `domains`, `targets` (arrays of reference strings, never permissions). New sites resolve the pin against the [design library](designs.md) or the built-in starter. Notes in `brief.json` are not active assets, integrations or authorizations. English copy is in `src/hero.en.json` and `src/details.en.json`.
- Every generated site includes its own package, lock, TS/Vite settings and routes. Build like the starter from its own directory. The private-preview defaults disallow indexing. `/sitemap.xml` intentionally lists no URLs unless a public `VITE_CANONICAL_ORIGIN` is supplied at build time.
- `shared.ts` resolves an exact shared site tree to an authenticated loopback relay. It reads regular Git source blobs only (8 MiB per file), using trusted starter configuration and dependencies, not site-provided container or build instructions. The gateway binds that route and a current-person access check to a single launch. No client-provided host, port or ref. Four concurrent shared trees; cleanup 16 minutes after last prepare or on orderly shutdown. An interrupted Docker daemon or host crash may require manual cleanup of the corresponding `shared-*` Compose project.
- Each shared launch uses a fresh random hostname with a host-only cookie. Tabs retain their own selected trees across navigation and reload while authorized; after expiry prepare a fresh preview. For editing, configure [session drafts and their separate wildcard ingress](drafts.md).

## Shared revision review

Use one Landing sites catalog for the project. A Viewer or higher can choose **Prepare preview** → **Open preview in new tab**, then return to **Shared review** on the same card to **Post comment**. The commit label comes from the prepared preview. **Review comments** reopens feedback after a reload; **Refresh comments** checks for replies and resolutions. If HEAD moved (including another site's creation), prepare the latest preview and review it before moving unsent text with **Use current revision**. Older comments keep their original revision label. A Participant or higher can **Resolve** feedback on a current or earlier revision.

Choose **Review comments → Shared revision history** to see up to 50 recent changes to this site, newest first. Creation, design adoption and publishing record the acting Pi person ID in Git without a personal email. Times are Git commit times (for publication, candidate creation), not deployment times. The list follows the shared branch’s first parents, not draft snapshots. Releases without a source change appear in deployment receipts rather than as site changes. Older or external commits without plugin attribution show **Not recorded**. This relies on the host keeping the shared Git repository trusted; Git author metadata is not a signature.

Only the current shared revision accepts new comments. No draft access is granted. Plain text (1–1500 characters) is visible to people reviewing this site across sessions, not sent to an agent. Do not post credentials or private information. Author IDs, display names at posting, timestamps, site IDs, full commit IDs and resolutions persist with the catalog thing in Pi state, not Git. Back up Pi state; deleting that thing deletes its feedback. Keep this catalog paired with the same repository and stable IDs. This small-team log is not paginated. [Browser and operation replay](../../evidence/4/README.md).
