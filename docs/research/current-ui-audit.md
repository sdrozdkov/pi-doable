# Websites UI audit

Static inspection of [0f1fe3f](https://github.com/sdrozdkov/pi-doable/tree/0f1fe3f), repository browser evidence and the [intermediate catalog proposal](../ui-ux-redesign.md). These are workflow observations, not usability-test results. [Onlook research](onlook-ui-ux.md) informed the [new design](../specs/websites-ux.md).

| Task | Evidence and friction | Redesign decision |
|---|---|---|
| Find work | [Catalog on phone](../../evidence/2/catalog-375.png) and [baseline view](https://github.com/sdrozdkov/pi-doable/blob/0f1fe3f/plugins/pi-doable/web.tsx#L220-L290): each result is also an operational panel. | Grid screenshots or favicon rows, then expand accessible sessions. |
| Create | [Brief](../../evidence/2/brief-375.png) and [catalog flow](../../plugins/pi-doable/catalog.md): chat proposes structured data; a person still completes creation in the catalog. | Native session first, private generation before sharing. |
| Iterate | [Editor](../../evidence/3/saved-1280.png) and [draft contract](../../plugins/pi-doable/drafts.md): five English fields, explicit save, separate preview. Filtering could unmount unsaved work at baseline. The intermediate focus layout retains fields during filtering, but is not autosave. | Source-backed Edit beside chat; keep separate Preview for real behavior. |
| Review | [Review](../../evidence/4/viewer-reloaded.png): feedback has a revision, unlike free-form chat. | Keep pinned comments independent of agent send. |
| Release | [Confirmation](../../evidence/10/confirmation.png): artifact identity and recovery occupy significant space in the discovery flow. | Keep existing controls available; defer provider refactoring. Never collapse distinct versions into one status. |

Borrow Onlook's visible subject and contextual instruction, not its standalone application, canvas or public sharing assumptions. The native Pi layout and the separation of private work, shared source and deployed releases determine which patterns fit.
