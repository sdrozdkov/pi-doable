# Separate Edit from Preview

Inline selection needs access to rendered content, while a running website must remain isolated from Pi and its chat bridge. Use a non-executable representation of website content in a native HTML Widget for Edit **only after** the original privacy and rendering gate passes (superseded below); keep the actual app on the authenticated Preview origin. Screenshots lack semantic context and an embedded browser would add a second runtime surface without solving trust or source mapping.

**Addendum:** [ADR-0003](0003-session-visible-drafts.md) supersedes the up-front gate for session-visible content, not the separation of Edit and Preview.

**Contextual Edit (#30):** The opaque Widget remains the retained, read-only history. To support native in-place controls, the current Edit pane also projects the same bounded, verified inert scene used to serialize the Widget. No Widget HTML or private frame bridge enters the native surface, and the running application still exists only in authenticated Preview. See [the Edit rendering contract](../specs/edit-rendering.md).


**Live preview amendment:** For the current Session draft only, the native Edit pane can switch from the inert projection to a sandboxed cross-origin frame. This supersedes the separate-tab-only restriction, not the ban on site code in Pi or in retained Widgets. The authenticated Preview host remains the only application runtime. Its picker returns untrusted hit hints; the native shell resolves them against the existing scene and owns the controls. There is no privileged frame command channel. Personal drafts, shared sites and historical Widgets do not participate.
