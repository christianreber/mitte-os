# Entwicklung

**Engineering pilot for [MITTE OS](../../../README.md)** · [Architecture and release paths](architecture.md)

An engineer describes a change on a phone, approves the work, closes the browser and returns to a tested preview. From the same phone they should be able to request review and, after approval, deploy the reviewed change to [Dev](../../../preview/README.md). Their computer stays off. Four to five engineers should be able to work in parallel without sharing credentials.

## Where to start

**Current milestone 1 · Cloud sessions.** [Run the isolated pilot](../../../apps/development/README.md) with five fictional MITTE profiles. An owner can send a task immediately with the free scripted provider or request a plan first. The grant lasts 15 minutes. A job can use up to three requests in 90 seconds. Private builds, independent review and a test channel exercise part of milestone 2. A real subscription and a reviewed deployment to Dev remain open.

**Composer and sessions `6f21c27` with the narrow-screen fix `cc3755c`.** The [browser rehearsal](../../../tests/development-browser.mjs) starts on a narrow phone screen and closes both the browser and the test site after approval. After a new desktop login the original session returns with its diff, progress and checks. The reviewer can inspect both screenshots, comment, object or approve without seeing the private prompt or using the owner’s model. Only the owner can explicitly activate or reset the reviewed label. The [manager tests](../../../tests/development.staging.mjs) cover conflicting decisions, invitation replacement, late results, restarts, stale tabs, access loss and reset. The [gateway](../../../tests/development-gateway.staging.mjs) and [account tests](../../../tests/development-access.staging.mjs) cover disabled services, forged identity and withdrawal while the browser is closed.

The [five-owner test](../../../tests/development-parallel.mjs) ran the two edits concurrently in five isolated OpenCode 2.7.0 workers in 45 seconds. Each owner saw one private session and made three authorized requests. This measures a scripted provider. The [web builder](../../../apps/development/build/README.md) runs one isolated export at a time. Chromium checks the copy action at mobile and desktop sizes. The isolated export and capture took about three minutes on this host. A run alongside unrelated exports exhausted the four-minute limit and produced no releasable preview. The protected previews are screenshots with synthetic data. The test channel changes the commit label in **Deployments** for the invited profiles. It has no GitHub, Dev, store or production delivery rights.

**Next decision.** The [device coordinator](../../../apps/development/login/README.md) exercises the pinned SDK with offline responses only. Verify provider support for hosted use and test sign-in, renewal, expiry and remote revocation with the owner in a separate trusted service. Keep personal credentials out of fictional profiles. The existing Render Dev web service runs in Frankfurt. Sandbox availability, region, cleanup and costs need verification before provisioning. The GitHub App, interactive full-site previews and a reviewed Dev deployment are still outstanding. Existing local and web MCP grants, tools and permissions remain unchanged.

## First demonstration

The first demonstration changes Entwicklung itself. The base shows the short hash and copies the original ID. Start typing directly in **Auftrag** or choose an example. The composer recognizes a label or length and displays the actual proposed change before sending. **Planen** keeps a separate approval step. Follow-up instructions start a new private turn on the same base. Recent sessions are available in the sidebar.

| Choice | Expected label for base `6f21c27866…` |
| --- | --- |
| Ausgangscommit anzeigen | Ausgangscommit 6f21c27 |
| Basis auf 10 Zeichen erweitern | Basis 6f21c27866 |

Choose **Web-Build starten**, compare the two captures under **Vorschau**, then grant access to one other profile. Review as that person in another browser profile. After approval, confirm the audience and candidate as owner and try the result in **Deployments**. Copy the full base ID by keyboard or touch and verify the selectable fallback without clipboard access. Reset the channel and check that another activation requires a fresh approval.

## Delivery plan

Keep one milestone active. At each handoff record the tested commit, evidence, remaining blocker and next action above. Check a box only after reproducing the result. A single-user preview in two to three days and a team trial by day five are targets for the first two milestones.

### Engineering pilot

- [ ] **1. Cloud sessions.** Complete the worker test above. Verify a personal model connection, expiry, cancellation and enforced limits. From mobile web, start, observe and stop the job with a permitted MITTE test profile. Deny an uninvited profile even with a direct link.
- [ ] **2. Web preview and Dev.** Run the demonstration, inspect the diff and tests, then open a protected preview. Share one revision, comment and revoke access. Open a PR, verify the merged commit, explicitly approve Dev delivery and check the live result. Repeat with four to five engineers in parallel. Verify that nobody can use another engineer's subscription and a concurrent merge invalidates stale approvals.

### Platform rollout

- [ ] **3. Release management.** Select targets from the phone. Rehearse a partial failure, a retry of just one target and a blocked release when the revision changes. Show separate evidence for each [release stage](architecture.md#release-decisions).
- [ ] **4. iOS and Android.** Resolve app identities and test sign-in. Install signed builds via TestFlight and Google Play internal testing. Verify upgrade, sign-in and the demonstration on real devices.
- [ ] **5. macOS and Windows.** Validate the Expo desktop integration, signed packages, clean installs and updates on both supported architectures per platform. Preserve the classic fallback until parity is verified.
- [ ] **6. Compatible updates.** Rehearse a staged Expo update and recovery on matching native runtimes. Reject an incompatible runtime and require a new binary.

## Scope

Build **Sessions**, **Neue Session**, **Session** and **Deployments** in the [Morgenlicht 06](../../../apps/expo/src/theme/morning.ts) workspace. Keep manual PRs available for contributors who prefer local tools. Defer a custom IDE, simultaneous control of one agent and the member-facing app builder.

The pilot ends at Dev. Public stores, desktop update feeds, staging and production have their own approval steps. Planning these paths gives no authority to publish.
