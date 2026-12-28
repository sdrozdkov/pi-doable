# pi-doable

pi-doable adds landing-site creation, editing, preview, and publishing to a shared Pi Roam project. Read the relevant sections of `SPEC.md` before implementation. Keep the plugin brand-agnostic and treat user- and agent-generated application code as untrusted.

## Agent skills

### Issue tracker

Use GitHub Issues in `sdrozdkov/pi-doable`; PRs are not an intake surface. See `docs/agents/issue-tracker.md`.

An issue labelled `ready-for-agent` is startable only after its blocking issues are closed. Verify dependencies on GitHub before starting work.

### Domain docs

Single context: use the terms in `GLOSSARY.md` and read relevant decisions under `docs/adr/`. See `docs/agents/domain.md`.
