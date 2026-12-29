# Websites redesign roadmap

[Product spec](../SPEC.md) · [Interaction design](specs/websites-ux.md) · [Open issues](https://github.com/sdrozdkov/pi-doable/issues)

**#14 is a completed investigation, not a passing gate.** [ADR-0003](adr/0003-session-visible-drafts.md) permits session-visible Edit after #17. Keep personal drafts out of Widgets. Verify rendering and lifecycle in #18 and selection and mapped writes in #19; unsupported behaviors stay unavailable. No screenshot, second browser plugin or public preview substitute.

| Milestone | Deliverable | GitHub dependencies at planning time |
|---|---|---|
| 1 · Foundation | [#13 Websites rename](https://github.com/sdrozdkov/pi-doable/issues/13) | None |
| 1 · Foundation | [#15 Native website sessions](https://github.com/sdrozdkov/pi-doable/issues/15) | #13 |
| 2 · Edit validation | [#14 Widget investigation (complete)](https://github.com/sdrozdkov/pi-doable/issues/14) | None |
| 2 · Preview | [#20 Resume the real application](https://github.com/sdrozdkov/pi-doable/issues/20) | #15 |
| 3 · Generation | [#16 Prompt to session draft](https://github.com/sdrozdkov/pi-doable/issues/16) | #15 |
| 4 · Iteration | [#17 Autosave and checkpoints](https://github.com/sdrozdkov/pi-doable/issues/17) | #16 |
| 4 · Iteration | [#18 Native Edit beside chat](https://github.com/sdrozdkov/pi-doable/issues/18) | #17 |
| 4 · Iteration | [#19 Selection and inline copy](https://github.com/sdrozdkov/pi-doable/issues/19) | #18 |
| 5 · Discovery | [#21 Grid and list](https://github.com/sdrozdkov/pi-doable/issues/21) | #15 |
| 5 · Lifecycle | [#22 Rename and archive](https://github.com/sdrozdkov/pi-doable/issues/22) | #21 |
| 6 · Collaboration | [#23 Apply changes without deploying](https://github.com/sdrozdkov/pi-doable/issues/23) | #17 |
| 7 · Deferred deployment | [#24 Internal provider contract](https://github.com/sdrozdkov/pi-doable/issues/24) | #19, #20, #22, #23 |

Milestones 1–5 are the core redesign. GitHub's native blockers govern startability, not milestone numbering. Native chat generation uses the session worker, not a personal permission check. Preserve personal worktrees, protected action checks, shared review and release operations. Existing [#5](https://github.com/sdrozdkov/pi-doable/issues/5) tracks validation with a real design-system export, not a prerequisite for independent website designs.

## Release evidence

- Run the [UX scenarios](specs/websites-ux.md) in real Pi on desktop and phone-size views with native themes, Owner/Admin, Editor, Participant and Viewer coverage. Include continuity across idle restart, concurrent sessions and changed permissions.
- Record the [Widget behavior checks](specs/edit-rendering.md) separately from the [generation checks](specs/ai-website-generation.md). Preview must remain available without Edit. Do not mark unsupported flows as passed.
- Re-run existing operation, Compose and release checks before replacing an existing path. Later evaluate [deployment providers](specs/deployment.md) individually. No provider rollout, custom canvas, visual CSS tooling, website import or duplication in the core redesign.
