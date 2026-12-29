# pi-doable glossary

The language of creating, editing and releasing websites in a Pi Roam project.

## Language

**Pi Roam project**:
The shared workspace through which collaborators access pi-doable capabilities on one Pi Roam installation.

**Website**:
An independently deployable application that can contain multiple pages and have several **Website sessions**.

**Website manifest**:
Validated, declarative metadata describing a website. It contains references, not credentials or deployment authorizations.

**Website session**:
A Pi Roam conversation dedicated to one **Website** once created or selected.

**Shared revision**:
The canonical version collaborators can open and use as an editing base. It need not be released.

**Session draft**:
A working version of a **Website** visible to its **Website session**, distinct from the **Shared revision** and any **Personal draft**.

**Personal draft**:
One person's separate working version of a **Website**, private even within a **Website session**.

**Checkpoint**:
A recoverable version of a **Session draft** or **Personal draft** after an editing request.

**Edit**:
A visual representation of a **Session draft** for selecting content, giving instructions and correcting text, not testing application behavior.

**Apply changes**:
The confirmed action of advancing the **Shared revision** from a **Session draft** or **Personal draft** without deploying it.

**Preview**:
An authenticated view of the real running website. Access is scoped to the project and revision or specific draft. A preview is not a deployment target.

**Catalog**:
**Websites** in Pi Roam: the project-level list of discoverable websites and entry point for opening or creating one.

**Brand**:
A project-defined identity that a website can use. The plugin itself does not assume a brand.

**Design system**:
A versioned set of reusable tokens, components, assets, and guidelines that a website explicitly selects.

**Integration**:
A versioned service implementation that declares operations, input schemas, and execution phases.

**Connection**:
A configured instance of an integration, with credentials managed outside editable website code.

**Binding**:
Authorization for a website to use selected operations on a connection in a specific deployment target. It never grants Pi Roam membership.

**Deployment target**:
A configured destination with its own access policy and live release, such as staging or production.

**Publish**:
The confirmed action that validates a candidate revision and deploys its immutable artifact to a target.

**Release**:
The record tying a deployment target to its source revision, artifact digest, actor, checks, and outcome.

**Rollback**:
Redeployment of a previously successful immutable artifact to the same target without rebuilding or rewriting source history.
