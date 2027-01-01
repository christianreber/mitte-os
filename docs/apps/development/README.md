# Entwicklung

**Product brief · Design review · No implementation yet**

Entwicklung is the first planned app inside [MITTE OS](../../../README.md). Two people should be able to turn an idea into a working change, try it together and decide whether it solves the original problem. Both use their existing MITTE accounts. Neither needs a local development environment, a GitHub login or a personal AI subscription.

[Architecture and OpenCode integration](architecture.md) · [Expo workspace](../../../apps/expo/README.md) · [Permissions](../../permissions.md)

## Why build it

A person who notices a problem often knows exactly how to reproduce it. Today that knowledge can get lost between a discussion, a private AI session, a pull request and a release. Keep one shared order from the original question through a testable result and a reasoned decision. Let the person who raised the issue see what changed.

Start with MITTE OS itself. Later, the same workflow should support new apps such as Finanzen. A curated catalog can expose reviewed modules with explicit permissions, beta access and version history. Shared identity, navigation, search, design and accessibility should carry across apps.

## Agreed direction

- Build the member experience in the existing Expo client. MITTE owns the order, access, history, evidence, budget and approvals.
- Start with explicitly enabled engineers. Expand proposals, trials and feedback to more members later. Grant each permission separately.
- After human authorization, an agent may edit, test and correct changes within a defined scope, time limit and budget. People can stop it and take over.
- Keep the coding agent, model and machine independently replaceable. OpenCode is the first proposed coding agent.
- Require distinct human decisions for sharing a draft, commissioning work, accepting a version and releasing it. A mention, team label, task status or vote count cannot authorize a run.

## A review we can walk through

Use the following fictional Finanzen example to agree on the experience. It illustrates the future workflow. The first implementation milestone uses a smaller simulation.

> @Mitte, wenn ich von Q1 auf Q2 wechsle, ändert sich der Betrag. Die Erklärung bleibt bei Q1.

| Moment | What the member sees | Decision |
| --- | --- | --- |
| 1 · Report | “In Entwicklung öffnen” on a readable task. A private draft shows the linked project, goal, selected context and acceptance criteria. | Edit or discard. Opening a link saves nothing. |
| 2 · Share | “Fassung 1 mit Max Beispiel teilen?” shows the exact text, source links and intended recipient. Private messages and discussions are excluded by default. | Kim selects “Jetzt teilen”. Max can review that version. |
| 3 · Commission | “Auftrag starten” shows the allowed repository, base revision, data sent to the model, cost ceiling and time limit. | An authorized engineer explicitly starts the run. |
| 4 · Try | Max changes Q1 to Q2 in the preview. The amount switches from “12.000 €” to “15.000 €”. The explanation still says Q1. | Max marks the sentence and chooses “Änderung anfordern”. The note stays attached to version 1. |
| 5 · Compare | “Fassung 2” shows the updated amount and explanation together. Version 1 and its objections remain available. | Max tests both directions and chooses “Fassung bestätigen”. Any new version needs fresh confirmation. |
| 6 · Close the loop | The order records who accepted which result. A separate release record can later link the deployed version to the original task. | A release owner decides when and where to publish. The reporter can follow the outcome. |

## Proposed interface

Keep the existing MITTE workspace and menu. Enter through **Entwicklung** or directly from a task. A direct link should reopen the same order and version after a fresh access check.

| Wide workspace | Main interaction |
| --- | --- |
| Existing MITTE sidebar | Current workspace destinations and the app entry |
| Order list and activity | Active orders, who changed what, pending decisions, run progress and “Stoppen” |
| Largest area | Interactive preview with version selector, “Vorher / Nachher” and the current acceptance criteria |
| Beside or below the result | Version-specific feedback, requests for changes and confirmation. Expand technical details for patch, tests and costs. |

On phones, open the preview first for a shared order. Use “Auftrag”, “Vorschau”, “Rückmeldungen” and “Verlauf” as individual views with a clear way back. Keep the current version and unsent text when resizing or switching views. Announce new versions without moving focus or attaching unfinished feedback to a different version.

Follow [Morgenlicht 06](../../../apps/expo/src/theme/morning.ts), [the shared menu](../../../apps/expo/src/components/navigation-menu.tsx) and [the existing layout](../../../apps/expo/src/components/navigation-layout.tsx). Use Geist, the existing controls and visible keyboard focus. Reserve the serif greeting for Home. Review at 1440 × 900, 1424 × 716, 900 × 632 and 402 × 874, matching the [Expo reference checks](../../../tests/expo-home.mjs).

## Design review before implementation

Start with three static screens, each in desktop and phone size. Use the same fictional task and people throughout. Include the following questions in a short two-person walkthrough.

1. **Privater Entwurf** — Can Kim say exactly who will see what, and which action starts spending money?
2. **Gemeinsame Vorschau** — Can Max reproduce the bug and mark the wrong sentence without reading a diff? Can Kim locate the objection and stop the run?
3. **Neue Fassung** — Can Max compare both results, recover an unfinished note and tell whether the change is accepted or already live?

Try the review with the preview as the default. Compare an activity-first view only if testers struggle to find the next decision. Capture where they hesitate, which labels they misread and whether they can finish without help. Agree on the entry point, default view and approval wording before coding.

## Delivery sequence

1. **Local proof.** A deterministic catalog filter with fictional apps. Version 1 filters by category. Version 2 adds name search. Label it “Simulation”. Two enabled test profiles can share, comment, switch versions and revoke access. A third is denied. Test concurrent edits, retries, reconnect, sign-in and classic fallback. No external model calls.
2. **First real change.** Run one approved repository through an isolated OpenCode worker. Show a usable preview, actual test evidence, a stop control and cost limits. Verify the boundaries before handling untrusted changes.
3. **Handoff.** Use the Finanzen case above. Change the model first, then the agent, preserving the approved context and work completed. Verify that a human can continue during an outage.
4. **Member pilot.** Compare against today's GitHub workflow with matched difficulty and equal model budgets. Swap roles in the second round. Aim for faster acceptance, no extra human review time, ten passing reference checks, honored limits and no repeated briefing. Stop on unauthorized access. Measure simple local interactions separately, targeting under 100 ms for at least 95 of 100 inputs.

Timing, providers, purchasing and public releases remain open. This branch records design decisions only.
