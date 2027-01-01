# Expo workspace rollout

The Expo workspace reuses the service, database, authentication and permissions. The [route table](../apps/expo/src/domain/routes.ts) translates German links in both directions. The web service still selects a client using its existing configuration. Browsers on Dev follow normal links out of the classic client so the service can choose Expo again. The desktop shells retain the classic client for system integration.

## Test each workflow

Use the [local test service](../apps/expo/README.md#entwickeln) and run `npm run test:expo` after rebuilding the export. The browser checks run with an isolated PostgreSQL database and synthetic accounts. Mail stays in memory. In particular, use a synthetic administrator for the positive application tests. Normal Dev sign-in creates a member without administrative rights.

| Phase | Review | Relevant checks |
| --- | --- | --- |
| 0 | Existing links, desktop fallback, keyboard, previous addresses and private form state | `tests/expo-web.test.mjs`, `apps/expo/tests/workspace.test.ts` |
| 1 | Open a project, organize a team, plan releases and change an assigned task | `tests/expo-planning.mjs` |
| 2 | Open an inbox item, search, write an introduction and reply in two windows | `tests/expo-browser.mjs`, `tests/expo-participation.mjs` |
| 3 | Review an application and confirm a separate invitation. Verify denial for ordinary members | `tests/expo-community.mjs` |
| 4 | Create and vote in a poll, record a decision and reopen a discussion | `tests/expo-participation.mjs` |
| 5 | Schedule, attend, reschedule or cancel. Play a synthetic recording and check the meeting handoff | `tests/expo-community.mjs` |
| 6 | Check document history and conflicts, feedback permissions, profile changes and account links | `tests/expo-workspace.mjs` |
| 7 | Export for web, iOS and Android. Rehearse on actual hardware before replacing a platform client | `.github/workflows/expo.yml` |

## Remaining release checks

- Confirm the new visual designs on narrow, wide and resizable windows. Recheck keyboard focus and layout after resizing during editing.
- Exercise the native photo picker and notifications on devices with an isolated test server. A successful JavaScript export does not exercise OS permissions, hardware or signing.
- Verify microphones, cameras, audio routing, joining and recording playback with an isolated conference provider. The browser test uses a local media fixture. Native playback uses the signed-in browser.
- Keep the existing credential, recovery, account administration and conference tools. Dev does not mirror production roles. The Dev gateway can lose query parameters on sign-in, so test authenticated deep links separately.
- Check desktop badges, calls, notifications, app updates and draft restoration in each desktop shell before switching the desktop client. Production data, delivery and permissions stay outside synthetic tests.

## Release rehearsal

1. Compare both clients on isolated data. Check narrow and wide layouts, keyboard navigation, validation, expired sessions, interrupted saves, concurrent edits and recovery. Confirm deep links from the older client and test the rollback direction.
2. Keep API and schema changes independent from UI work. If a capability is missing, introduce a backwards-compatible server change and contract tests first. Maintain compatibility with installed clients.
3. Build the candidate once for a staging rehearsal. Staging uses real data. Use read-only checks there, never simulated mail sends or destructive tests. Check the deployed revision, configuration, permissions, service health and rollback. Ensure production jobs have one owner.
4. Release only with approval. Keep the classic export available until parity is established. To roll back the web client, disable `MITTE_WEB=expo` and restart the regular service. Verify classic links and previously saved edits. Test mobile and desktop rollbacks separately.
