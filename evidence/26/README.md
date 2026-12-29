# [#26](https://github.com/sdrozdkov/pi-doable/issues/26) · Project navigation and session-only creation

Review replay after integrating #27: `2217e41` (rail, captures, Catalog tests and plugin typecheck; Sessions run with the same resume assertion). Discovery evidence remains from `937d8f1`. Node 26.15.1, Pi Roam 1.12, disposable **Team** project, synthetic existing Git sites, local browser only. No production data or credentials. Coding contributes a project **main view**, not a persistent session tab. The shortcuts coexist with native Places, Pinned, the session tree and their menus. A project Participant on this host can lack native Make even when Catalog creation is allowed. Neither the shortcuts nor Catalog grant it.

## Replay

Use Node ≥26.15.1, Git, OpenSSL, Chromium and installed plugin and validation dependencies (see [setup](../../plugins/pi-doable/README.md)). From repository root, run serially. Browser checks below use disposable home directories; they need no configured model, Preview origin or deployment. `REDESIGN_EVIDENCE=26` overwrites captures: omit it to run without capture.

```sh
export CHROME_BIN='/path/to/chromium'
(cd plugins/pi-doable && timeout 40 node node_modules/typescript/bin/tsc --noEmit)
(cd plugins/pi-doable && unset PI_DOABLE_CAPTURE && timeout 45 node --import @earendil-works/pi-roam/v1/testing/register --test --test-name-pattern='.*' test/catalog.test.ts)
CATALOG=1 WEBSITE_SESSIONS=rail REDESIGN_EVIDENCE=26 timeout -k 5 140 sh validation/live.sh .
CATALOG=1 WEBSITE_SESSIONS=1 REDESIGN_EVIDENCE=26 timeout -k 5 140 sh validation/live.sh .
CATALOG=1 WEBSITE_SESSIONS=discovery REDESIGN_EVIDENCE=26 timeout -k 5 140 sh validation/live.sh .
```

## Boundaries

The operation tests check empty results, invalid manifests, tied times, a later change to one site, archive and revocation. A valid Website whose Git history date cannot be parsed (year 10000) falls outside the first five known dates, then appears last when more Websites are archived. Rename remains visible to both the cached ranking and search. The tests for existing projects seed synthetic Git fixtures, not an alternative create endpoint. The only `ref.create` for migration runs against a pinned historical plugin, before upgrade. No existing manifest, history, grant, role, deployment or draft requires conversion.

**Historical, not rerun for #26:** [#16 first-prompt evidence and replay](../16/README.md) covers the separate scripted generation, retry, scoped worker denial, authenticated Preview, restart and person-confirmed **Share first draft** path. A blank creation session runs no turn and reserves no ID. No claim of model quality, upload fidelity or release testing from the navigation replay.

The typecheck passed. Catalog tests: seven passed; the opt-in renderer check skipped. The `discovery` replay checked Grid/List/search, focus and leave guards, duplicate names, unknown routes, stale changes, rename, archive and recovery at 1280 and 375 CSS px. The `1` replay checks native grouped menus, split-pane layout, restart, Personal draft isolation, hidden and archived sessions, access loss and a Participant without Make. It waits for the bound Website and checks the resumed session ID before saving the URL for the return journey; the click alone precedes the asynchronous association check.

## Browser evidence

| Capture | What the replay checks |
| --- | --- |
| [Creation session](creation.png) | Keyboard **Show more → New**. Temporarily disconnect the disposable repository, observe an actionable start error, restore and retry. No form, automatic turn or shared placeholder. The no-model warning is intentional. |
| [Library](library.png) | Keyboard **Design System** opens the Editor’s empty library with upload controls, separately from creation. |
| [Editor · 1280](grid.png) | 0, 1, 5 and 6 eligible Websites, then archive one. Open a shared detail by ID. Re-enter from detail and filtered List. Distinguish two Workshops, create an associated session on `west`, and find it under the correct submenu. Hide the inherited Catalog from that session, verify a stale link cannot navigate and the association disappears, restore and resume by keyboard. Check the session ID, not just the name. |
| [Editor creation](phone-creation.png) · [Resume](phone-resume.png) | Resize the touch-enabled Editor viewport to 375px. Tap **Show more → New** from the drawer and verify the disclosure and empty conversation. Reopen the drawer and resume the original associated session by ID. |
| [Viewer library](viewer-library.png) | Open **Design System** from the phone drawer with no versions, then reopen after seeding an existing synthetic version in disposable Git. Verify `Cove Press`, `cove@1.0.0` and **Copy pin**, without source, upload or publish controls. |
| [Viewer drawer · 375](drawer.png) · [Viewer grid](phone-grid.png) | Touch emulation: five visible Websites, no start action. Open the grid, then revoke project access and verify it disappears. |

The normal **Sessions** tree in Places is not replaced; the additional shortcuts duplicate some native links. The expanded Websites group refreshes on a four-second timer for changes outside the current client. The replay has no screenshot renderer configured: cards show “No screenshot.” No physical device or screen-reader claim.

### Refresh regression (#26)

The `rail` replay without `REDESIGN_EVIDENCE` was rerun on `642b1a5` plus the visit-scoped Refresh fix (Node 26.15.1, disposable Team project). Keyboard **Website → Studio → All websites → Refresh** previously reopened Studio. The grid now stays visible. Re-entering Studio through the rail opens detail again; **Switch website → Field guide → Refresh** keeps Field guide. The full rail replay passed. Captures above are historical, not from this run.

### Existing Website replay follow-up

On `642b1a5`, the Participant worker tried to select Open Studio before either fixture existed (`forbidden`). The #17 operations and #23 Apply replays also called the retired direct creation method. With `f820e19`, the Participant run prepared both shared fixtures before Viewer selection; `sh validation/catalog.sh` passed at 375 and 1280 CSS px, and `DRAFTS=apply sh validation/catalog.sh` passed all four browser checks. Apply and operations seed pre-existing Websites in disposable Git; generation, sharing and reconciliation still use public operations.

After merging `31dc4a0` (`f49767e`), `GENERATION=operations sh validation/catalog.sh` passed (22 markers, default order cases, fixture relay). With local Compose and Chromium, `(cd validation && CATALOG_SMOKE=1 npm test -- catalog.test.ts)` passed (one test, both roles, one focused Website, separate Preview tabs and revocation). Node 26.15.1 for live Pi; Vitest alone used nvm Node 26.15.0 because the bundled runtime rejected the native Rolldown binding. No new captures or deployment.

### Bound session Refresh (#26)

On `a6fd766` the native `1` replay with new assertions failed separately for **Website: Studio → All websites → Refresh** and **Website: Studio → Switch website → Gallery → Refresh**. With `80e0249`, the full `1` and `rail` replays passed (commands above without `REDESIGN_EVIDENCE`; Node 26.15.1, disposable Team project). The desktop grid remains visible; the 375 px Participant stays on Gallery and re-entering from the Studio conversation resumes Studio. Rail keyboard Refresh still preserves the grid and switched detail. No historical captures replaced.

### Refresh completion check (#26)

On `7be45e4` plus this validation change, the `rail` (Enter) and `1` (click) replays passed without `REDESIGN_EVIDENCE` (Node 26.15.1, disposable Team projects). Both now observe **Loading websites…** from activation through disappearance and require enabled **Refresh** before checking the grid or switched detail. In a temporary negative control, disconnecting only the synthetic repository for one keyboard Refresh left **Retry** and the stale Studio card visible. The old check accepted that result; the shared check rejected it. Restoring the fixture and pressing **Retry** allowed the replay to continue. No captures replaced.
