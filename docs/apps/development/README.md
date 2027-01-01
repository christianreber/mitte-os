# Entwicklung

**Engineer pilot for [MITTE OS](../../../README.md) · [Cloud architecture](architecture.md)**

**Pilot goal.** An engineer with a MITTE account can start a change on a phone, close the browser, return to a tested preview and request deployment to [Dev](../../../preview/README.md). Their computer stays off throughout. Four to five engineers should be able to work in parallel and review each other's shared changes.

## First demonstration

Use one small change to the [Expo task list](../../../apps/expo/src/screens/tasks.tsx) throughout the pilot. The filter “Meine” already exists. Ask the agent to make the count follow the filter.

> Zeige neben „Aufgaben“ die Anzahl der Aufgaben im aktuellen Filter. Aktualisiere sie beim Wechsel zwischen „Alle“ und „Meine“.

With two open tasks assigned to Kim and one to Max, Kim should see **3 → 2 → 3** when switching from “Alle” to “Meine” and back. Use fictional Dev profiles. Verify that an empty result shows zero. Count tasks once and exclude group headings.

## Pilot checklist

**Current step 1 · Cloud execution.** The design is documented. No cloud run has been verified. Next, test disconnect, reconnect and cancellation on a single worker. A live run needs an approved host, provider and budget. Aim for a single-user preview in two to three days and a team trial by day five, subject to these checks.

- [ ] **1. Cloud execution.** Run one approved OpenCode job on an isolated cloud worker. Disconnect the client, observe later progress on reconnect and recover the same result without repeating work. In a separate attempt, stop the worker and confirm that it stays stopped.
- [ ] **2. Phone control.** Start and resume that session from the mobile web app using a permitted MITTE test profile. Deny an uninvited profile even with a direct link. Show the plan, limits and stop control.
- [ ] **3. Review.** Open a protected preview on the phone and verify the counts. Link the diff, test output and preview to one commit. A revision requires fresh approval.
- [ ] **4. Dev delivery.** From the phone, open a PR for review. After merge and successful checks, approve delivery to Dev separately. Verify the deployed revision and repeat the count check. A failed check or stale approval blocks delivery.
- [ ] **5. Team trial.** Four to five engineers work concurrently in separate workspaces. Share one revision for comments, revoke access and verify denial. Confirm that one engineer cannot use another's agent or subscription.

Keep one step active. At each handoff, update the current step here with the evidence, blocker and next action. Check a box only after reproducing the result. If a change does not advance this demonstration or protect its users, defer it.

## Interface and scope

Start with **Sessions**, **Neue Session**, **Session** and **Deployments** in the existing [Morgenlicht 06](../../../apps/expo/src/theme/morning.ts) workspace. A shared review shows the exact revision and comments. Keep private prompts and provider credentials out of it.

Defer a custom IDE, simultaneous control of a single agent, native push notifications, staging and production. The Finanzen walkthrough belongs to a later member experience. Keep manual pull requests available to contributors who prefer local tools.
