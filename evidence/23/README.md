# [#23](https://github.com/sdrozdkov/pi-doable/issues/23) · Apply changes without deploying

Original review follow-up to `76798a5` on Pi Roam 1.12.0, Node 26.15.1, Git 2.50.1, local Docker Compose v2.19.1 and headless Chromium 159. The three PNGs below replaced the originals from `791fe41` in `a211616` (first review follow-up). That identifies the capture commit, not the exact tested SHA. All screenshots are from one disposable `DRAFTS=apply` run, using only synthetic content. Visually checked these browser viewports:

| Action | What to look for |
| --- | --- |
| [Editor · 1280px](session.png) | Session changes and checkpoint history, newer Personal brand and audience changes, the exact proposed headline and candidate, and the separate Personal editor. |
| [Participant · 375px](candidate.png) | Saved Personal copy, wrapped revision and both confirmation actions above the independent Publish controls. |
| [Editor · 1280px](conflict.png) | After the Participant wins: new shared work, rejected competing headline, named hero field, no confirmation. |

Expand **Base · Shared** for the complete draft, base and head IDs. [Workflow and storage notes](../../plugins/pi-doable/drafts.md#apply-changes-without-publishing).

## Replay

Use `ed8794b` with a disposable HOME. Prepare a dedicated checkout with plugin and validation dependencies installed as in [#17](../17/README.md), OpenSSL, Git, local Compose v2, the trusted starter and Chromium. No existing Pi, credentials, remote model, public address or deployment required. Run serially from the repository root. The live script creates a temporary HOME, test server, project and Git repository. Only `REDESIGN_EVIDENCE=23` writes these screenshots; omit it to check without overwriting.

```sh
set -e
unset CAPTURE EVIDENCE REDESIGN_EVIDENCE GENERATION APPLY_ORDER_MATRIX DRAFTS REVIEW_FLOW
export CHROME_BIN='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
GENERATION=operations timeout -k 10 420 sh validation/catalog.sh
APPLY_ORDER_MATRIX=1 GENERATION=operations timeout -k 10 900 sh validation/catalog.sh
DRAFTS=apply timeout -k 8 260 sh validation/catalog.sh
timeout 60 npm --prefix plugins/pi-doable run check
timeout 60 npm --prefix validation run typecheck
(cd plugins/pi-doable && timeout -k 5 180 env -i PATH="$PATH" HOME="$HOME" node --import @earendil-works/pi-roam/v1/testing/register --test --test-concurrency=1 test/confirmations.test.ts test/drafts.test.ts test/review.test.ts test/worker.test.ts test/publish.test.ts test/rollback.test.ts)
```

[Final independent QA](https://github.com/sdrozdkov/pi-doable/pull/25#issuecomment-8152485647) used a disposable HOME and available Preview slots. Default and matrix operations each produced 21 PASS markers; the matrix covered 14 combinations. Another 12 checks used a separate disposable fixture, not the matrix command. Browser: 4 PASS. Both typechecks passed; focused tests: 27 passed, 2 skipped. No new screenshots, full suite or standalone Review browser run at this revision.

## Assertions and limits

The results below describe earlier passes, not the final independent run.

- **Public Catalog operations** (`operations`, 20 PASS markers including existing checkpoint regressions): real Pi principals and Git, external Compose/relay substituted. Apply reconciles independent edits within a section, names an overlapping field, rejects approval of a superseded checkpoint and refuses a worker. Two simultaneous confirmations have one winner. Replanning keeps both new pages. Combining deletions cannot remove the final page. Two Personal drafts keep different saved copy; their compatible changes survive in shared. Comments stay on their reviewed revision, staging history stays empty, and new sessions resume from applied source with no inherited checkpoints.
- **Review regressions** (`operations`): identical pages added at opposite ends with an unrelated headline edit produce a named order conflict and no candidate; a new Session still sees the winning first page (Home CTA destination). Co-added sections and items also conflict by name. Conversely, prepending the same page while only Shared reorders existing pages and only the Session changes the headline now confirms cleanly: a fresh Session sees the Shared order and new headline. An unrelated item edit retains a 90-character headline, 500-character description, brand and audience. Resuming and revising that composition works. A **synthetic two-parent Git fixture** represents the source result of direct Personal Publish, not a release. Hero-only changes survive Session Apply and fresh resume. The applied and recovered models keep the composition brand separate from hero copy. A stylesheet change followed by another hero update still blocks both.
- **Native browser UI** (`apply`, 4 PASS): three authenticated profiles and local Compose. Worker RPCs seed a checked Session draft; a person explicitly shares the first version and later confirms Apply after reviewing an intervening Personal brand and audience change. A Viewer has no Apply button and cannot prepare or confirm. Two different people review competing Personal drafts before either is applied. The first confirmation advances shared to exactly the displayed candidate. The second is rejected and a fresh review shows the conflict. The head remains the winner, staging has no releases and no shell overflow is observed at capture.
- **Second review, #23 × Edit** (on the `e360a9a` base before merging `cd2fb5e`): the above 20 operations markers and four browser markers were checked separately; screenshots were not replaced. In `DRAFTS=apply`, initial generation rejects 81-character headings and 321-character descriptions. After a Personal Apply of 120/500 copy a fresh Session resumes and revises a page. Explicit Edit shows the entire heading and description in a real Widget. A second revision updates the navigation text there, and another Edit request returns the same Widget. This checks the Catalog worker operations and browser frame, not model behavior or automatic opening.
- **Capacity caveat:** appending the Widget sequence *after* opening both Personal editors originally failed with the 80-character gateway error. With the schema fixed, that order failed twice with “Preview is at capacity. Try again later without changing the website.” The harness allows two active draft previews. The replay now runs the Widget sequence before occupying those slots. This does not increase capacity, fix a saturated renderer pool or prove retry after eviction.
- **Regressions**: follow-up ran both typechecks and the serial `test/drafts.test.ts test/publish.test.ts test/rollback.test.ts test/worker.test.ts` subset (25 passed, 2 opt-in skips). Original `eac8fd3` verification: `REVIEW_FLOW=1` passed shared Preview, Viewer comments, reload and resolution. Both typechecks passed. Plugin tests including Publish and rollback: 62 passed, 4 optional skips. No release was requested by the Apply scenarios. No external provider, real model, real data or production rollout tested.
- One trusted writer, not a multiprocess or interruption test. The confirmation race exercises the public operations, not an injected failure inside Git. This is structured reconciliation of supported compositions and saved copy, not arbitrary source import or a visual conflict editor. Apply does not rerun Publish checks. Screenshots show viewport content, not whole pages or a physical phone.

### Third review: sibling order (`e30d04a`, based on `06a201e`)

From the repository root with the Replay prerequisites, the default operations command now includes matching prepends with independent swaps (`abcd` → `xbadc`) and a three-way cycle (no candidate). Both exercise pages and nested items. To run the complete matrix instead:

```sh
unset CAPTURE EVIDENCE REDESIGN_EVIDENCE
APPLY_ORDER_MATRIX=1 GENERATION=operations timeout -k 10 900 sh validation/catalog.sh
```

Each case runs with both assignments of Session and Shared edits. Also covers disjoint swaps without prepending, one-sided insertion outside or across a reversed pair, independent insertions in one gap and deletion outside a swap. A fresh Session checks the confirmed result or unchanged winning order on conflict. Node 26.15.0: 21 PASS markers in each run; ~315s for all 14 combinations before making the extended cases opt-in, ~80s for the final default. Both typechecks and the serial `test/drafts.test.ts test/worker.test.ts` subset passed. No browser, renderer, Publish or rollback replay in this follow-up.
