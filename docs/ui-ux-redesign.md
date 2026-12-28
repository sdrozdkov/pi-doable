# Websites: a focused workspace for one website

**Status:** Proposal with a first catalog implementation. [Product requirements](../SPEC.md) govern permissions, preview isolation and releases. No new role, deployment target or preview transport is proposed.

## What changes and why

The old catalog repeated a vertical sequence for every website: design version, preview, deployment targets, comments, then draft. Opening release history pushed the editor farther away from the preview. Filtering a website out unmounted its editor, discarding unsaved input. These are observations from the component structure, not results from user testing.

[Onlook research](research/onlook-ui-ux.md) and its [documented workflow](https://github.com/onlook-dev/onlook/blob/82402817babd73d42ae4ad4e7f1184424c708bb6/README.md#L80-L99) suggest three useful patterns:

| Onlook pattern | Websites decision | Boundary |
| --- | --- | --- |
| Frames put the work in view side by side | Put the shared revision and Personal draft next to each other with independent preview actions. | These are controls, not screenshots. The running website opens on its authenticated origin, never embedded. |
| Selected frame or element gives chat its subject | Focus a website by stable ID. Show which revision a comment targets and which base a draft uses. | No DOM inspection, element annotations or additional Viewer agent permissions. |
| Panels preserve the work beneath them | Retain draft fields during search; keep release history below the working area. | A share link or agent message is not authorization to publish. |

## First increment: catalog and focus

```text
Websites                                             New website
Design systems ▸
[ Search websites                                  ]          Refresh
1 of 12 websites                                             All websites
┌─────────────────────────────────────────────────────────────────┐
│ Field Notes                                                     │
│ Brand · field-notes · starter@1.0.0                             │
├───────────────────────────────┬─────────────────────────────────┤
│ Shared revision               │ Personal draft · based on …    │
│ Change version ▸              │ Open personal draft in new tab  │
│ Prepare preview               │ Headline / Introduction         │
│ Review comments · revision    │ Save draft · Unsaved changes    │
│                               │ Integrations / Publish          │
├───────────────────────────────┴─────────────────────────────────┤
│ Deployment targets                                              │
│ Staging: prepare / releases    Production: prepare / releases    │
└─────────────────────────────────────────────────────────────────┘
```

- **Find.** Search name, brand or ID, display the result count, and offer **All websites** to clear the filter. **Focus website** selects an exact ID, even when other names overlap. It neither starts a server nor creates a draft. A named request uses the same scope. Keep the existing brief, optional customization and explicit create action.
- **Review.** Shared preview and comments stay together. Prepare issues a temporary link; a second, explicit click opens a new tab. Expiry returns to Prepare. Retain the reviewed revision after link use. On re-entry, load fresh review data; if the pinned revision is stale, block posting until the reviewer deliberately changes context.
- **Edit.** Show the draft area only with edit capability. Show the base and any newer shared revision. Keep local draft fields and dirty state when filtering and restoring a website in the same mounted catalog. This is not autosave. Suggestions remain unsaved until Save draft. Saving must not update shared or deployed code.
- **Release.** Keep candidate checks and confirmation with the saved draft; put deployed target access and history below both columns. Never infer that the shared revision is live. Omit unavailable capabilities; show production only when enabled. Keep server authorization on every action.
- **Layout.** Use the available Pi pane width, not device type. Cap content at 1120 CSS px. Two columns need 340 px each; stack shared, draft, targets in that order below 682 px including card borders. A Viewer without draft access gets full width. Use Pi text colors, neutral surfaces, thin separators, visible keyboard focus and wrapping controls. Do not apply the website's brand to Pi controls.

## Next increment: protect unfinished work

1. **Navigation.** Opening New website or closing an editor can still discard unsaved input. Keep the catalog mounted during creation or ask before leaving a dirty editor. Preserve unsent comments by website and revision; never transfer text to a newer revision automatically. Return keyboard focus to the initiating control when closing a panel.
2. **Preview feedback.** Identify the preparing website and scope instead of showing a global busy label. Report unavailable, expired and denied states beside the initiating action. Offer a fresh link only if authorized. On a phone, keep a short website and revision summary visible when returning from the preview tab.
3. **Release feedback.** Present target, exact candidate, checks and confirmation together. A changed candidate invalidates confirmation. For a post-merge deployment failure, distinguish the merged revision from the last healthy artifact. Offer authorized artifact retry or confirmed same-target rollback only where supported. Do not imply that rollback reverts source.

## Acceptance checks

| Scenario | Observable outcome |
| --- | --- |
| Two similarly named websites | Focus shows only the chosen ID; All websites restores both. No draft or launch is created by focusing. |
| Editor types, focuses, filters to zero, clears | The original text and dirty state return; Check release remains unavailable until save. |
| Viewer prepares A, another member advances shared to B | The comment still refers to A. No silent post to B, draft controls or publish authority. |
| 375, 768 and 1200 px panes, keyboard and 200% zoom | No horizontal catalog scroll or clipped controls. Tab follows visual order. Review and release history remain usable when expanded. |
| Failed checks, stale confirmation, failed deployment | No unconfirmed candidate goes live. The recorded live artifact remains distinguishable from source history. |

Run the real Pi browser flows in `validation/catalog.mjs`, `validation/drafts.mjs`, `validation/review.mjs` and the release flows on a disposable host before rollout. The diagram and layout smoke checks are not end-to-end evidence.
