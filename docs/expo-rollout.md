# Proposed Expo rollout

The first release should let members finish familiar work with the same permissions, deep links, wording and data. Discuss visual changes in a separate review with matching screenshots of the same fictional account. Preserve the current desktop and web experience until the replacement has been tested.

## What changes today

At the initial review of #128, both branches contained the same twelve SQL migrations and the same schema and grants aside from comments and whitespace. Most server file changes were English renames. The new client still uses the shared workspace and personal state endpoints. That comparison does not establish behavioral parity.

[The service](../apps/staging/expo-web.mjs) selects the Expo web export with `MITTE_WEB=expo`. [The route map](../apps/expo/src/domain/routes.ts) translates supported links in both directions. The desktop shells retain the classic client for notifications, badges and calls. Pages outside the map use the classic interface even during an Expo rollout.

## Review one complete workflow at a time

| Order | Member goal | What to check before enabling it |
| --- | --- | --- |
| 1 | Find a project and update work | Follow an old project link, search, open details, create and edit, assign a task or start a discussion, then return to the same project. Verify team and lead permissions. Preserve releases, icons and attachments. |
| 2 | Get up to date and respond | Match the inbox, read state, task filters, introductions, mentions and discussion links to the classic UI. Check simultaneous changes in two sessions. |
| 3 | Participate in a decision | Complete the poll and decision workflow, including results, visibility, eligibility and links back to a project. |
| 4 | Organize and attend meetings | Test dates, time zones, links, camera and microphone permissions, video and recordings on physical devices. Use synthetic recordings. |
| 5 | Review applications and manage membership | Preserve visibility of private notes, explicit confirmation before sending, revoke access and test restricted views. Verify team membership, profile and security actions. |
| 6 | Access knowledge and finish desktop integration | Preserve library links, keyboard shortcuts, focus, badges, notifications, calls and deep links after relaunch. |

Some advanced actions can temporarily open a labeled classic web view. Count and review each transition before declaring a workflow complete. The project editor still delegates symbols, attachments and reporting to existing web tools. The poll and decision indexes, events, teams, library and security settings also still have classic links.

## Release rehearsal

1. Compare both clients on isolated data. Check narrow and wide layouts, keyboard navigation, validation, expired sessions, interrupted saves, concurrent edits and recovery. Confirm deep links from the older client and test the rollback direction.
2. Keep API and schema changes independent from UI work. If a capability is missing, introduce a backwards-compatible server change and contract tests first. Maintain compatibility with installed clients.
3. Build the candidate once for a staging rehearsal. Staging uses real data. Use read-only checks there, never simulated mail sends or destructive tests. Check the deployed revision, configuration, permissions, service health and rollback. Ensure production jobs have one owner.
4. Release only with approval. Keep the classic export available until parity is established. To roll back the web client, disable `MITTE_WEB=expo` and restart the regular service. Verify classic links and previously saved edits. Test mobile and desktop rollbacks separately.
