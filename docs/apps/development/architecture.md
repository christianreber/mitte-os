# Entwicklung architecture

[Product goal, active milestone and acceptance tests](README.md) · Rehearsal and target design for `app/entwicklung`

Check roadmap overlap with #132, #134 and #136 before implementation. Use short-lived `app/<name>` branches for MITTE OS apps, based on and merged back into `dev`. Start with `mitte-os` as the only writable repository. Include the pinned `sources/mitte.de` submodule read-only for Expo builds.

## Rehearsal boundary

The [pilot gateway](../../../apps/staging/development.mjs) is opt-in. Only the local, synthetic preview can enable it. The browser sends the ordinary MITTE session and selected profile. The gateway checks that both belong together and rechecks the active account and consent. The private manager receives only a server-authenticated synthetic UID and a JSON request over loopback. Existing local and web MCP tools, grants, application roles and production schemas are unchanged. The hosted Dev start script does not forward these pilot settings.

The [session manager](../../../apps/development/sessions.mjs) is a separate process. A dedicated socket-only PostgreSQL database stores the session and its retry keys in one statement. A database advisory lock admits one scheduler. This pilot serializes decisions, dispatches independent jobs and rejects a sixth active job or a second one by the same owner. Events have an explicit cursor. The Expo client currently polls while visible and rechecks access after reconnect. A service restart reconciles unfinished jobs by stopping the old worker and recording interruption. No job is automatically replayed.

The scheduler intersects the invitation file with active, consenting synthetic accounts using an [independent access listener](../../../apps/development/access.mjs). A separate service key authenticates the request and a fresh challenge binds the response. The supervisor owns this listener independently of the web listener. The manager checks eligibility on each decision, before dispatch, on each model request, before accepting results and on a one-second heartbeat. No positive access decision is cached. An invalid response or a missed one-second deadline withdraws access. A cancellation reserves the slot until cleanup succeeds. Signing out or closing the viewer alone leaves authorized jobs running. Stopping the entire rehearsal removes the disposable databases.

The composer opens directly with a private text field. For the free test model, sending approves the visible label change. A first send includes explicit permission to establish a 15-minute grant at the displayed connection revision. PostgreSQL commits the grant, queued job and retry key together. An active grant is never extended by sending again. Older clients and **Planen** keep the separate planning and approval steps. Planning requires no connection. This shortcut covers only the two fixed, zero-cost tasks. A hosted or paid model still requires a separate plan and explicit authorization.

Each follow-up references an owned final session on the same trusted base. The owner can read up to five earlier turns. The new job uses the original base and the current instruction. Earlier patches, prompts and sharing permissions never travel into the next job. Reviewers cannot see the previous messages or their links. The sidebar reads the same authorized summaries as the page and clears them on navigation, access loss or a change of account.

The dedicated store records an expiry and revision without any provider secret. Approval pins the revision. Reconnecting cannot revive an earlier authorization. Disconnect, expiry or loss of eligibility stops the job and fences late results. The host charges the run's request counter before each completion and requires all three authorized requests for this fixed demonstration. These controls demonstrate a zero-cost request budget. A paid provider also needs independent monetary limits.

The [bridge](../../../apps/development/worker/bridge.mjs) accepts loopback Chat Completions inside the networkless guest. A pair of bounded pipes carries the job's messages to a [host-side provider](../../../apps/development/worker/provider.mjs). The provider validates the channel and sequence and calls the manager before replying. No HTTP authorization header, upstream URL or service key enters this protocol. A reviewer sees only the candidate, its base, checks, preview and comments. Prompts, usage counters and execution controls stay private. Sessions expire after 24 hours, with at most 50 sessions per owner in that window.

The test model can label the commit with either “Ausgangscommit” and seven characters or “Basis” and ten characters. The worker and host independently verify the selected edit. The full ID remains available to copy. No subscription or external deployment capability is present in the worker.

### Private build and review

The [builder](../../../apps/development/build/README.md) reads the candidate from Git, verifying the trusted base, parent, mode, exact file change and dependency lock. A networkless Bubblewrap process exports Expo Web. A second isolated process renders it in Chromium with synthetic project data. It checks the label and full clipboard value by touch and keyboard at 390 × 844 and 1440 × 940. The manager accepts a pair of PNGs and a SHA-256 digest of the exported files. Access to each image requires a fresh session check. Polling never returns image bytes. Deleting a session removes both images.

One build can run independently of the five model workers. A four-minute deadline, cancellation, loss of eligibility or a restart invalidates unfinished work. A closed browser or a disconnected model has no effect on a completed candidate. An older base remains available for inspection. A new base requires a new session for delivery.

The [review rules](../../../apps/development/delivery.mjs) require an invited person other than the owner. Each decision names the exact candidate, build checksum, invitation and channel revision. Removing an invitation invalidates outstanding actions against that grant. Outstanding requests for changes block release until their authors resolve them or lose access. Removing an objector also clears prior approvals. Changing the channel invalidates other positive approvals. Owner confirmation names the audience and candidate.

The private channel switches one trusted component for invited test profiles. It exposes the variant, revision, commit and time, plus up to twenty deployment and reset events. Session IDs, source, images, comments and prompts stay out of the channel. The manager commits the channel transition, session and retry key together. The owner can reset to the original label. Loss of the last required approval, an objection, loss of owner eligibility, expiry or a new base also restores the default. No user browser runs the candidate bundle. Interactive full-site previews still need an isolated origin and time-limited access grants.

## Cloud sessions

The following sections describe the target beyond the constrained rehearsal.

The phone controls work that continues in the cloud. MITTE owns the session and its history. OpenCode handles individual coding jobs. Each release target has a separate trusted build and delivery path.

| Component | Responsibility |
| --- | --- |
| [Expo web client](../../../apps/expo/README.md) | Reuse the MITTE account, navigation and HTTP client. Offer planning, approval, stop, review and delivery on phone and desktop. Closing a tab only disconnects the viewer. |
| Session manager | Run a Node service with durable PostgreSQL storage independently of the Dev deployment it controls. Store the base commit, job identity, ordered events, worker lease, budget, approvals and results. A Dev restart can end a [browser login](../../../preview/README.md#login-and-privacy) without ending the job. |
| Isolated worker | Allow one active job per engineer initially, up to five in parallel. Give each job a clean checkout and isolated resources. Start from a prepared image with dependencies and no user credentials. |
| OpenCode Server | Use the unmodified server behind a private adapter via the [TypeScript client](https://github.com/anomalyco/opencode/blob/v2.7.0/services/site/src/docs/content/build/client/index.mdx). Keep the agent, provider and host replaceable. |
| Delivery service | Use a repository-scoped GitHub App for branches and PRs. Protected workflows check the candidate and build approved releases. Keep signing keys, store credentials and deployment permissions out of the agent and client. |

### First worker decision

Start with an isolated Docker rehearsal in the development workspace. Test with synthetic inputs and a simulated provider before using a personal subscription. This step needs no store or signing credentials. Evaluate Render Sandboxes first for hosted execution. Compare Cloudflare Sandbox or dedicated Linux VMs if region, isolation, network controls, resume, cancellation or costs fail the trial. Verify how to deliver a protected preview independently of worker lifetime.

[Render Sandboxes](https://render.com/docs/sandboxes) remain a candidate for the disposable worker only. Check actual availability and limits in the intended region before provisioning. Set outbound traffic to deny by default on every create and restore. Keep the Render credential outside the guest. Record the sandbox ID before dispatch, terminate on cancellation and verify removal even after a dropped control connection. The beta guidance provides neither a private provider credential broker nor a browser preview URL. Require an independently authenticated model connection and a separate preview service before trusting either path.

The [offline discovery test](../../../tests/development-provider-probe.mjs) observed the OpenCode 2.7.0 OpenAI integration's `chatgpt-headless` OAuth method. It calls the integration catalog only. The separate [device coordinator](../../../apps/development/login/README.md) exercises the pinned SDK against in-memory responses, including cancellation and local teardown. It has no pilot route or live client factory. This proves neither a successful ChatGPT login nor permission to reuse a subscription in a hosted service. Verify the supported use with the provider before a live trial. Keep the authorization process, refresh material and provider traffic in an isolated trusted service per owner, outside repository processes, logs, images and shared history. Test sign-in with the owner, expiry, renewal, remote revocation, per-job limits and loss of that service. Do not copy tokens into the worker or switch billing silently.

## Identity and recovery

1. **Authorize.** Reuse the [MITTE session](../../../apps/expo/src/data/session.ts) and explicitly enable individual Dev test profiles. Check membership, consent, project access and action-specific rights on the server. No separate OpenCode or personal GitHub account is required. Keep [MCP grants](../../../apps/mcp/README.md) unchanged.
2. **Plan.** Default to private sessions. Show the sources, base revision, provider, time and budget before paid work. Require human approval of the plan before editing. A mention, shared link or task assignment cannot authorize execution.
3. **Reconnect.** Persist job identity before dispatch. Include an operation ID in the request body to deduplicate retries. Stream progress over Server-Sent Events. OpenCode events are live-only. Record them continuously and reconcile worker state after gaps. The [Dev proxy](../../../preview/worker.mjs) and [gateway](../../../preview/gateway.mjs) filter headers, so support an explicit event cursor. Put the session ID in the URL path instead of the query string to survive sign-in. Recheck access before replay.
4. **Recover or stop.** A lost worker leaves an interrupted job and its last known checkpoint. Reconcile before retrying. On cancellation, revocation or exhausted limits, terminate the job and revoke access independently of OpenCode. Enforce filesystem, network, CPU and spending limits outside the agent. [OpenCode permissions](https://github.com/anomalyco/opencode/blob/v2.7.0/SECURITY.md) provide no sandbox.

## From patch to Dev

- Run tests independently of the agent. Serve each preview on a separate origin with synthetic data, no MITTE cookies and short-lived access per viewer and revision. The [shared Dev service](../../../preview/start.sh) only accepts `dev` on Render. Provision a separate preview path for unmerged changes.
- Share selected results with named reviewers. Bind comments, diff, test evidence and preview to the candidate commit. Sharing grants no control over another person's agent or subscription. Show what becomes public before creating a PR.
- Follow the [repository workflow](../../../CONTRIBUTING.md#release-process). While automatic PR checks targeting `dev` are [paused](../../staging.md#ci-and-deployment), verify the candidate in isolation before merging. Queue deliveries per environment. A newer push can cancel an older [Expo run](../../../.github/workflows/expo.yml).
- Show the exact merged commit and all included changes. Require successful checks for that revision and a separate human deployment decision. Recheck the target before dispatch. Block stale approvals and cancelled checks. Verify the served revision and the feature after deployment. Record the previous working revision for recovery.

## Release decisions

An authorized engineer selects a source commit and targets on the phone. The session manager dispatches protected GitHub Actions workflows and records results independently of the browser. Restrict signing and publishing to reviewed workflows on trusted revisions. An agent cannot approve its own work.

Record the environment, version, build number, architecture, artifact digest, evidence, approver, distribution channel and recovery plan per target. Retry only the failed target after checking its actual state. A changed artifact needs fresh verification and approval.

Show **checks passed → package built → signed → distributed to testers → verified → published** for native targets. Report skipped checks, failures and pending store review explicitly. The [Expo workflow](../../../.github/workflows/expo.yml) exports JavaScript bundles. Require an installable package and on-device evidence before marking a native release verified.

| Target | Proposed delivery path | Required decision or evidence |
| --- | --- | --- |
| Web | Protected preview → reviewed `dev` commit → Render behind Cloudflare | Check the deployed revision, sign-in, reconnect and rollback. Staging and production follow [release approval](../../approval.md) separately. |
| iOS | EAS Build → signed IPA → EAS Submit → TestFlight → App Store review | [Expo](../../../apps/expo/app.json) uses `de.mitte.os.expo`. Preserve the [existing iPhone identity](../../iphone-access.md) `de.mitte.os.iphone` for an in-place update. Confirm the Apple team, entitlements, signing profile, build number and upgrade from Build 6. The [former TestFlight workflow](https://github.com/christianreber/mitte-os/tree/33bcb72270469857c8dd62ca7cfd8fa8bf4417e2) is retired. |
| Android | EAS Build → signed AAB → EAS Submit → Google Play internal testing → production track | Confirm the permanent package name, increasing version code, upload key, Play App Signing and scoped submission identity. An APK can support a direct test install. |
| macOS | [Electron on a protected macOS runner](../../../apps/macos/README.md#build-and-release) → Developer ID signing → notarization and stapling → DMG and update ZIP | Verify Apple Silicon and Intel, domain entitlements, installation and upgrade. Publish versioned files and verify checksums before switching both update feeds. |
| Windows | [Electron on a protected Windows runner](../../../apps/windows/README.md#signed-build-and-release) → signed x64 and ARM64 installers and launcher → GitHub Releases | Check publisher continuity before choosing Microsoft Artifact Signing or the existing signing host. Preserve the [existing beta trust chain](../../../apps/windows/README.md#beta-releases-and-signing-host-changes) when changing hosts. Test both installers and upgrades before changing either manifest. |

### Test environments and recovery

- **Mobile.** Configure separate development identities and an explicit test server. [Native Expo defaults to production](../../../apps/expo/src/data/config.ts). Block test builds when the target is missing or points to production. The [native login](../../../apps/expo/src/data/session.ts) cannot use the browser-only Dev handoff as written. Prove sign-in and sign-out on isolated data before distribution.
- **Desktop.** [Packaged clients](../../../apps/desktop/addresses.cjs) currently target production. [Electron still receives the classic UI](../../../apps/staging/expo-web.mjs). Create separately identified test builds with a fixed isolated target. Verify links, passkeys, notifications, badges, calls and draft recovery before switching to Expo Web. Keep the [classic fallback](../../expo-rollout.md) available.
- **Recovery.** Keep internal channels separate from public feeds. Verify available version numbers before building. Halt a failed rollout, retain working downloads and use a higher signed version where downgrades are unsupported. Consider Expo Updates only for compatible JavaScript and assets on an explicitly matched runtime and channel, subject to store rules. Native module, permission or incompatible runtime changes require a new binary.

Staging shares real data with production. Use synthetic data for the pilot. Database migrations, store submissions and public releases require separate approval. The rehearsal creates tables only in its dedicated disposable database. It changes no hosted service, account grant or MITTE application schema.
