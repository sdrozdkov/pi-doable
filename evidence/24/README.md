# [#24](https://github.com/sdrozdkov/pi-doable/issues/24) · Internal deployment providers

[Operator notes and contract](../../plugins/pi-doable/publishing.md). Disposable synthetic websites only. Tested plugin `99fb77a` (unchanged through `75249d5`; final rollback replay and cold-restore capture code `75249d5`) on Pi Roam 1.12.0, Node 26.15.1, Git, local Docker Compose and headless Chromium. No deployed plugin changes on a real Pi. “Production” below is a private local simulation.

## Visually checked browser evidence

| Run | What to look for |
| --- | --- |
| Deployment disabled | [Native Edit](edit.png) shows River Week after the second scripted chat turn. The later branded signup fixture overwrites [authenticated Preview](preview.png) with River Assembly at 390px. |
| Editor | [Newer release](before.png), [older Pi journal vs observed revision](skew.png), [failed rollback](failed.png), [confirmation](confirmation.png). |
| Viewer after staging disabled | [Read-only staging history](disabled-history.png) shows observed identity, health and original receipt, without launch or mutation controls. |
| Viewer after restart | [Restored website](restored.png) and [release history](history.png). |

## Replay

Use a dedicated disposable checkout and local Docker daemon. Install plugin and validation dependencies as in [#17](../17/README.md); use Git with `merge-tree --write-tree`, OpenSSL, Chromium, Docker Compose v2 and Node ≥26.15.1. Run from the repository root with Bash. Use an isolated HOME and only local Docker CLI plugins. Each browser run creates its own temporary HOME, Pi server, project and Git repository. No account, model service or public URL. Only the `REDESIGN_EVIDENCE=24` runs below write these PNGs; omit that variable to avoid overwriting. Do not enable legacy `EVIDENCE`.

```bash
set -e
unset REDESIGN_EVIDENCE EVIDENCE CAPTURE RESTORE_SMOKE
export CHROME_BIN='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
home=$(mktemp -d); trap 'rm -rf "$home"' EXIT
mkdir "$home/.docker"
if test -d "$HOME/.docker/cli-plugins"; then
  ln -s "$HOME/.docker/cli-plugins" "$home/.docker/cli-plugins"
fi
timeout 60 npm --prefix plugins/pi-doable run check
timeout 60 npm --prefix validation run typecheck
ops() {
  (cd plugins/pi-doable && timeout -k 10 360 env -i PATH="$PATH" HOME="$home" \
    PUBLISH_SMOKE="${PUBLISH_SMOKE:-0}" node --import @earendil-works/pi-roam/v1/testing/register \
    --test --test-concurrency=1 "$@")
}
ops test/{provider,publish,production,rollback,release-bindings}.test.ts
PUBLISH_SMOKE=1 ops --test-name-pattern='check and publish exactly|broken builds' test/publish.test.ts
for flow in 1 production bindings; do
  DRAFTS=1 PUBLISH_FLOW=$flow timeout -k 10 390 sh validation/catalog.sh
done
DRAFTS=1 PUBLISH_FLOW=identity REDESIGN_EVIDENCE=24 timeout -k 10 390 sh validation/catalog.sh
DRAFTS=1 PUBLISH_FLOW=rollback timeout -k 10 390 sh validation/catalog.sh
DRAFTS=1 PUBLISH_FLOW=rollback RESTORE_SMOKE=1 REDESIGN_EVIDENCE=24 timeout -k 10 390 sh validation/catalog.sh
GENERATION=edit PUBLISH_FLOW=disabled REDESIGN_EVIDENCE=24 timeout -k 10 390 sh validation/catalog.sh
```

**Replay update (#21 / #24):** The current `PUBLISH_FLOW=identity` replay additionally checks the archived Viewer’s Grid and List before opening disabled staging history. Staging must still report the observed route, independently of deployment settings. The linked historical captures predate these assertions. See [discovery](../21/README.md) for failed observations and confirmed absence.

## Retrospective baseline and review checks

The original pre-change operation run skipped both opt-in Compose tests. For the missing comparison, `git worktree add --detach <temporary-directory> 5680f2cd98395f83f9133874e7a2e99e099bc4f7` and install the same dependencies there. From that clean worktree, use the isolated HOME and `ops` definition above and run the exact `PUBLISH_SMOKE=1 ops …` command. For the 35-test operation comparison (two opt-in skips), run `ops test/{publish,production,rollback,release-bindings}.test.ts` instead of the five-file command: `5680f2c` has no `provider.test.ts`. Both original Compose tests passed in 48.394 s total: exact confirmed commit and image (33.648 s), and broken build/types/links never advancing shared (13.962 s). This is a later run on unchanged code, not a claim the original implementation process ran them first.

Review fix `932e571` passed both typechecks and 48 authenticated operation tests (two opt-in skips). The same two Compose opt-ins passed separately on this fix in 46.610 s. The four additional provider cases cover an unsupported reconciliation downgrade after lost acknowledgement, replay of terminal receipts despite downgrade, digest-only skew, and target observation without receipts including absent, unknown and malformed observations. The new `releaseHistory` operation returns the route and health separately from durable records. `releases` remains available to existing clients.

**Fresh browser evidence on the review fix.** The identity replay (37 s) confirmed the archived website’s staging history remained visible to a Viewer after disabling staging, without launch or rollback controls. The cold restore replay (144 s) compared the running digest against the observed image shown in Websites during journal skew. The old receipt `dfd6f8ba51…` / `sha256:b8d721a5…` remained separate from observed `9ba95166eb…` / `sha256:f4720d0a…`. After realignment, failed replacement preserved Sunday clay club; confirmed rollback restored Saturday print club’s image and survived restart and replay. The original evidence was committed at `9b5258e`. After `932e571`, `7549b9a` added `disabled-history.png` and replaced `confirmation.png`, `failed.png`, `history.png` and `skew.png`. The bytes of `before.png`, `restored.png`, `edit.png` and `preview.png` did not change; that alone does not establish which views were recaptured.

**Pre-existing network limit (independent QA, no-wait comparison).** With the earlier `5680f2c:validation/rollback.mjs` sequence (third Check immediately after Save), disposable diagnostic copies of both `5680f2c` and provider build `9b5258e` published the first two releases and blocked the third during link-check launch. Both showed “Check internal links, SSR and Docker. A page did not load.” A repeat with a filtered diagnostic on the failed Compose launch showed `could not find available non-overlapping address pool` on **both** versions (187 ms and 152 ms after starting Compose respectively). The UI does not distinguish this from a broken page. That identifies the immediate network allocation failure in those runs, not its underlying cause or the cause of all earlier timeouts. No daemon settings were changed and no global cleanup was performed. The regular fixture waits at most 60 seconds for Preview link expiry before that check; this is a staggered rollout, not verification of runner retirement or simultaneous capacity. See [operator guidance](../../plugins/pi-doable/publishing.md#target-configuration).

**Receipt replay follow-up.** `ac81b78` and integration at `4d0549b` have identical trees. To repeat the focused fake-provider check at `4d0549b`, use the Bash helper above:

```bash
ops --test-name-pattern='uncertain|terminal' test/provider.test.ts
```

All three cases passed: uncertain switch, terminal Publish and Rollback receipts, and uncertain Rollback. Removing the Rollback blocker to demonstrate a failure was a separate mutation experiment, not part of this command. No new browser or Compose run for this follow-up.

## Original results

- Both typechecks passed. Before implementation, the four existing operation files passed 35 tests with two Compose-only skips. After the change, 44 passed including nine new provider scenarios. The two skipped cases passed separately with real local Compose. All seven live commands above passed; these invoke the browser harness directly, not through Vitest. After merging latest integration (already up to date), both typechecks, nine provider tests and restart-only rollback passed again.
- The cold restore run also performed the [#10 drill](../10/README.md#cold-restore-drill) with only its own temporary state, runners and images. The older journal contained only `65ad5f7bdf…` while the observed route was `8690d3b548…`; the UI warned instead of inventing a second receipt. After aligning the snapshot, the failed rollback kept Sunday clay club. A new confirmation restored Saturday print club (`sha256:03aa240f…`) without advancing source.
- **Timing limitation:** two initial restart-only runs timed out waiting for the third Publish confirmation. Two diagnostic cold runs then blocked in preflight; one identified the internal page-load check. With two releases already running, the replay now waits for the third draft’s Preview link to expire (past the fixture’s 16-second runner idle setting) before checking. Cold and restart-only runs then passed. This changes test scheduling only. It does not establish the underlying resource cause or prove capacity for all runners at once.

## Assertions and limits

- **Authenticated operations.** The Pi testing host, Git and receipt journal are real. The default suite substitutes Docker CLI and the relay. `provider.test.ts` also injects an in-memory destination through server composition, not a client option. V9 and V12 are synthetic draft labels with different Git revisions, not a count of twelve publishes. Staging restores its own earlier revision without changing production or saved copy. The fake build uses a constant image digest; real digest isolation is checked in the browser rollback run.
- **Failure boundaries.** Missing configuration denies publishing. Unsupported restore, recovery, pinning or atomic health blocks readiness. Missing images prevent merge or restore. An unhealthy replacement keeps the earlier route, while a later health change does not alter a successful receipt. Lost acknowledgements after promotion and restore reconcile by exact request/revision/digest. Unknown observation keeps an intent pending and blocks another switch. A definitive non-switch allows confirmed retry of the merged artifact. This simulates an interruption, not a process kill or a provider with eventual consistency.
- **Local regression scope.** Existing tests cover changed candidates, concurrent confirmations, duplicate requests, project and target roles, bindings, expiry, fallback and mismatched history. Opt-in Compose tests exercise actual builds, types, links and image identity. Browser flows exercise direct staging and production Publish, independent websites, Viewer launch, denied worker operations, binding policy and archive. Rollback removes build inputs, forces a startup failure and restores an earlier digest with only the runner template and relay available. It checks unchanged shared HEAD and another website's running container, then verifies the receipt, actor, exact image and replay after restart.
- **Disabled deployment.** The live fixture turns staging off and leaves production unconfigured. Both person-facing capability queries must return false. Scripted Faux turns use native tools; Edit and Preview geometry are compared on two routes at Fit, 390 and 768 widths. This tests real rendering, not model planning or physical devices. Preview still needs Docker.
- One trusted writer, local image retention, no external hosting, migration, customer credentials, infrastructure changes, multiprocess guarantees or automatic repair. Health is sampled, not continuous. Screenshots are browser content, not grant URLs or provider logs.
