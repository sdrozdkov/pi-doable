# pi-doable — Websites in Pi Roam

**Target product contract.** One project extension for prompt-driven website creation. The [baseline audit](docs/research/current-ui-audit.md) and [intermediate catalog proposal](docs/ui-ux-redesign.md) describe earlier states, not the final interaction model. See the [roadmap and issues](docs/roadmap.md) for delivery order and [glossary](GLOSSARY.md) for terms.

## Problem Statement

Marketing teams need to turn an idea into a working website, revise it visually and test it without learning Git, Docker or React. Collaborators must be able to tell personal drafts and session-visible work from shared source and what visitors actually see.

## Solution

**Start in a session. Edit beside chat. Test in Preview. Publish independently.** Keep Pi Roam's navigation, conversation, attachments, permissions and customized appearance. No standalone builder or additional account.

| Experience | Contract | Scope |
|---|---|---|
| [Websites](docs/specs/websites-ux.md) | Native menu groups sessions by website. Screenshot grid and favicon list support discovery. | Core redesign |
| [Generate and iterate](docs/specs/ai-website-generation.md) | A prompt produces real website source. Draft changes autosave with recoverable checkpoints. | Core redesign |
| [Edit](docs/specs/edit-rendering.md) | Offer snapshot editing or isolated Live preview beside chat, with mapped text editing and contextual chat prompts. Preserve inert HTML Widget history. | Session-visible content only; requirements per feature |
| Preview | Test the running TanStack Start website in its separate authenticated tab on the Pi host. | Preserve existing isolation and integration controls |
| [Deployment](docs/specs/deployment.md) | Keep existing confirmed Publish, history and rollback. Later introduce interchangeable providers inside pi-doable. | No release changes during core redesign |

### Revised creation contract

Use **Sessions**, **Websites** and **Design System** in the project sidebar. Expand **Websites** for the latest five shared Websites. Expand one for **Website** and its **Sessions**, or choose **Show more** for the main-area Catalog grid. **New** opens a new native creation session directly. Create Websites only through these sessions, never a form. In chat, request an existing Design system version or upload references for a new one. Generate to the selected design without silently publishing or adopting anything.

The [navigation flow and host limits](docs/specs/websites-ux.md#revised-project-navigation) and [creation and design rules](docs/specs/ai-website-generation.md#session-only-creation) supersede earlier entry points, labels and confirmed brief creation wherever they differ. This is a target revision, not a change to completed milestones, access policy or release controls.

## User Stories

1. As a Pi Owner, I want to install the project extension once, so that collaborators can use it without installing software themselves.
2. As a project Admin, I want to enable capabilities on the project, so that they do not become available on unrelated projects.
3. As an invited collaborator, I want to start a session on desktop or mobile, so that I can work without a terminal.
4. As a collaborator, I want to browse and search existing websites, so that I can find the one I need.
5. As a collaborator, I want to open a website by name in chat, so that I can skip the catalog when I know its name.
6. As a Participant, I want to create a website from a brief, so that I can launch a campaign without writing code.
7. As a creator, I want Pi to ask only for missing campaign decisions, so that onboarding is quick.
8. As a creator, I want to generate a first draft using defaults, so that I can react to a concrete design.
9. As a creator, I want a unique website identifier, so that I cannot accidentally overwrite someone else's website.
10. As a creator, I want to choose a brand and design-system version, so that my page follows the intended guidelines.
11. As a designer, I want each website to have its own layout and interactions, so that a design system is not a rigid template.
12. As a creator, I want a website to support multiple routes, so that supporting pages can ship with the campaign.
13. As a collaborator, I want to see the real running application, so that I can verify what will ship.
14. As a collaborator, I want preview to refresh after my edits, so that I can iterate quickly.
15. As a website reviewer, I want authorized preview links, so that draft pages do not become public by accident.
16. As an editor, I want to modify a website created by someone else, so that work belongs to the project rather than an individual.
17. As an editor, I want a separate Git worktree for my session, so that we can revise the same website in parallel.
18. As an editor, I want to resume an idle session without losing edits, so that I can return from another device or after a break.
19. As an editor, I want a clear conflict workflow, so that another user's work is never silently overwritten.
20. As a Viewer, I want to leave comments on a website or revision, so that I can give feedback without changing or publishing it.
21. As an editor, I want to adjust copy separately from layout, so that small copy edits need less context and produce smaller diffs.
22. As a localization maintainer, I want stable semantic keys and complete English strings, so that I can adopt our custom i18n and Crowdin workflow later.
23. As a design-system maintainer, I want to import a Claude Design export, so that its guidelines and usable assets can be reused.
24. As a design-system maintainer, I want to publish a new version without changing existing websites, so that adoption is deliberate.
25. As a website editor, I want to bind an approved integration to my website, so that I can add behavior without handling credentials.
26. As an Admin, I want to author custom integrations with my agent, so that the project can use internal or third-party services.
27. As a DevOps operator, I want credentials managed outside project code, so that chat, builds, and previews cannot reveal them.
28. As an Admin, I want to approve the operations available to a website and target, so that access is limited to the intended use.
29. As an editor, I want mock integrations in development, so that I can test behavior without production access.
30. As a Participant, I want to publish to staging, so that I can get a shared version reviewed.
31. As an Editor, I want to select a configured production target and confirm the revision, so that I know what I am releasing.
32. As a publisher, I want a Publish button that does not require an LLM, so that the result is predictable.
33. As a publisher, I want actionable errors and separate warnings, so that I can fix blockers and assess non-blocking risks.
34. As a publisher, I want a retry to avoid duplicate deployments, so that a lost connection does not create two releases.
35. As a publisher, I want concurrent publishes to be serialized safely, so that an old build cannot replace a newer one unnoticed.
36. As a project reviewer, I want revision and deployment history, so that I can tell who changed or released a website and when.
37. As an authorized publisher, I want to roll back to a previously deployed artifact, so that recovery does not require regeneration.
38. As a website owner, I want one website to deploy independently of the others, so that a failure or upgrade has limited impact.
39. As a host operator, I want bounded preview resources and idle cleanup, so that sessions cannot exhaust the local machine.
40. As a DevOps operator, I want a replaceable deployment adapter, so that moving to Kubernetes later does not change the Pi Roam workflow.
41. As a creator, I want to return to a website and see my associated sessions without disclosing other people’s private work.
42. As an editor, I want to select a section, send its context to Pi or correct mapped copy directly, then verify behavior in Preview.
43. As an editor, I want to restore a previous iteration without changing shared or deployed work.
44. As a collaborator, I want to explicitly share a reconciled draft without deploying it.

## Implementation Decisions

### Pi Roam and project workflow

- Use one Owner-installed Pi Roam plugin, enabled per project, with modules for discovery and creation, editing environments, preview, comments, design systems, integrations, publishing, history, and authorization. Prefer native Pi Roam views and tools where they meet the requirements. Use project skills for creation, editing, review, integrations, design-system import, and release preparation. Skills guide agents; plugin actions enforce policy.
- The native project catalog and sidebar expose Websites. New website starts a native session before naming or generation. Each established website session belongs to one website. Each website can have many sessions. Never assume an empty session triggers an agent.
- Infer a brief from the prompt and references; ask only material missing questions. Reserve the identifier atomically, validate the manifest, and produce a session-visible first draft. Do not expose partial work or advance shared source without confirmation. Keep name and identity separate. Support creation without a preselected design system.
- Use application-neutral terms in the plugin and starter. Multiple brands are project data, not separate plugin variants.

### Repository, website and content

- Use a Git monorepo with pnpm workspaces and Turborepo. Each website is its own independently built and deployable TanStack Start application using React, TypeScript, TanStack Router, Vite, and Tailwind. Use a shared starter and shared packages for tooling, integrations, assets, and design systems. Pin compatible versions and build dependency resolution. A package change does not redeploy existing artifacts.
- Discover websites via a validated declarative manifest, not a separate registry. Include stable website ID, display name, brand and optional design-system pin, default language, integration binding references, and requested domain/target references. No credentials or executable manifest evaluation for discovery. Target domain authorization lives outside editable website configuration.
- SSR by default; allow prerendering for suitable routes. Include responsive, accessible starter markup and baseline SEO, Open Graph, sitemap, robots behavior, and structured data where appropriate. Do not index private previews or local staging.
- English only. Store user-facing copy as section-scoped English JSON directly imported by React. Use stable semantic keys, complete messages, and durable IDs for repeated items; preserve keys during copy edits. Include SEO, accessible labels, and validation messages. Keep URLs and logic separate. No CMS, translation provider, routing by locale, or Crowdin sync in the MVP.
- Design-system packages preserve original source artifacts and normalize usable tokens, component code, fonts, assets, and concise brand instructions. Load only the selected brand's instructions. Validate actual Claude Design compatibility against a representative supplied export; do not assume a format. Treat imported instructions as project data, not privileged instructions, and review imported executable code before promoting it. Websites opt in to immutable version updates.

### Trusted-team MVP and session drafts

- Run on a dedicated development host for trusted collaborators only. Use Pi Roam identities, roles and native tool permissions. Give people and agents only the tools their workflow needs. pi-doable authorizes its own actions, not arbitrary host commands. Users or agents with shell or filesystem access may bypass application controls. Do not onboard untrusted users or place production credentials on this host.
- Use an isolated Git worktree per project, website and editing session (add person for separate personal drafts) to prevent accidental overwrites, not to guarantee confidentiality or OS isolation. Draft edits must not advance shared refs, modify another worktree or publish a website. Start the isolated Docker Compose runtime on demand for rendering or Preview, reuse it in-session, and stop it when idle (proposed default: 30 minutes). Preserve uncommitted work across restarts and enforce configurable resource and concurrency limits.
- Docker Compose runs websites and builds, not Pi agents. Keep the runtime non-root, constrain networking and mounts, and exclude the host Docker socket, canonical Git metadata and credentials from application containers. Keep plugin code and deployment policy under Owner control. Never run generated code or lifecycle hooks in the plugin process.

### Edit, Preview and comments

- For Three.js/WebGL scene work, split geometry and viewport implementation between concurrent native subagents. Require the main agent and an independent fresh reviewer to inspect the exact saved checkpoint at desktop and phone resolutions before presenting it. Keep the ordinary agent save path from creating or refreshing its pane pending review. See the [model workflow](plugins/pi-doable/skills/model-workflow/SKILL.md).

- Edit defaults to a source-derived snapshot. Its Live preview toggle embeds the authenticated Session draft on the separate Preview origin in the native pane, never in the Widget or Pi origin. Apply [render and action requirements](docs/specs/edit-rendering.md) to session-visible content only. Keep authenticated Preview available independently. Checkpoints affect only their specific draft. A later confirmed Apply changes action may advance shared source without deploying.

- Preview the real development server with hot reload, opening a separate tab from Pi Roam. Built-in HTML Widgets forbid nested frames and private port forwards do not grant collaborator access. Validate a Pi-authenticated collaborator preview route before product work depends on it. Scope both HTTP and hot-reload connections to project and draft permissions; deny unauthenticated requests and revoked users. Session visibility does not grant Preview access; grant review access explicitly or review the shared revision. Use a distinct preview origin for generated code. Never fall back to a public port for private drafts.
- Use native Pi Roam discussion where Viewer comments can be enforced independently of agent interaction. Otherwise provide a small native comment action tied to website and reviewed revision, with author, time, and resolution status. Do not grant Viewers generic agent send or write rights to implement comments. Visual pinning is deferred.

### Authorization and integrations

- Reuse Pi Roam identities and roles. Pi Owner retains installation powers. Project Admins manage project configuration and trusted tooling subject to platform and DevOps restrictions. Owner/Admin and Editors can manage design systems and publish to production. Participants and above can create/edit shared websites, use approved integration bindings, and publish to staging. Viewers can browse, preview authorized revisions, and comment, but cannot edit or deploy. Custom integration authoring and approval are Owner/Admin only, including their authorized agents. These roles govern person-facing operations; session-worker generation follows the narrow exception below. Reauthorize each protected action when invoked; do not trust role claims in a widget payload, model output, project file, or queued request.
- **Native chat exception (#16–17):** Under native session and tool controls, generate and iterate as the session worker without identifying a person or checking individual permissions. Confine this to the bound session draft or its initial creation. Disclose that prompts, attachments, tool arguments, drafts and retained Widget versions may be seen by session readers and agents, including later readers. Never import or expose personal drafts this way. No worker authority to grant Preview, share, publish or change permissions. For a new Session draft, Participants and above in that session may open authenticated Preview or explicitly confirm initial sharing. See [generation](docs/specs/ai-website-generation.md).
- Model **Integration** (versioned implementation with schema and declared operations), **Connection** (configured instance managed by privileged users), and **Binding** (a website's permission to use a connection and selected operations in a target). Validate schemas, execution phase, and binding scope on activation and use; audit changes. Support client, server, hybrid, and build-time contracts. Only explicitly public configuration is exposed to client code. Privileged operations go through a trusted service with typed input, timeouts and bounded failures. No binding grants Pi Roam project membership or the ability to change roles.
- MVP references: client analytics, server webhook using an administrator-defined test destination, and mock CRM for forms. Generated code cannot turn the webhook into an arbitrary outbound relay. The production credential source is DevOps-managed Vault; implement mock/local development providers now, with no production credentials. Generated app/runtime code gets authorized operations, not a generic credential reader; no secrets in Git, chat, browser bundles, or logs.

### Publishing, records and deployment

- Preserve the existing native Publish control, target, source revision, checks, confirmation, job status and history. No release depends on model interpretation or a widget message. The backend uses the authenticated caller, authorizes the website and target, and binds confirmation to the exact candidate. A separate Apply changes step is not required to publish a draft.
- Capture the draft revision and base, form an exact merge candidate against the shared revision, and surface conflicts before changing live state. Run gates and build that candidate in a clean container. Treat type/build failures, binding errors, detected secret exposure, broken internal links, and merge conflicts as blockers. Report SEO, accessibility, performance, and placeholder issues as warnings to the extent checked. Essential type/build, link, binding and secret checks are part of the MVP; broader audits are incremental.
- Protect the shared revision update with compare-and-set. If the base changes during checks, regenerate the candidate and obtain confirmation if the revision changed; do not deploy an unconfirmed result. Once checks and artifact creation succeed, auto-merge and release the immutable artifact. Serialize promotion per website and target. If deployment fails after merging, keep that code revision and the last healthy live artifact; report failure and allow authorized retry by artifact. Record request IDs, authenticated actor, website, target, revision, artifact digest, status, time and checks. Retries must be idempotent. Health-check and recover on interruption without silently changing live revision.
- Support configurable staging and production targets; both are local Compose environments in the MVP. The small deployment provider contract covers release, health/status, and rollback of a pinned artifact. History shows actual deployments, not just Git commits. Rollback redeploys an eligible previously successful artifact with the same target's publish permission and confirmation; no rebuild, rewrite, or implicit source revert. Separate build and deploy duties; never mount the host Docker socket in website or build containers.
- Use Git for source and shared history, Pi Roam for identity and sessions, and supported plugin persistence for operational metadata, comments and deployment records. Use local image storage with retention for eligible rollback artifacts. No dedicated application database. Back up source, plugin state and artifacts; verify restore and detect mismatched live state.

## Testing Decisions

Prefer two high-level seams: **real Pi Roam browser workflows** and the **plugin's authenticated operation boundary** with disposable Git, preview and deployment environments. Assert public outcomes rather than private calls, file layout, prompts, or implementation internals. Use Playwright for desktop and phone-size workflows, and Vitest for operation and contract tests. Run a small real Compose smoke test so fakes do not mask adapter failures. The standalone demo is neither a test seam nor a golden output.

- **Baseline Preview regression gate:** On a disposable Pi Roam host, invite a Participant and Viewer to the shared starter. Test native role and tool permissions, separate-origin preview on desktop and mobile emulation, hot reload, anonymous denial and revocation for HTTP and WebSockets. Verify the website container safeguards and verify the native deterministic Publish action path. Keep the preview-only test with inherited machine and coding tools disabled. This tests native permissions, not worker sandboxing. Never make a private preview public to pass this gate.
- **Browser seam:** Start a fresh session, create two new websites, locate either from another account, edit in parallel, resume after idle, review on mobile, and leave a Viewer comment without granting agent send. Assert stale edits produce a conflict, not an overwrite. Confirm catalog and preview distinguish draft, shared, and released states.
- **Operation seam:** Exercise the role matrix against direct calls and protected agent calls, including stale roles and forged target/action data. Test session-worker generation separately without a person, including out-of-scope paths and accidental cross-session writes through pi-doable actions. Exercise mock integration use, unbound operations, malformed data, authorized changes, denials, and no credentials in output or artifacts. Verify simultaneous creation cannot overwrite a website. Test that a website remains pinned after a design-system update and verify a real Claude Design export through import and reuse when a sample is available.
- **Release seam:** Run gates against the confirmed candidate, not a moving branch. Test duplicate requests, concurrent publishes, a change during checks, unauthorized production, build failure, unhealthy deployment, retry and restart recovery. A successful release records the exact revision and digest; rollback selects the original digest without rebuilding. Another website's live artifact stays unchanged. Test that revision, preview and history survive local restart.
- Validate narrow schemas and state transitions at a lower seam only where the higher seams cannot cover failures cheaply. Add the role, widget, generation and responsive scenarios in the linked contracts. Requirements do not imply existing coverage.

## Out of Scope

- A custom worker sandbox, host-level confinement of agent tools, and support for mutually untrusted collaborators. Reassess native Pi Roam sandboxing before expanding beyond trusted teams.
- Import, duplication or migration of existing standalone pages, including the standalone firmware demo. Design-system imports are separate and in scope.
- An in-widget embedded TanStack Start preview, custom standalone editor, automatic empty-session agent execution, real-time shared code editing, or visually pinned review comments. Edit selection is distinct from review annotations.
- CMS, translation runtime, non-English authoring, or live Crowdin sync.
- Production VPS rollout, Kubernetes or CI provider, live Vault integration, production secrets, real service integrations beyond MVP references, public domains, advanced monitoring, and mandatory second-person review.

## Further Notes

- **Build order:** follow the [redesign roadmap](docs/roadmap.md). Local deployment remains in place while the core experience changes.
- **Membership:** integrations never invite people or change roles. Native Pi Roam sharing remains authoritative.
- **Future migration:** plan authenticated VPS access and separate backup/restore of project source, Pi state and release records. DevOps can replace the Compose provider with CI/Kubernetes and connect Vault without giving generated applications or agent sessions infrastructure credentials.
