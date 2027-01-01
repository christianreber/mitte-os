# Entwicklung architecture

[Engineer pilot and acceptance checklist](README.md) · Proposed design for `app/entwicklung`

Use short-lived `app/<name>` branches for MITTE OS apps, based on and merged back into `dev`.

## Cloud sessions

MITTE owns the session, permissions, history, reviews and deployment decisions. OpenCode runs in the cloud. The phone and desktop connect to the same session through the existing Expo web app. Closing a tab only disconnects the viewer.

| Component | Responsibility |
| --- | --- |
| [Expo client](../../../apps/expo/README.md) | Reuse the [MITTE session](../../../apps/expo/src/data/session.ts), navigation and HTTP client. Offer the same actions on mobile web and desktop. |
| [Node service](../../../apps/staging/service.mjs) and PostgreSQL | Authorize each operation, persist the session and ordered events, track the worker lease, budget, approvals and revision. Stream progress over Server-Sent Events. |
| Isolated Linux workspace | Start with one private cloud VM per engineer and one active job per engineer. Give each job a clean checkout of an approved `mitte-os` revision. Keep execution independent of browser connections. |
| OpenCode Server | Use the unmodified server behind a private adapter via the [TypeScript client](https://github.com/anomalyco/opencode/blob/v2.7.0/services/site/src/docs/content/build/client/index.mdx). Support planning, execution, progress, cancellation and result collection. Keep the agent, model and host replaceable. |
| GitHub App and GitHub Actions | A trusted service publishes a short-lived branch and PR against `dev`. Run checks independently. A protected deployment job delivers an approved revision to Dev. |

## Identity and execution

1. **Sign in.** Use the [Dev login](../../../preview/README.md) and explicitly grant each pilot profile access. Check membership, consent, project access and action-specific rights on the server. No separate OpenCode or personal GitHub account is required for the app.
2. **Authorize.** Keep sessions private by default. Show the repository, base commit, input, provider, time limit and budget before starting paid work. Require approval of the plan before editing. Validate one supported personal subscription in the cloud first, including renewal and revocation. Keep credentials private to the engineer and outside checkouts, logs and shared history. Never silently switch billing to MITTE.
3. **Run and recover.** Persist job identity before dispatch. Deduplicate retries by operation ID. On reconnect, replay events after the last sequence and reconcile worker state. If the worker is lost, preserve the last checkpoint and report interruption. Recheck access and budget before resuming.
4. **Stop.** On cancellation, revocation or exhausted limits, terminate the job and revoke job access independently of OpenCode. Enforce filesystem, network, CPU and spending limits outside the agent. [OpenCode permissions](https://github.com/anomalyco/opencode/blob/v2.7.0/SECURITY.md) provide no sandbox.

## From patch to Dev

- Run repository code without GitHub App keys, deployment credentials or production access. Include the pinned `sources/mitte.de` submodule in the Expo build. Serve previews on a separate origin with synthetic data, no MITTE cookies and short-lived access per viewer and revision.
- Explicitly share selected results with named reviewers. Keep comments and test evidence attached to their commit. A changed candidate needs new checks and review. Sharing grants no permission to run an agent or spend someone else's budget.
- Follow the [repository workflow](../../../CONTRIBUTING.md#release-process). While automatic PR checks targeting `dev` are [paused](../../staging.md#ci-and-deployment), verify the candidate in isolation before merging. Require the [Expo check](../../../.github/workflows/expo.yml) on the merged commit and a separate human deployment decision. Verify the live revision and record the outcome and rollback target. Follow [release approval](../../approval.md) for any migration.

## Before the first cloud run

Select the host and region, pin the OpenCode version, confirm one provider's remote sign-in and data policy, and set time, cost and retention limits. Test with synthetic data. Provisioning, paid calls and deployments remain separate actions.

Keep [existing MCP grants](../../../apps/mcp/README.md) unchanged. Check roadmap overlap with #132, #134 and #136 before implementation. This proposal changes no running service, API or database.
