# Entwicklung

**Engineering pilot for [MITTE OS](../../../README.md)** · [Architecture and release paths](architecture.md)

An engineer starts a change on a phone, approves the plan, closes the browser and returns to a tested preview. From the same phone they can request review and, after approval, deploy the reviewed change to [Dev](../../../preview/README.md). Their computer stays off. Four to five engineers should be able to work in parallel without sharing credentials.

## Where to start

**Current milestone 1 · Cloud sessions.** [Run the isolated pilot](../../../apps/development/README.md). Expo Web supports private sessions, explicit model connection and plan approval, stop, reconnect and review with named test profiles. Each profile can connect the scripted model for 15 minutes. Every run has a three-request limit, a 90-second deadline and zero external spend. The pilot is off by default. Hosted Dev, staging, production and public releases are unchanged.

**Rehearsed from base `7c8dc45`.** The [browser test](../../../tests/development-browser.mjs) uses Chromium at phone and desktop sizes and the actual OpenCode 2.7.0 server in Docker. After approval, the mobile browser closes and the test site restarts. A new login recovers the same base and candidate. The reviewer can comment without seeing the private prompt, connection controls or usage. The test also covers expired approvals, keyboard reconnection, stopping after reload and disconnecting during work. The [worker tests](../../../tests/development-worker.mjs) check that denied or delayed authorization, malformed messages and failed event storage cannot produce an accepted result.

A separate run through the [full launcher](../../../tests/development-pilot.mjs) exercised synthetic MITTE sign-in, the independent access listener, the manager process and Docker together. The run returned the verified base label, three authorized model requests and three passing checks. Local and web MCP grants, tools and permissions are unchanged.

The [five-owner test](../../../tests/development-parallel.mjs) completed five isolated OpenCode runs in 45 seconds on one test host while browser and database checks ran. Each synthetic owner saw only their own session and used exactly three authorized requests. This measures a scripted provider. The [manager tests](../../../tests/development.staging.mjs) cover concurrency, replay, expiry, cancellation and restart. [Account checks](../../../tests/development-access.staging.mjs) verify that deactivation, consent withdrawal or loss of the authority stops work even without the browser. Closing the browser alone leaves the job active. [Gateway checks](../../../tests/development-gateway.staging.mjs) cover disabled services, account binding and forged headers.

**Next decision.** The offline provider catalog lists Codex device login. Verify that a hosted integration is supported, then test sign-in, renewal, expiry and revocation with the owner in a separate trusted service. Keep personal credentials out of this pilot. The existing Render Dev web service runs in Frankfurt. Sandbox availability, region, cleanup and cost controls require a separate check in the team workspace. The GitHub App, isolated full-site previews and a reviewed Dev deployment are still outstanding.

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
