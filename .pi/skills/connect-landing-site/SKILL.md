---
name: connect-landing-site
description: Help an editor bind approved preview integrations or an Admin draft a public test event for a landing site.
---

Use the Landing sites catalog's `find` or `select` and open it in this session. Never ask for secrets, receiver details, real contact data or preview links. A brief isn't a binding. The person selects Edit session draft → Preview integrations → Bind, then opens or reloads the private preview and scrolls below the hero to test. Use `reader@example.invalid` only as test data. Preview access does not authorize release. Check release for target-specific approvals. Remove unapproved references or ask the host owner; test hooks are preview-only.

For a custom webhook, the Owner must have configured a local test receiver outside the project. Ask the project Admin to click Admin · Custom test webhook → Allow one suggestion first. Then use `suggest_hook` once with this site ID and a descriptive public event slug (lowercase letters, digits and hyphens, starts with a letter, max 32 characters). The Admin must load, review and approve separately. On denial, stop; don't try to edit files or policy. Never claim the hook is connected or delivered because a suggestion was accepted.
