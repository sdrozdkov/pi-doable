# [#17](https://github.com/sdrozdkov/pi-doable/issues/17) · Chat edits and Session checkpoints

Disposable Pi Roam 1.12 test server, local Git and constrained Compose Preview, two Chromium profiles (375px Participant, 1280px Editor). All content is synthetic. Pi’s **Faux** provider is scripted: the browser sends real turns that invoke the public worker tools, but it does not test a model’s planning, quality or ability to follow instructions. The test checks returned data and authenticated pages, not the provider’s stock final messages.

| Session | Authenticated Preview |
| --- | --- |
| [Participant requests Visit and a stacked hero](conversation.png) | [Updated homepage in the already open tab](edited.png) · [New route and working FAQ](visit.png) |
| [Editor requests restore after restart](restore-request.png) | [Original split hero and navigation](restored.png) · [Still available after failed repair](after-failure.png) |

## Replay

Use `6082d81` for the commands below. Use `84517d5` only to reproduce the original iterate capture: `REDESIGN_EVIDENCE=17 GENERATION=iterate timeout -k 10 380 sh validation/catalog.sh`. Its generation selector recognizes only `1`, `attachments` and `iterate`; other values can silently run the wrong scenario.

Start from a disposable checkout with Git, OpenSSL, Node ≥26.15.1, Chromium, local Docker Compose v2, and installed plugin and validation dependencies as in [#16](../16/README.md). Use no credentials. No real Pi settings, public addresses or live services. Run serially. The live fixture creates its own temporary HOME and project, hides inherited machine and coding tools, and uses two bounded draft slots (one live and one for isolated route validation). **Only** `REDESIGN_EVIDENCE=17` enables PNG output for this replay. Omit it for checks without overwriting these files. Use a Vitest-compatible Node executable for standalone validation if the Pi-bundled binary blocks native bindings.

```sh
set -e
unset CAPTURE EVIDENCE REDESIGN_EVIDENCE
export CHROME_BIN='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
home=$(mktemp -d); trap 'rm -rf "$home"' EXIT
(cd plugins/pi-doable && timeout 60 npm run check && timeout -k 5 360 env -i PATH="$PATH" HOME="$home" node --import @earendil-works/pi-roam/v1/testing/register --test --test-concurrency=1 test/*.test.ts)
(cd validation && timeout 60 npm run typecheck && timeout -k 5 180 env -i PATH="${VITEST_BIN_DIR:+$VITEST_BIN_DIR:}$PATH" HOME="$home" npm test)
GENERATION=operations timeout -k 5 60 sh validation/catalog.sh
GENERATION=bindings timeout -k 10 380 sh validation/catalog.sh
GENERATION=reconnect timeout -k 10 380 sh validation/catalog.sh
GENERATION=iterate timeout -k 10 380 sh validation/catalog.sh
GENERATION=1 timeout -k 10 600 sh validation/catalog.sh
WEBSITE_SESSIONS=1 timeout -k 5 240 sh validation/catalog.sh
DRAFTS=1 INTEGRATIONS=1 timeout -k 5 360 sh validation/catalog.sh
```

## What the assertions establish

- **Native UI + public tools.** The Editor creates River Assembly. A Participant sees the disclosure, retries creation without duplication, and asks for a renamed, stacked hero and new route. Preview updates without a manual reload; tracks remain and the new FAQ opens. Both people see the session worker’s work. Access and exact base are rechecked, including on resume. Moving both the session and its Catalog to another project blocks resume even with direct inheritance intact.
- **Operation boundary.** Concurrent writes based on the same checkpoint produce one winner. Exact replay returns its receipt. A changed replay and stale resume fail. Preview expires while idle. After Pi restart the Editor restores the first version and sees the saved text, original routes and layout. The history assertion checks the ordered creation, structural edit, race winner and restore IDs. The explicit restore gets a distinct ID, leaving the later edit recoverable.
- **Failure.** A disposable relay fixture returns application and infrastructure 503s on a secondary route. Only the former consumes a repair. An invalid repair exhausts the default one extra attempt. Interleaved failures do not reset the counter. The worker gets failed input separately, no new checkpoint, and Preview still renders the last good version after reload. This is route SSR validation, not a production build.
- **Isolation.** The test denies worker calls for other sessions, personal data, Preview, binding grants, sharing and deployment. A signed-in Participant explicitly binds mock analytics; the next chat edit enables its development controls without changing the binding. The fifth checkpoint records this edit. Mock tracking requires a click. Another Personal draft is unchanged. The catalog remains empty until an explicit authenticated share.
- **Shared revision start.** The confirming session retains history. A new session on that generated site starts from exactly the shared composition with no other session’s history. The test saves different Personal copy there before the first chat edit, then checks both versions, the Shared revision and staging release list independently. No release or deployment is attempted by a person.

## Scope and limits

The pre-agreed seams are native Pi UI, public Catalog/worker calls, fresh and populated disposable projects and authenticated Preview. Publish and rollback are regression checks only. HTML Widget Edit is not part of this chat path. Two profiles on one host, not two physical devices. No external deployment, load, crash-atomicity or real integration test. Use one trusted writer. A host interruption between Git and Pi persistence can leave a private reference outside the recorded history. Back up both. Full compositions use the generated section/route vocabulary, not arbitrary code or dependency edits. Sites without the saved composition, and shared trees changed outside this workflow, are not imported. See [operation notes](../../plugins/pi-doable/drafts.md#session-checkpoints).

## Interrupted sharing and Preview recovery

Interrupted-sharing fix: `f1c671aa267e31c202ac044d1fd733eaecf8dfc6`. **The screenshots above are from the original recorded run, not this follow-up.** With the prerequisites above, these are the exact checks for this pass (serial; no image output):

```sh
set -e
unset REDESIGN_EVIDENCE CAPTURE EVIDENCE
export CHROME_BIN='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
home=$(mktemp -d); trap 'rm -rf "$home"' EXIT
(cd plugins/pi-doable && timeout 60 npm run check)
(cd validation && timeout 60 npm run typecheck)
(cd plugins/pi-doable && timeout -k 5 100 env -i PATH="$PATH" HOME="$home" node --import @earendil-works/pi-roam/v1/testing/register --test --test-concurrency=1 test/catalog.test.ts test/drafts.test.ts test/integrations.test.ts test/runners.test.ts test/workspace.test.ts test/worker.test.ts)
GENERATION=operations timeout -k 5 60 sh validation/catalog.sh
GENERATION=bindings timeout -k 10 380 sh validation/catalog.sh
GENERATION=reconnect timeout -k 10 380 sh validation/catalog.sh
GENERATION=iterate timeout -k 10 380 sh validation/catalog.sh
```

In addition to the earlier checks:

- `operations` loses the Git acknowledgement **after** advancing shared HEAD. Neither another chat edit nor restore can replace the unlinked checkpoint. A person retries confirmation without another share commit, the original saved request can refresh the worktree, and editing from the Shared revision still works. A synthetic relay also stays unavailable until replacement on explicit reopen.
- `bindings` uses the phone-size Participant UI immediately after initial sharing, before a new chat checkpoint. Open **Website** → **Edit session draft** → **Preview integrations**. Personal is the default. Switch to Session, remove analytics, then switch back. Both native UI and authenticated operations check that the Personal binding remains.
- `iterate` interrupts worktree refresh on the edit enabling approved Preview controls. Another collaborator shares before replay. **Track visit** is absent in the original authenticated Session tab until a scripted native worker retries with the original arguments and base. It then works without reopening; history is unchanged. A separate interrupted edit on the shared base updates that tab to **Autumn**. The renamed Website remains accessible beside Preview. A Viewer gets the shared label but not draft details from `sessionInfo`. The Editor removes the Session binding through the same selector; the next click in the already-open tab is denied without removing the Personal binding.
- `reconnect` first recovers in the existing tab. Additional controlled exits in the disposable Vite fixture exhaust `on-failure:2`. Docker reports two restarts and an exited renderer. Before idle, **Resume preview** replaces that project. The old grant returns 403 before the new link is redeemed; the fresh authenticated tab shows **River Week** and **Visit**. The replacement still expires on idle.

Node 26.15.1 replay: all four exited 0 (`operations` 9 PASS, `bindings` 2, `iterate` 22, `reconnect` 12). These were run during development: the disposable-index extraction was also exercised by the final `iterate` and `operations` runs; a last defensive check for already-retired entries was covered by typechecks and `operations`, not a further browser replay. Both typechecks passed; focused plugin checks passed 19 with two optional skips. These are local synthetic failure injections, not live-model instruction-following tests. The failed save response is exercised at the worker RPC boundary; the replay uses the native worker tool. The independent stress run on the preceding revision also saw transient script 404/500s and hydration warnings across six route changes. Passing recovery does not imply all hot reload races are resolved.

## Shared design pin regression replay

Run `GENERATION=operations timeout -k 5 60 sh validation/catalog.sh` from the repository root with the prerequisites above. In the disposable project, a person adopts a compatible version after interrupted refresh and initial sharing. The identical worker request must refresh the saved Session worktree without moving the Shared revision; a new request against the unmatched tree must fail. In another Website session, bind Session analytics and Personal CRM before any chat edit, change the shared pin, then verify the selector flag and list/remove analytics without changing CRM. This exercises the public Pi operations, not the browser selector or a live renderer.

## Follow-up verification

`GENERATION=operations` uses real Pi authenticated Catalog operations, a disposable generated project and Git. It substitutes an HTTP fixture for the external Compose relay, not the plugin. It checks missing-starter recovery, failed-input and budget scope across a changed shared HEAD versus another successful Session edit, independent Session and Personal bindings, a new session on shared source, and a restore with intervening Websites and workspace changes. A temporary Git executable fails only worktree refresh. Replay must converge to the saved head without rolling it back when an older receipt is requested. This fast test does **not** establish browser or runtime behavior.

`GENERATION=reconnect` modifies **only a disposable copy** of the trusted Vite config to interrupt the live renderer when Visit appears. It keeps the original tab and grant. The same script checks the native edit, reconnect notice, updated heading, layout, navigation and immediately clicked FAQ after network idle. It checks idle denial with a retained checkpoint and no remaining containers from this disposable Preview project. No fallback manual reload. The regular `iterate` path also tests a saved edit with failed worktree refresh and verifies Session binding revocation after sharing against the open Preview.

**Intermittent refresh investigation.** An independent replay once timed out before the River Week heading appeared. A repeat succeeded. During synthetic repeated removal/addition of Visit, one failure had an unhandled missing `visit.tsx` read in the Vite process. Restarting only that process restored fresh SSR but not the connected tab. Forcing an interruption on addition reproduced the same visible failure. There were no diagnostics on the original timeout, so its precise cause remains unknown. The follow-up does not prove all HMR races resolved. For an additional diagnostic, `GENERATION=stress timeout -k 10 380 sh validation/catalog.sh` alternates six removals/additions. Script requests can briefly return 404 or 502 during graph changes. The conservative recovery cooldown can require manual reload following another crash. Rapidly opening the native FAQ before React hydration can also produce a console hydration warning for the `open` attribute; the test deliberately keeps the immediate click and verifies the answer stays visible after network idle.

Follow-up code and replay `a564a9a10492da22c688e97adfa234a2f4d3de56`, Node 26.15.1: `operations` (7 PASS), `reconnect` (11 PASS) and `iterate` (21 PASS) exited 0. During forced interruption, script requests and two readiness checks returned 502 before recovery. At idle, a readiness check and document request returned 403 as expected. Both browser runs logged the FAQ hydration warning and passed the post-click visibility check. Plugin and validation typechecks and an isolated Vite client typecheck passed. Focused plugin files `catalog`, `drafts`, `integrations`, `runners`, `workspace`, `worker`: 19 passed, 2 skipped. The follow-up did not regenerate screenshots or repeat the entire original suite.

**[Later independent QA](https://github.com/sdrozdkov/pi-doable/pull/25#issuecomment-8149614845).** At `7984b26`, operations had 9 PASS markers, bindings 2, reconnect 12, iterate 22 and stress 15. The shared design pin check at `ae86669` (same tree as `6082d81`) repeated operations (9 PASS) and ran the following focused tests (3 passed), not the browser modes. Use the temporary `$home` from Replay. Neither pass replaced the captures.

```sh
(cd plugins/pi-doable && timeout -k 5 60 env -i PATH="$PATH" HOME="$home" node --import @earendil-works/pi-roam/v1/testing/register --test --test-concurrency=1 --test-name-pattern='maintainers publish|preview bindings persist|interrupted binding' test/design.test.ts test/integrations.test.ts)
```

## Original recorded runs

Tested code and replay: `84517d51115fca2b2c6dce8d054baa7f50e3eacb`, Node 26.15.1, Pi Roam 1.12.0, Docker Compose v2.19.1, local headless Chromium. `GENERATION=iterate` exited 0 with 19 PASS markers and the expected attachment skip. All six PNGs are browser content from that one run; no URLs, Preview grants or real project material. Visually checked the disclosure, chat turns and changed checkpoint labels, the preserved cards and navigation, the open FAQ and the restored split layout. `cmp evidence/17/restored.png evidence/17/after-failure.png` confirmed the two independently captured views are byte-identical here, not a portable pixel assertion. The viewport shows the upper part of the homepage, not full-page screenshots.

One earlier development replay observed the new heading before the stylesheet refreshed. The test now waits separately for Vite’s style, text and navigation changes without refreshing the page. Timing still depends on host capacity. No attachment, live model, remote device or external service was used for the iteration replay.

Serial regressions at that revision all exited 0. `GENERATION=1` had 22 PASS markers, `WEBSITE_SESSIONS=1` had 16, and `DRAFTS=1 INTEGRATIONS=1` passed all three preview integration checks. Both typechecks passed. Plugin suite including Publish/rollback: 62 passed, 4 optional skips. Standalone validation Vitest on Node 22.23.4: 4 passed, 12 optional skips.

## #28 · Observing the interruption during chat

Independent QA at `5b0b08c` saw two distinct outcomes. Once, a **502 document** replaced the original Preview during the interruption. No notice or updated heading was observed through ~33 seconds after Send, although the saved copy and fresh SSR were updated. In a separate run the notice appeared at +4.8 s and the document returned 200 at +6.6 s, **before** chat completed at +8.4 s. Waiting for the notice only after chat failed even though that tab recovered.

From this revision, use the Replay prerequisites above and `GENERATION=reconnect timeout -k 6 360 sh validation/catalog.sh`. On `f958a93` with this validation change (Node 26.15.1), two consecutive runs passed all 12 checks each, including the original tab’s notice and River Week heading, Visit FAQ, phone-size Resume after restart exhaustion, old grant denial and replacement idle cleanup. Transient script/stylesheet and readiness 502s remained visible. The test observes the notice from before Send, checks for failed document responses during recovery and still requires the heading without manual reload. No runtime change. The 502 document did not recur in these runs; its cause and frequency remain unknown. The starter’s bounded disconnect handler cannot guarantee recovery if the browser has already replaced the page. Reopen Preview from Pi if needed.
