# Websites in Pi Roam

**Target experience, not a description of shipped features.** [Product requirements](../../SPEC.md) · [Audit](../research/current-ui-audit.md) · [Onlook sources](../research/onlook-ui-ux.md) · [Rollout](../roadmap.md)

A marketer types “Make a registration website for our September workshop”, sees the page beside the conversation, picks its headline and asks for a shorter version. They open Preview to try the registration form. Nobody has to name a repository, complete a brief form, or deploy to see the result.

## Revised project navigation

This flow replaces the sidebar layout, discovery entry points and creation labels in the earlier illustration and scenarios below. Keep their search, list, thumbnail, archive, recovery and accessibility requirements.

```text
Project sidebar                     Main area · Websites
Sessions                            Websites                          New
▾ Websites                          Search …                   Grid | List
  ▾ Workshop                        [Workshop] [Summer] [Launch]
      Website                       [Careers]  [Press]  [About]
      Sessions
        First version
        Try new copy
        New session
  ▸ Summer
  ▸ Launch
  ▸ Careers
  ▸ Press
  Show more
Design System
```

- **Sessions** keeps ordinary Pi conversations available. **Websites** toggles a project-scoped list, not the Catalog page. Filter to valid, authorized, non-archived Websites with a Shared revision **before** taking five. Order by last shared change for that Website, newest first, unknown times last, ties by stable Website ID ascending. Opening, drafting, session activity and deploying an unchanged revision do not promote an item. Refresh on expansion and shared or visibility changes. Browsing requires no Preview grant.
- Expanding a row reveals **Website** (open shared detail by ID) and **Sessions** (resume a visible associated Website session, most recently active first). Include **New session** for that Website only where allowed. Join by project and explicit Website association, never title. Omit absent, archived or inaccessible conversations without leaking their names or counts. Expansion starts nothing. Keep native session actions and recheck scope on open.
- **Show more** always comes last, even with zero to five results. Open the **Websites** Catalog tab in the main area, showing the full searchable grid by default. Explicit navigation wins over prior selection, filters, pending briefs and remembered detail, even when already mounted. A card opens that Website's shared detail and session choices, not a conversation. Preserve work and respect leave guards.
- **+** beside Websites and **New** on the grid, list and empty state open the same [temporary composer](ai-website-generation.md#session-only-creation) where authorized. Show generated Session drafts separately from recent shared Websites only to authorized session members. **Open website** combines editing with a **Run live** action for the isolated app. Every creation shortcut must have the same result. Show pending and recoverable failure states. No intermediate picker, naming dialog or brief form.
- **Design System** opens the project's [version library and upload review](ai-website-generation.md#design-selection-and-upload), not a Website creation screen. Keep Website-specific version information and authorized adoption contextual.

### Pi Roam host constraints

The requested sidebar labels and main-area tab describe destinations. Coding currently nests sessions in native Places and can also show pinned sessions. Extend that navigation with project-scoped shortcuts, including **Sessions** for a literal labeled group; do not replace the rail, rename native controls or relocate sessions. Scope contributions to the current project with an authorized Catalog. The project Catalog opens in Coding's main view; native session tabs belong to a session, not a persistent project tab strip. Use a main view with in-view tabs if needed, never a fabricated conversation. Report any remaining host differences in acceptance evidence.

Verify 0, 1, 5 and 6+ eligible Websites, tied and unknown dates, filtered newer entries, shared changes, duplicate names, revocation and return from detail. Exercise **Show more**, **New**, existing Website sessions and **Design System** by keyboard and in the phone drawer, including read-only access.

## Where work happens

```text
Pi navigation          Native session                 Edit · current Session draft
Websites      +        September workshop            Home ▾   Fit 768 390  History
 ▾ Workshop            You: Make registration…        ─────────────────────────────────
   + New session       Pi: First draft ready.         [Rendered navigation            ]
   First version       [Open Edit]                    [Heading · click to edit        ]
   Try new copy                                       [Card · click to ask Pi  ↑      ]
   Draft · Preview     [Native composer         ]      [Registration form · inert     ]
```

The diagram shows placement, not a new shell. Use Pi's sidebar, session transcript, composer, attachments, side pane and resizing. Only native Edit controls can request privileged actions; the real Widget in History and standalone snapshots is read-only for Website operations. Preview and explicit sharing are independent authenticated sidebar actions. No separate browser extension, second chat, standalone builder or persistent inspector.

### Discovery

- **Websites** in the project menu opens the searchable catalog. Use a supported rail contribution for expandable website rows. Expand to see accessible associated sessions, most recent first, and **New session** where authorized. Reuse native rename/archive behavior for sessions. Do not move unrelated sessions or expose private session names to other members.
- First use: “Create your first website” and **New website** if allowed. Show a distinct read-only empty state, loading, no results with **Clear search**, and a retryable load error. No automatic agent execution.
- Grid: responsive columns of shared-revision screenshots. List: compact rows with favicons. Both show name, last shared change, relevant release status and an accessible overflow menu. Search by name, brand or ID. Use a neutral fallback for missing images. Generate thumbnails from the authorized **shared** revision in isolation, key by project, website, revision and route; serve with access checks, invalidate on change, and never use any draft or expose preview tickets. A failed capture must not block discovery. Screenshots are for discovery only.
- Selecting a website collapses the catalog, exposes its sessions and shared actions; do not silently create a draft or open someone else's session. Choosing a session resumes that conversation. A compact switcher lists recent websites, search, **New website** and **All websites**. Preserve current work when navigating away. Put design system, integrations, comments, version history and settings under contextual actions, not inside every row.
- **Rename** changes display name, not identity, links or target. Confirm **Archive website** explicitly and explain that releases stay live. Hide from default search and navigation, retain authorized archived lookup, sessions, checkpoints, history and recovery controls. No implicit unpublish, delete or archive of Pi sessions.

### Start and return

| Action | Observable result |
|---|---|
| New website | Start a native unbound creation session with a short prompt hint, [session visibility notice](ai-website-generation.md#session-disclosure) and optional references. No empty shared website. Bind once on successful creation; retry in the same session on failure. |
| New session under a website | Bind to exactly that website; start from the latest shared revision, not any draft or a deployed release. |
| Resume | Restore conversation and the session-visible draft (label any separate Personal draft explicitly), route and viewport. Resume an idle runtime on demand. Never replace an older draft with newer shared work. |
| Open by name | Resolve only authorized matches; disambiguate duplicates. Offer the associated session rather than silently rebinding an already bound session. |
| Viewer | Browse shared work, open authorized Preview and comment on a specific revision; no added agent-send, personal editing or deployment privileges. Native session access can include seeing drafts and Widget history. |

A website can have many sessions. Each established website session references exactly one website by stable project-local identity. People in one session can see the same Session draft. Never surface a Personal draft through chat or Edit, even in a session with only one current reader. Existing general sessions remain unbound. Do not infer associations from titles.

### Edit and Preview

[Generation](ai-website-generation.md) updates the source. [Edit rendering](edit-rendering.md) shows the result. Explain that Widget versions may remain accessible under native grants even after membership changes. Open Edit beside chat after the first successful generation or explicit open. Update the same authorized surface; if closed, offer Pi's native reference without forcing it back. No screenshots, forms, preview credentials or custom agent controls in the transcript. Preserve ordinary conversation. Show only real progress and avoid duplicate messages.

**Preview ↗** launches the running draft or explicitly selected shared revision on its authenticated origin. Name the source before launch. Resume automatically after idle; honor the separate user gesture to redeem a short-lived link when required. On expiry prepare a new grant. Never substitute staging, another draft or a public URL. Real navigation, scripts and approved test integrations work here; avoid production effects. Retain hot reload and route/scroll where practical. Separate application failures (**Retry**, **Ask Pi to fix** for authorized editors) from infrastructure failures (**Retry**, diagnostics). Preserve edits and do not send diagnostics automatically.

### Shared work and recovery

In a later milestone, **Apply changes** explicitly confirms an exact draft-to-shared candidate without deploying. Show the base, newer shared work and a readable change summary. Reconcile compatible edits in a candidate, never in place. Explain overlapping edits by page/section and request resolution. Recheck the shared head atomically; a changed candidate needs fresh confirmation. **Publish** from a draft remains possible without a prior Apply. Keep revision-pinned review and existing release controls available during rollout. Distinguish **Session changes**, **Website versions** and **Releases** in History. Restoring one must not silently restore another.

### Appearance and acceptance

Use Pi's current Elanor semantic tokens and native components, including user theme customizations. No plugin accent, hardcoded theme, decorative panel stack, custom notifications or brand leakage into Pi. Website content retains its own design. Use Pi menus, pending states and `ErrorLine`; announce local success inline only when the change is not obvious. Preserve keyboard focus, meaningful accessible names, Escape dismissal and reduced motion.

Test real Pi at desktop and 375 CSS px plus a narrow split pane. Native pane switching replaces a compressed three-column layout. No clipped primary actions, hover-only menus or horizontal shell scrolling. Verify grid/list, missing thumbnails, two similar names, two people in one session, two parallel sessions, archive with a live release, closing Edit during generation, stale review, Preview expiry and revocation. Verify a customized Pi theme without changing website CSS.
