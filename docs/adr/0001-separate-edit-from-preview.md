# Separate Edit from Preview

Inline selection needs access to rendered content, while a running website must remain isolated from Pi and its chat bridge. Use a non-executable representation of website content in a native HTML Widget for Edit **only after** the [privacy and rendering gate](../specs/edit-rendering.md) passes; keep the actual app on the authenticated Preview origin. Screenshots lack semantic context and an embedded browser would add a second runtime surface without solving trust or source mapping.
