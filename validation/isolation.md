# Restricted preview: native Pi authorization check (#1)

From the repository root with the [plugin dependencies](../plugins/pi-doable/README.md) installed (Pi Roam 1.12.0), run:

```sh
sh validation/isolation.sh
sh validation/isolation.sh --inherited   # negative control: MUST exit nonzero, agent machine access 'use' !== 'none'
```

Alternatively export `PI_ROAM_ROOT` as the absolute directory of the trusted installed `@earendil-works/pi-roam` package. No package download or running Pi instance is needed. The wrapper uses an empty environment except PATH and temporary HOME. Pi's `testServer` uses its own data, configuration, loopback listener, identities and machine home. The test selects only Coding, Tools and enumerated dependencies; it does not install pi-doable. Observed locally on Node 26.15.0 / Pi Roam 1.12.0: expected red above; default run passes. Use the package's supported Node version for deployment.

**Owner control tested:** In a disposable Coding project with a precreated shared session, use project Settings → Things → **Disable here** for both **This device** and **Coding tools** inherited from Global. Do this *before* granting access or submitting any work. No extra machines, overrides or trusted data belong here. The test deliberately creates dummy users first to compare the same identities before and after `Workspace.hideThing`; never run this comparison with real collaborators. Do not promote collaborators to Editor or grant agents Admin.

- Before: the actual session worker principal can hold This device with Work and Coding tools with Use. Both Viewer and Participant can read a dummy file inside the session folder through `Files.read`.
- After: Pi's native machine rule reports no access for both people at project and session and the agent at session; `checkMachine` rejects. Fresh worker holds of both things and both people's Files calls fail with `forbidden`. Neither person nor session worker receives the Hide methods to reverse the setting at the checked workspaces.

**Not an onboarding clearance.** This checks admission, not OS confinement. No actual model/tool dispatch, shell, socket, credential, terminal, provider, alternative plugin, override creation, other workspace, browser or preview operation is exercised. It does not revoke running commands or prove that disabling This device leaves new sessions, worker startup, editing or preview usable. The host is not a sandbox. Keep restricted users out until the intended plugin set and actual invited-user workflow are tested together on a dedicated isolated host/worker with dummy protected files, deployment secrets and Docker canaries, including attempted tool re-enablement and alternate paths. Do not re-enable host access to make a workflow pass.
