# Entwicklung

**Engineering pilot for [MITTE OS](../../../README.md)** · [Architecture and release paths](architecture.md)

An engineer starts a change on a phone, approves the plan, closes the browser and returns to a tested preview. From the same phone they can request review and, after approval, deploy the reviewed change to [Dev](../../../preview/README.md). Their computer stays off. Four to five engineers should be able to work in parallel without sharing credentials.

## Where to start

**Current milestone 1 · Cloud sessions.** The isolated service now checks MITTE test identities, stores private sessions in a separate PostgreSQL database and requires explicit approval before dispatch. The pilot is off by default. No running Dev deployment has changed.

**Verified with test doubles.** The [manager tests](../../../tests/development.staging.mjs) exercise five concurrent owners, duplicate submissions, disconnects, a changed default revision, cancellation including a hung adapter, restart recovery, review and revocation. The [gateway tests](../../../tests/development-gateway.staging.mjs) cover disabled services, consent, account binding and forged headers. These tests use disposable databases. They provide no evidence for live provider access.

**Next test.** Repeat with a real OpenCode server and a synthetic model in Docker. Close the browser, restart the test site, sign in from a second browser and verify the original base and patch. Stop another job and check that it stays stopped.

## First demonstration

Once the session screen exists, ask the agent to improve Entwicklung itself. This keeps the demonstration independent of the Expo rewrite.

> Zeige in der Session den Ausgangscommit mit sieben Zeichen an. Mit „Commit-ID kopieren“ möchte ich die vollständige ID kopieren können.

Advance the simulated `dev` branch while the phone is offline. After reconnect, the label and clipboard must still identify the original base commit. Show the candidate commit separately for review. Test keyboard and touch, feedback on success and a selectable ID if clipboard access fails.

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
