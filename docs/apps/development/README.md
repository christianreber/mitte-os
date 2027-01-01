# Entwicklung

**Engineering pilot for [MITTE OS](../../../README.md)** · [Architecture and release paths](architecture.md)

An engineer starts a change on a phone, approves the plan, closes the browser and returns to a tested preview. From the same phone they can request review and, after approval, deploy the reviewed change to [Dev](../../../preview/README.md). Their computer stays off. Four to five engineers should be able to work in parallel without sharing credentials.

## Where to start

**Current milestone 1 · Cloud sessions.** [Run the isolated pilot](../../../apps/development/README.md). Expo Web supports private sessions, explicit plan approval, stop, reconnect and review with named test accounts. The pilot is off by default. Hosted Dev, staging, production and public releases are unchanged.

**Rehearsed from base `d96312e`.** The [browser test](../../../tests/development-browser.mjs) used Chromium at phone and desktop sizes and the actual OpenCode 2.7.0 server in Docker. A scripted model made one bounded edit. After approval, the mobile browser closed and the test site restarted. A new login recovered the same base and candidate. The reviewer could comment without seeing the private prompt and lost access on revocation. A second run stopped and remained stopped after reload. The [worker tests](../../../tests/development-worker.mjs) also cover cancellation after server readiness and loss of event storage.

The [five-owner test](../../../tests/development-parallel.mjs) completed five isolated OpenCode runs in 29 seconds on one test host. Each synthetic owner saw only their session. This is one measurement with a scripted provider. The [manager tests](../../../tests/development.staging.mjs) separately exercise duplicate submissions, a changed default revision, a hung adapter, slot limits and restart recovery. [Gateway checks](../../../tests/development-gateway.staging.mjs) cover disabled services, consent, account binding and forged headers.

**Next decision.** Verify hosted isolation, region, cleanup and spend controls. Prove a personal provider connection with the account owner, including expiry and revocation without exposing credentials to the worker. Complete the independent account-revocation path before enabling real jobs. The GitHub App, isolated full-site previews and a reviewed Dev deployment are still outstanding.

## First demonstration

The first demonstration changes Entwicklung itself. The base already shows the short hash and copies the original ID. The test provider labels the output of the actual commit helper. The component preview accepts only the verified label for that session.

> Ergänze vor der siebenstelligen Commit-ID das Wort „Ausgangscommit“. Die Kopierfunktion soll weiterhin die vollständige ID übernehmen.

Copy the full base ID by keyboard or touch and verify the selectable fallback without clipboard access. Compare it with the candidate shown separately for review. Arbitrary prompts are private, but the scripted provider can perform only the demonstrated edit.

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
