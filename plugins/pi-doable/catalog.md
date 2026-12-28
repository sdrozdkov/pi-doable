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

As Admin create **Websites** at the configured project via Settings → New here. Keep This device and Coding tools disabled. During rollout a Participant can still choose **Create from brief** and supply just a name and short brief in the project, a general session or an unbound creation session. Customize the brief to override defaults. IDs start with a lowercase letter; use lowercase letters, digits and single hyphens (up to 48 characters). Generated IDs prefix numeric names with `site-`, truncate at 48 characters and strip a trailing hyphen. For names with no ASCII letters or digits supply a custom ID. A conflicting Git update or taken ID cannot overwrite any website: refresh, check the ID and retry. Viewer and higher can search and use Prepare preview → Open preview in new tab. Don't share a launch link. For a quick disposable demonstration see [browser replay](../../evidence/2/README.md).

For chat, enable the plugin worker facet and native things tools in a session directly under the project. The optional project skill is `.pi/skills/create-website/SKILL.md`; tool instructions work independently of filesystem access. The agent can search, select by name or suggest a prefilled brief. It cannot share, launch or deploy. It can generate a Session draft in a new Website session. Session-native ticks and placement of the inherited project catalog are checked; no project role is added to the agent. For sharing, a Participant must review and confirm using their own authenticated page. Refresh an already-open catalog to pick up a new selection or suggestion. Proposals and selection are bounded ephemeral session UI state, not saved content.

## Native website sessions

In the Coding app, open the configured project or one of its sessions. Expand **Websites** in the rail, or open the existing catalog thing and use **Website sessions** on a card. The rail follows the active project path. Collapse and reopen it after catalog changes. Pi’s normal session rows, including Rename and Archive, stay in place. An archived session disappears from the group; restore it through Pi. General conversations are not grouped by title. Use one catalog per project and keep that thing and its Pi state across upgrades.

- **New website** opens a native empty conversation. No agent runs until you send. The hint below the composer links to Websites. For shared work, ask Pi to propose a shared brief or use **Create from brief** for confirmed shared creation. A successful creation binds the conversation once. Older creation sessions without a recorded starter still support the confirmed brief.
- **New session** on a website opens another native conversation for that ID. Open the website from below the composer. **Edit personal draft** is available inside a session only. Each person's first draft starts from the shared HEAD at first edit, not a release or another draft. Save before leaving. The active session’s **Archive** action in the **Websites** group warns about unsaved draft fields. Cancel keeps your edits; confirming discards unsaved changes and runs Pi’s Archive. Other Pi entry points (including the ordinary session tree and commands), Delete, and browser navigation are outside this guard.
- Both start actions require catalog creation access **and** Pi offering Make for sessions at the project (normally Editor or Admin in Pi Roam 1.12). Native session defaults and restrictions still apply. Participants without Make can resume accessible sessions and edit there; ask an Editor to start one. A Viewer cannot create or edit. The plugin does not grant agent send, install models or change machine access.
- In chat, `current` identifies the dedicated website, if any. `find` and `select` browse shared websites without rebinding. For duplicate names choose by exact ID. If you select a different website, open or refresh the catalog and expand **View [name] · [ID] sessions** to choose an accessible session. The original conversation still opens its own website and saved draft. Selection is temporary; session links persist in the catalog thing, separately from Git. A host interruption between a native make or Git commit and the Pi metadata write can leave an unassociated session or shared website: check both before retrying.

### First website from chat

**This draft is visible in this session, not in the shared catalog.** Current and future session readers and agents may see prompts, attachments, tool inputs, generated content and retained versions. Sharing a session can widen that audience. Don’t include secrets or private material.

Configure [draft Preview](drafts.md), one trusted Pi writer and durable catalog per repository. Use **New website** and send Pi a brief (turn off Chat mode to address Pi). For example: “Create a River Assembly conference site with field tracks and a morning agenda.” Attach references only if available under existing native controls. Choose an explicit design version or work independently. `creation_guidance` reads just that pin’s untrusted style guidance. A matching brand is a suggestion, not a pin.

The `generate` agent tool invokes `generateSession` under the native `propose` tick in its own creation session. It does not look up a sender or act for a person. Chat checks fresh native direct inheritance and worker ticks against the project recorded at session creation. There is no person lookup for that path. No worker grant for Preview, sharing or release. The Git author is the Pi session agent with its session ID. Session worktrees and pending references are distinct from every Personal draft. The separate person-only `generate` RPC still creates a Personal draft for its authenticated caller. A worker cannot read that draft or resume its request. Older unbound sessions without a creation marker report `confirmedOnly`; use **New website** for generation instead.

Generation checks bounded input, reserves a unique project ID under the creation lock, stages only trusted infrastructure and generated files, validates the manifest, removes temporary staging and runs each page through the constrained private Compose pool. A pin must provide at least 4.5:1 contrast between paper and both ink and accent. An incompatible pin is rejected rather than modified. A failed check (including capacity) leaves the session unbound; retry when corrected. There is no automatic sharing, integration or deployment. A successful check saves an authored Git checkpoint under `refs/doable/first/` and the binding in Pi; the corresponding worktree is materialized from that commit on demand. Resume via the original session. Keep private Git objects, Pi metadata and backups protected; interruption before binding can leave an unreachable-from-Pi checkpoint, but no ID reservation. A successful retry in that same draft scope replaces the pending reference even if a collision changes the website ID. Unreferenced objects remain subject to Git retention. Session archive retains saved drafts.

Review the assumptions and pin below the composer. Participants and above with session access can choose **Preview session draft** → **Open session draft in new tab**, or confirm **Share first draft** for that exact checkpoint. For a Personal draft these actions remain owner-only. The share commit records the confirming person. It adds the checked site tree against the current shared revision by compare-and-set, preserving sibling sites. If interrupted after Git updates, retry the confirmation to finish linking; it checks ancestry instead of creating a duplicate. This is initial sharing only, not an editor, release or general Apply. Iteration and restore are available in native chat; see [Session checkpoints](drafts.md#session-checkpoints).

### Disposable replay

With plugin and validation dependencies installed, Node 26, Chrome/Chromium, Git and OpenSSL, run from the checkout root:

```sh
(cd plugins/pi-doable && npm run check && env -i PATH="$PATH" HOME="$HOME" npm test)
(cd validation && CHROME_BIN='/path/to/chrome' WEBSITE_SESSIONS=1 sh catalog.sh)
```

For generation, also install Docker Compose v2 and the local starter build dependencies. Use disposable data only:

```sh
(cd validation && CHROME_BIN='/path/to/chrome' GENERATION=1 sh catalog.sh)
# Optional trusted isolated attachment replay only: testServer default machine,
# temporary HOME, coding tools disabled. No change to real Pi or grants.
(cd validation && CHROME_BIN='/path/to/chrome' GENERATION=attachments sh catalog.sh)
```

The [scripted Faux replay](../../evidence/16/README.md) uses real native chat and worker tools, synthetic data, authenticated Compose Preview and explicit initial sharing. Attachment mode sends a synthetic swatch. This checks tool execution, not unscripted inference or image interpretation. Neither run deploys or needs host port 5174.

The `WEBSITE_SESSIONS` mode runs a disposable local Pi, test invites and a temporary bare repository. It does not need a model, Compose deployment or port 5174. It checks empty conversation → explicit confirmation → restart, native rail and project editing entry, a 375px Participant, two people’s drafts, access changes, native sibling Rename, grouped Archive cancel/confirm, selection by name from a bound session and return to the original saved draft, privacy and retry. Pi can log `session closed` when the test archives a running session. The default catalog and draft replays continue to use the separate confirmed brief action.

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

- `catalog.ts` exposes `listWebsites(repo, revision?)` and `createWebsite(repo, brief, person)` behind the authenticated thing methods in `server.ts`. HEAD is the shared revision. Creation writes an isolated index and advances HEAD only by compare-and-set. Discovery reads only `sites/<id>/landing.json` from Git. Strict schema: `id`, `name`, `brand`, `designSystem` (`slug@x.y.z` or `null` for independent designs), `language` (`en`), `bindings`, `domains`, `targets` (arrays of reference strings, never permissions). New websites resolve the pin against the [design library](designs.md) or the built-in starter. Notes in `brief.json` are not active assets, integrations or authorizations. English copy is in `src/hero.en.json` and `src/details.en.json`.
- Every generated website includes its own package, lock, TS/Vite settings and routes. For a standalone build, copy only that website tree outside the workspace and build it like the starter. The private-preview defaults disallow indexing. `/sitemap.xml` intentionally lists no URLs unless a public `VITE_CANONICAL_ORIGIN` is supplied at build time.
- `shared.ts` resolves an exact shared website tree to an authenticated loopback relay. It reads regular Git source blobs only (8 MiB per file), using trusted starter configuration and dependencies, not website-provided container or build instructions. The gateway binds that route and a current-person access check to a single launch. No client-provided host, port or ref. Four concurrent shared trees; cleanup 16 minutes after last prepare or on orderly shutdown. An interrupted Docker daemon or host crash may require manual cleanup of the corresponding `shared-*` Compose project.
- Each shared launch uses a fresh random hostname with a host-only cookie. Tabs retain their own selected trees across navigation and reload while authorized; after expiry prepare a fresh preview. For editing, configure [Personal drafts and their separate wildcard ingress](drafts.md).

## Shared revision review

Use one Websites catalog for the project. A Viewer or higher can choose **Prepare preview** → **Open preview in new tab**, then return to **Shared review** on the same card to **Post comment**. The commit label comes from the prepared preview. **Review comments** reopens feedback after a reload; **Refresh comments** checks for replies and resolutions. If HEAD moved (including another website's creation), prepare the latest preview and review it before moving unsent text with **Use current revision**. Older comments keep their original revision label. A Participant or higher can **Resolve** feedback on a current or earlier revision.

Choose **Review comments → Shared revision history** to see up to 50 recent changes to this website, newest first. Creation, design adoption and publishing record the acting Pi person ID in Git without a personal email. Times are Git commit times (for publication, candidate creation), not deployment times. The list follows the shared branch’s first parents, not draft snapshots. Releases without a source change appear in deployment receipts rather than as website changes. Older or external commits without plugin attribution show **Not recorded**. This relies on the host keeping the shared Git repository trusted; Git author metadata is not a signature.

Only the current shared revision accepts new comments. No draft access is granted. Plain text (1–1500 characters) is visible to people reviewing this website across sessions, not sent to an agent. Do not post credentials or private information. Author IDs, display names at posting, timestamps, website IDs, full commit IDs and resolutions persist with the catalog thing in Pi state, not Git. Back up Pi state; deleting that thing deletes its feedback. Keep this catalog paired with the same repository and stable IDs. This small-team log is not paginated. [Browser and operation replay](../../evidence/4/README.md).

## Upgrading to Websites

Update the trusted plugin, starter and project skills together. Keep the existing catalog, Pi state, project configuration, Git repository and adjacent draft, integration and deployment data. **Do not create a replacement catalog.** Pi stores each instance's display name independently of the plugin title. If its previous label remains in navigation, use native Rename to call it **Websites** if desired. The plugin never rewrites user names, source or copy.

Compatibility exceptions:

- `doable.sites`, its thing/view and tool namespaces, tick IDs (including `createSite`, `launchSite`, `reviewSite`) and thing values stay stable for grants, links, feedback and release history. Skill names change; tool calls do not.
- `sites/<id>/landing.json`, generated `site-` slug prefixes, `landing-<id>` application packages, `@landing/*` workspace packages and their frozen lock remain the storage/build contract, including for new siblings. Creation compares managed files byte-for-byte; publishing checks the package against the trusted template. Changing these names alone would break mixed workspaces and old drafts.
- Compose service `site`, integration payloads and release approvals keyed by `site` remain external contracts. Historical evidence, research, the legacy author fixture and the upgrade test intentionally retain earlier wording.

### Disposable verification

Use a trusted full checkout containing baseline `f75263bc4405cf7ea7208ddeabb256134974e274`, [plugin prerequisites](README.md), Git, tar, Docker Compose, OpenSSL and Chromium. Set `CHROME_BIN` if not using Playwright's browser. Leave `EVIDENCE` unset.

```sh
(cd plugins/pi-doable && npm run check && npm test && pi-roam plugin check .)
cd validation
corepack pnpm install --frozen-lockfile
npm run typecheck && npm test
CATALOG_SMOKE=1 npm test -- catalog.test.ts
UPGRADE_SMOKE=1 sh catalog.sh
```

The first browser workflow checks creation, search and separate-tab Preview at 375 and 1280 CSS px. The upgrade replay loads the pinned plugin and starter in a temporary test server, saves a website, comment and private draft as a Participant, then restarts with the current plugin and starter. It reopens the same catalog in the same session, previews both versions, adds a sibling and verifies Viewer access to the original shared website. No live installation is needed. To audit terminology from the repository root, run `git grep -in landing -- ':!evidence' ':!docs/research'` and compare against the exceptions above; this also checks tracked hidden skills and camel-case variants.

For a deeper upgrade check, repeat with disposable data in both the baseline workspace and an older layout (commit only the `sites/` tree before making drafts):

1. In the baseline catalog, create `2026 Landing sites — été 🌿` with custom copy. Record its card, shared revision, `git rev-parse HEAD:sites/site-2026-landing-sites-t` in the disposable repository, and the grants for two Participants and a Viewer. Have the Viewer comment on that revision.
2. Save three distinct drafts: one Participant in two sessions, the other in the first session. Record each draft including its base and version. Capture the review and both targets’ release histories, including any blocked and rollback records. Use a populated disposable fixture to check nonempty history; do not publish to a real target.
3. Reload the same project with the current plugin and starter. Search as the Viewer with `LANDING SITES`. Compare the entire card, grants, review, drafts and ordered histories with the originals, including historical messages. HEAD must not move.
4. Create a sibling, reload and check both cards. The original subtree hash and histories must be unchanged, the lockfile must include the original importer, and the sibling must have empty history. Only the shared revision should change in the drafts. Save with a pre-upgrade version and check that neither HEAD nor the other Participant’s copy changes.

## Discovery and optional Shared revision screenshots

Search by name, brand or ID. Grid and List show the last shared change and a separate route status for staging and production. **Routed** means a route was observed, not that it is healthy or serves the latest change. **No route** means confirmed absence. **Route unknown** or **Status unavailable** means observation failed or is unsupported. **Disabled** and **Unconfigured** describe deployment settings, not an unpublish action. See [release history](publishing.md) for revision, health and receipts. Open the card, or use its actions menu to reach sessions, feedback/history or Preview and releases. **Switch website** offers recently visited websites first. **All websites** returns to the results without discarding open forms. Selecting a card doesn't create a draft. Refresh to pick up changes made elsewhere.

For images, the Owner installs `renderer/` alongside `starter/` **outside editable folders**. Run `npm ci --ignore-scripts` in `renderer/`. Provide a maintained, sandbox-capable Chromium installation (tested with Chromium headless shell on macOS). Set these absolute paths on the Pi server and restart:

```sh
export PI_DOABLE_CAPTURE=/owner/pi-doable/renderer/render.mjs
export PI_DOABLE_CHROME=/owner/bin/chrome-headless-shell
```

Both paths are trusted executables. Never accept them from project content. No Preview setup, secret or browser profile is needed for capture. Leave either unset to disable capture. Cards remain usable with neutral placeholders. Capturing uses additional Docker and Chromium capacity: one capture at a time, 12 outstanding maximum, 32 in-memory cache entries keyed by repository, project, website, Shared revision and `/`. Failed captures may be retried on Refresh. The first cold image can take several seconds; browsing doesn't wait for it. A new shared HEAD invalidates the previous key, including after another website changes. Access and the head are checked even on a cache hit.

The server exports regular `src/` blobs from the validated shared Git tree, never a worktree. Only the restricted Compose **site** service runs, on its internal network with no relay or published ports. SSR and CSS are read within the container. A separate short-lived sandboxed Chromium, with a fresh profile, JavaScript and service workers disabled, offline routing and a restrictive CSP, renders the static snapshot. Only raster PNGs go to Pi. No Preview grants, integration calls, Edit surface, external assets or private draft rendering are involved. The List uses embedded PNG/WebP favicons or the starter's brand mark rasterized as a favicon, otherwise an initial. Client-only content or network-dependent styling may differ from Preview. This is not a sandbox for untrusted host users; retain the trusted-host restrictions above.

### Disposable replay from repository root

Install the plugin and validation dependencies first (see root README). Requires Docker Compose v2, OpenSSL, Node ≥26.15.1 and GNU `timeout`. Use a local Chromium binary supporting sandboxed headless rendering. No existing Pi workspace, session or deployment is used.

```sh
(cd renderer && npm ci --ignore-scripts)
export CHROME_BIN=/absolute/path/to/chrome-headless-shell
export PI_DOABLE_CHROME="$CHROME_BIN" PI_DOABLE_CAPTURE="$PWD/renderer/render.mjs"
(cd plugins/pi-doable && timeout -k 5 90 node --import @earendil-works/pi-roam/v1/testing/register --test test/catalog.test.ts)
WEBSITE_SESSIONS=discovery timeout -k 5 60 sh validation/catalog.sh
CAPTURE=1 WEBSITE_SESSIONS=discovery timeout -k 5 120 sh validation/catalog.sh
WEBSITE_SESSIONS=1 timeout -k 5 90 sh validation/catalog.sh
```

`validation/discovery.mjs` checks distinct empty states, retry after disconnecting the synthetic repository, custom Pi semantic colors, duplicate names, padded brand filtering, focused grid/list descriptions in Chromium’s accessibility tree, keyboard focus through Retry and Switch website → Search websites, return focus, menus, unsent feedback and release history. Canceling New website with a hidden comment leaves the note intact; clearing it permits a single new session. It checks two columns vs stacked cards at 1280 and 375 CSS px (Editor and touch-emulated Viewer), rejects a saved draft version as a capture source and, when enabled, decodes a nonuniform 512×320 screenshot and a 24px favicon. `validation/sessions.mjs` drags Pi's real Chat split, then the sidebar divider on the standalone Websites page, and exercises Grid → List → website in the narrowed pane. The authenticated operation test reports cold/warm times and checks stale and revoked reads. Example with cached Docker layers: 3.58 s first capture vs 45 ms repeated read; not a latency guarantee. Without capture configuration the image operation test skips. This does not test physical phones, remote favicons, or private Edit/Widget rendering.

### Rename, archive and restore

In Grid or List, use the actions menu beside the website ID. Participants and above with the catalog’s human Create website permission can **Rename** or confirm **Archive website**. Deployments remain live. This is organization, not access revocation: project readers can toggle **Archived websites**, search there and open sessions, Preview and release history with their normal permissions. Use **Restore website** in that menu to return it to discovery. Refresh other open catalogs after changes. A stale change requires a refresh and a fresh decision.

The validated shared manifest supplies the initial name. Catalog overrides and archive state are saved in Pi alongside the session associations, keyed by stable website ID; keep the same catalog and include Pi state in backups. Names do not change native session titles, source, brand, target routes or private drafts. Archived IDs remain occupied. Bound sessions still open their own website. No new chat actions or deployment grants.

From the repository root with the above prerequisites (Pi Roam 1.12, Node 26, Chromium, Docker Compose for the final command), use disposable test hosts only:

```sh
(cd plugins/pi-doable && timeout -k 5 60 node --import @earendil-works/pi-roam/v1/testing/register --test test/identity.test.ts)
WEBSITE_SESSIONS=discovery timeout -k 5 90 sh validation/catalog.sh
DRAFTS=1 PUBLISH_FLOW=identity timeout -k 5 210 sh validation/catalog.sh
```

The first checks concurrent writes, denied requests and discovery. The second covers rename, stale confirmation from another tab, cancellation, reload, saved draft, Viewer history and recovery. The last confirms a synthetic local staging release, renames and archives the website, compares release receipts and Git refs, opens archived history and reloads the exact original staging URL. No external target is used.
