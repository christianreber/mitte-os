# Entwicklung architecture

[Product brief and design review](README.md) · Proposed design for the first MITTE OS app

## One MITTE identity

**Members sign in to MITTE OS once.** Entwicklung is a module of the existing Expo client. OpenCode runs behind a private adapter on an isolated machine. Members never sign in to OpenCode, receive a provider key or connect a personal GitHub account to use the app.

| Identity | Scope | Boundary |
| --- | --- | --- |
| MITTE member | Existing MITTE session and account ID | The [Node service](../../../apps/staging/service.mjs) resolves the member and authorizes every action. A client-supplied profile ID is only a consistency check. |
| Development job | One approved order, version, repository and deadline | MITTE issues a short-lived, revocable job credential. The worker receives only the selected inputs and allowed operations. |
| Infrastructure and model providers | MITTE-managed service credentials, scoped to approved usage | Server-side credentials stay outside the Expo bundle and untrusted code. Use a broker or restricted gateway for model requests. No personal MCP connections or shared member logins. |

Reuse the [Expo session](../../../apps/expo/src/data/session.ts), [HTTP client](../../../apps/expo/src/data/http.ts) and existing [access checks](../../../apps/staging/access.mjs). No additional user directory, password flow or OpenCode account mapping is planned. A disposable OpenCode execution session is an internal job reference. Several authorized MITTE members can collaborate on the same order across many such sessions.

On [Dev](../../../preview/README.md), the existing sign-in flow maps to a separate test profile. Grant pilot access to that profile explicitly. Production roles, cookies, data and provider credentials stay out of Dev.

## Request and result flow

```text
MITTE account → Expo / Entwicklung → MITTE Node service ↔ PostgreSQL
                                             │
                               authorized job and limits
                                             ↓
                                   MITTE job controller
                                             │
                           isolated workspace and adapter
                                             ↓
                                  OpenCode → model gateway
                                             │
                                 patch and test evidence
                                             ↓
                           MITTE version → isolated preview
                                             ↓
                               human review in Entwicklung
```

1. **Prepare.** Open a task through the [route map](../../../apps/expo/src/domain/routes.ts). Proposed links are `/os/entwicklung` and `/os/development`. Use the [classic fallback](../../../apps/staging/expo-web.mjs) to return to the source task or task list. The compiled module registry controls discovery. Server checks control access.
2. **Authorize.** Keep drafts private. Check active membership, consent, current task visibility, project access and explicit pilot permissions on every read and write. Show exact content and recipients before sharing. Starting a job requires a separate grant and confirmation of sources, provider class, time and budget.
3. **Run.** Create an isolated working copy at the approved Git revision. A MITTE adapter starts an OpenCode session using its private [client interface](https://opencode.ai/docs/build/client/), submits a scoped instruction and collects progress. The adapter exposes start, observe, cancel and collect operations to MITTE. Provider-specific IDs remain internal.
4. **Verify.** Collect a patch relative to the base revision. Run approved checks independently. Record real results and bind the preview to the exact candidate. Keep model-generated claims separate from observed test evidence.
5. **Review.** Authorize access to the preview separately. Attach comments to the version and, where useful, a selected element. A new candidate invalidates prior confirmation. Distinguish acceptance from deployment. Recheck permissions before any privileged operation.
6. **Stop or resume.** Stop new work on cancellation, lost authorization or exhausted limits. Revoke credentials and terminate the worker independently of the agent. Preserve the permitted checkpoint in MITTE. Resume only after checking current rights, scope and remaining budget.

## Technology choices

| Layer | Initial choice | Reason and alternatives |
| --- | --- | --- |
| Member experience | Expo SDK 58, Expo Router, TypeScript, React Native Web | Reuse navigation, components and sign-in across clients. A separate OpenCode UI would duplicate the member experience and tie reviews to a provider. |
| Order and policy | Existing Node.js 24+ service and PostgreSQL | Keep authorization, event sequence, versions and approvals under MITTE control. Start with a deterministic local sample. |
| Coding agent | OpenCode behind one adapter | Evaluate one integration first. Compare OpenHands SDK on a self-managed service and Pi using the same handoff test. Consider ACP if several adapters need a shared protocol. Devin is an optional benchmark. |
| Model access | One approved model first, with explicit policy for data class and budget | Evaluate AI SDK or LiteLLM when adding a second model. Qualify models separately for coding, tools, voice and privacy. No silent switches across cost or data classes. |
| Execution | Disposable sandbox per run | Compare Coder, Modal and self-managed machines on isolation, startup time, cancellation, location and cost. No provider has been selected. |
| Tools and voice | Explicit server-checked actions, later LiveKit and WebRTC | Reuse the text state for voice, allow interruption, confirm before sending and measure latency. Review MCP permissions separately for each future tool. |
| Delivery | Existing Git workflow and protected CI jobs | Keep publication independent of coding. Evaluate GitHub Actions first. Web, desktop and iOS each need their own checks and recovery path. |

## What survives a provider outage

MITTE stores an order independently of its runs. A handoff contains the goal, acceptance criteria, approved source references, base revision, patch, test commands, latest results, unresolved objections, remaining budget and next action. Private chats are excluded. People can continue to read, comment, compare and work manually when a model is offline.

Assign events a server-side sequence per order. Resume after the last received sequence and deduplicate retries with an operation ID and payload check. Require the expected revision on writes. A stale edit returns a conflict and preserves the user's text. Keep local filters and selection immediate. Workers wait for events and approvals without paid model calls while idle.

## Trust boundaries and open decisions

- Treat repository contents, agent output and previews as untrusted. Enforce filesystem, network, CPU, time and cost limits outside the agent. Keep its API private. Check the [OpenCode security model](https://github.com/anomalyco/opencode/blob/dev/SECURITY.md) against the pinned version before a real run.
- Serve untrusted previews on a separate origin without MITTE cookies. Use short-lived access scoped to the viewer and version. Keep production access, signing keys and release credentials outside the runner. A control in an agent prompt cannot enforce these boundaries.
- Decide retention, consent, deletion, backup, redaction and revocation behavior before storing real member data. Do not train on private conversations. A person must approve external communication, production changes and public releases separately.
- The [local and hosted MCP interfaces](../../../apps/mcp/README.md) keep their existing tools and grants. This proposal changes no API, schema, permission, automation or deployed client. Check the potential overlaps identified in the handoff before implementation, especially #132 for personal assistance, #134 for the shared workspace and #136 for a Devin comparison.
- A release record should bind revision, platform, tests, artifact, approver, channel and rollback. Follow [release approval](../../approval.md) and [Expo rollout](../../expo-rollout.md). Keep the classic desktop client until Electron integration is verified. Use dedicated macOS and Windows builds and resolve the iOS app identity before TestFlight. A JavaScript export alone cannot establish device compatibility or release readiness.
