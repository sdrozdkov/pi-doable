# Personal drafts

The current labels **Edit session draft** and **Preview my session draft** refer to your Personal draft. The [chat-generated Session draft](catalog.md#first-website-from-chat) instead uses **Preview session draft** and a separate worktree. Session visibility alone does not grant Preview.

Use [catalog setup](catalog.md) on one trusted Pi server with its own bare repository. Keep inherited **This device** and **Coding tools** disabled. No production credentials. Filesystem and shell access can bypass these controls. Neither a worktree nor Compose confines Pi workers.

## Owner configuration

- Set `PI_DOABLE_DRAFT_ORIGIN` to a dedicated HTTPS **parent** origin (e.g. `https://drafts.preview.example.net`, no slash). Provide wildcard DNS, certificate and TLS ingress for `*.drafts.preview.example.net` to the same loopback gateway `PI_DOABLE_PORT` as the shared preview host. Preserve **Host** including nonstandard port, Origin, cookies, POST and WebSocket upgrades. Allow only the shared preview host, its catalog wildcard and the separate draft wildcard on this ingress. No caching, request body/cookie logging, other apps, or public port forwards. Keep Pi on a separate website. Without this setting private preview launch fails closed. Shared and draft launches never use each other's cookies. Launch links are one-use bearer credentials (30 seconds); never send them to chat. The host-only preview cookie lasts 15 minutes; it is not Pi sign-in. Project/session revocation closes streams and denies requests independently of cookie expiry.
- `PI_DOABLE_DRAFT_LIMIT` (4, max 64) bounds concurrent draft Compose projects, independently of shared previews. `PI_DOABLE_CPUS` (2, max 32) and `PI_DOABLE_MEMORY_MB` (1024, max 32768) apply **per container** (website and relay); 128 PIDs each. `PI_DOABLE_IDLE_SECONDS` (1800, max 86400) since last prepare/save from the editor or authorized HTTP activity. All are positive integers. Inactive tabs and WebSocket heartbeats do not keep containers running. At capacity, edits can still be saved; retry Resume preview after a slot frees up. Limits are not disk quotas or limits on Docker image build resources.
- Keep the repository path stable, absolute, without `$`, writable by the Pi server and outside editable projects. Reserve the adjacent `<repo>.drafts/` (durable detached worktrees; back up together with repo and Pi state) and `<repo>.runners/` (Owner-only Compose descriptors) exclusively for this instance. `draft-*` subdirectory names under runners are the corresponding Compose project names for `docker ps --filter label=com.docker.compose.project=NAME`. Idle/orderly shutdown removes containers and runner descriptors, **not** worktrees. The next gateway initialization reconciles leftover descriptors before allowing previews; ensure Docker is available first. Do not prune drafts as idle cleanup. Plan disk retention manually with collaborators. Keep the trusted starter and Compose template outside worktrees.

## Editing

Participant or higher: in a project **session**, open Websites. **Prepare preview** in the shared section launches the canonical website. **Edit session draft** checks out a detached website editing worktree on first use and starts the actual Compose app. **Open draft in new tab** launches that private app. Save to update the tab through Vite. Return to that session and reopen the editor to resume saved, uncommitted edits. **Resume preview** issues a fresh link after idle/expiry. Changing sessions or accounts selects another draft, even in a shared chat. Close discards unsaved form input. A stale save is rejected: copy your text, reopen and compare before trying again. Existing drafts keep their base when the shared revision changes.

The native editor updates the five English hero messages used across the starter routes. It is not an arbitrary source editor. Optional [edit skill](../../.pi/skills/edit-website/SKILL.md): `suggest_edit` proposes changed fields in this chat. Reopen the editor → Review suggestion → inspect the fields → Save draft. A suggestion is session-visible and ephemeral; only the person can load, save or preview their own draft. Never paste private links or credentials into chat.

## Integration points

- `Catalog` people-only `editDraft` tick: `draft({id})`, `saveDraft({id,version,copy})`, `previewDraft({id})`. Identity and workspace come from the authenticated hold, never tool input. Agent `suggestEdit` can submit copy only, not choose another session or read a private draft. Shared review (#4) should use a separate project-authorized revision, not a private launch ticket.
- `drafts.ts` is **server-only**. After checking current session and project access, `editDraft(repo, workspace, person, id)` yields `{base, shared, version, copy}`; `draftLocation(repo, workspace, person, id)` yields `{key, dir, src}`. `dir` is a detached Git root per project/session/person/website, `src` the selected `sites/<id>/src` mounted read-only. Neither helper grants access. #6: keep binding permissions outside this tree. #7: base is the detached commit; capture the website changes against it in an isolated index and reauthorize. `version` protects only the copy file, **not** a publish candidate. Never reset or commit the user's worktree to collect a release.

For mock analytics, test webhooks and mock forms in a private draft, see [preview integrations](integrations.md).

### Resume Preview from Websites

In your website session, choose **Preview my session draft** without opening the copy form, or use **Resume preview** in the editor. This starts the same isolated draft after idle. Only saved changes appear. Click **Open draft in new tab** separately; if the link expires, resume again. The alternative **Prepare preview** under **Shared revision** names the prepared commit before opening it. Neither action publishes anything. Do not copy launch links into chat or Edit.

The development starter uses TanStack scroll restoration during hot reload. A fresh tab starts at `/`. Leave the existing draft tab open during idle, renew and open the new grant in the same browser profile, then reload the old tab to return to its route. The starter can restore scroll on that reload; other sites and browsers may differ. A new Shared revision launch has its own origin and does not refresh an older tab.

For an application rendering error (HTTP 5xx on a page request), **Retry** reloads the current page. **Ask Pi to fix** offers authorized editors a request to review and send themselves in the website session. For a failing Shared revision the request identifies the website and commit to compare against your Personal draft. No automatic message, logs or URLs. Viewers can retry but cannot request edits here. For an unavailable host, retry preparation or ask the host administrator to check access, origins, Compose and capacity. Application-handled errors returned as successful pages remain under the website's control.

Verification from `validation/` with the dependencies and Chrome described in the repository README, Docker Compose and port 5174 free. Run serially with disposable test hosts:

```sh
npm test -- gateway.test.ts draft-origin.test.ts
WEBSITE_SESSIONS=1 sh catalog.sh
sh catalog.sh
COMPOSE_SMOKE=1 npm test -- browser.test.ts
DRAFT_SMOKE=1 npm test -- drafts.test.ts
INTEGRATION_SMOKE=1 npm test -- integrations.test.ts
```
