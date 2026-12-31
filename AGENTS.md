# pi-doable

pi-doable adds website creation, editing, preview, and publishing to a shared Pi Roam project. Read the relevant sections of `SPEC.md` before implementation. Keep the plugin brand-agnostic and treat user- and agent-generated application code as untrusted.

## Agent skills

### Website generation and editing

For trusted-team website work, go straight to the task. Leave routine session visibility and Widget retention notices to the UI. Explain them in chat only when asked or when a specific action risks exposing sensitive information.

1. Before generating a website or editing an existing one (including copy-only changes), read and apply [Anthropic's frontend-design skill](.pi/skills/frontend-design/SKILL.md). Honor the brief and pinned design system. Preserve unrelated design choices and content.
2. Create `DESIGN.md` at the root of each website when generating it. Before every edit, read that website’s `DESIGN.md`; if missing, create it from the existing design. Record the visual direction, colors, typography, spacing, responsive layout, components and interaction states. Keep it in sync with the implementation in the same draft whenever design decisions change.
3. If the website has an attached design system, load its pinned version’s guidance and use it as the baseline for both `DESIGN.md` and the UI. Record the system ID and version, relevant tokens and component rules, and any approved website-specific exceptions. Reconcile the document and UI when the system is attached, changed or removed.
4. Inspect the automatic Playwright evidence returned by `generate`, `revise` and `restore` in the same turn. Use the catalog’s `image(block)` loop to show every screenshot; never stringify the raw result. For uncovered interactions or non-catalog work use Playwright MCP (`mcp__playwright`) in authorized, isolated Preview. Use Playwright CLI (`playwright-cli`) for repeatable checks where command execution is authorized. A build or DOM snapshot alone is not visual validation. Inspect screenshots of every affected route at desktop and phone widths. Check readability, contrast, clipping, overlap, horizontal overflow, missing assets and console errors. Check scrolling, animations, navigation, keyboard focus, primary actions and changed interactions without production side effects.
5. A saved checkpoint is not completion. Fix defects and inspect fresh evidence after every repair, within the catalog budget. Provide final screenshots and outcomes. Never call a website finished without both passing browser checks and visual inspection of the latest checkpoint. If Playwright or an authorized pre-render preview is unavailable, report the blocker instead of presenting an unchecked result. Never request preview tickets or bypass isolation.

### Issue tracker

Use GitHub Issues in `sdrozdkov/pi-doable`; PRs are not an intake surface. See `docs/agents/issue-tracker.md`.

An issue labelled `ready-for-agent` is startable only after its blocking issues are closed. Verify dependencies on GitHub before starting work.

### Domain docs

Single context: use the terms in `GLOSSARY.md` and read relevant decisions under `docs/adr/`. See `docs/agents/domain.md`.
