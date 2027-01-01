# Legacy iPhone data API

[OpenAPI](api/ios-v1.yaml) · [Access and minimum build](iphone-access.md) · [Server](../apps/staging/mobile-data.mjs) · [Three-account tests](../tests/mobile-data.staging.mjs)

## Access and visibility

All paths below start with `/api/v1/`. Data requests require a device Bearer token and `X-Mitte-Build`. The server checks the minimum before serving content. Mobile authorization leaves both local and web MCP grants unchanged.

| Response | Client action |
| --- | --- |
| `401` | Refresh or sign in again. |
| `403 APP_UPDATE_REQUIRED` | Hide workspace content until updated. |
| `412 CONSENT_REQUIRED` (MIT-154) | Obtain [current consent](content-protection.md#teilnahme-und-widerruf) on the web. Device management remains available. Device authorization and previous per-post confirmation do not satisfy workspace consent. |

- `me` returns ID, name, admin role and actions. The server rechecks roles for each write. `home` shows open assignments, the next visible fixed meeting, open polls, notices and unread message count.
- `tasks`, `discussions`, `polls`, `projects`, `teams`, `decisions` and `documents` share web records. Task filters `mine=1` and `hilfe=1` include only open or ongoing tasks. Documents show the latest revision. `members` exposes active profiles, optional photo IDs and instance-local presence. Email and contact fields stay private.
- `messages`, `media/{id}` and `search` enforce account visibility for chats, files and snippets. Deleted comments retain their positions. Their text disappears from search too.
- `events` and `events/{id}/calendar` require an invitation. Calendar exports omit attendee addresses. `calls` and `calls/{id}` show only personal calls without room credentials.
- Lists return `eintraege` and an optional `cursor`. Reuse the same filters and reload on invalid cursors. The default page size is 30, maximum 100. New activity can reorder lists.

## Writes and retries

For tasks, discussions and messages use a UUID `Idempotency-Key` per intended change. Retry identical requests with the original key after connection loss. The server commits `id` and `fassung` receipts atomically with the change, deduplicating concurrent requests per account. Receipts store checksums only and can be pruned on writes after seven days. Check the actual state before retrying then.

Changing a request under the same key returns `409`. Existing tasks, questions and messages require the latest `fassung` except for personal discussion settings. On conflict reload, reconfirm the intended change and use a new key for a changed command. Polls and meetings have separate conflict checks.

| Method and path | Behavior |
| --- | --- |
| `PUT home/read` | Acknowledge a personal notice using a string `id`. Repeats return 204. Unknown or other accounts' notices return 404. |
| `POST tasks`, `PUT tasks/{id}` | Create or patch fields. The server assigns the number. The release must belong to the project. |
| `PUT tasks/{id}/status`, `POST tasks/{id}/comments` | Set status or comment. **In Arbeit** requires an active assignee. |
| `POST discussions`, `POST discussions/{id}/replies` | Create a question with an optional poll or reply before closure. `antwortAuf` starts at 1. |
| `PUT discussions/{id}/vote` | Set or clear a personal vote. Index 0 is the opening post. |
| `PUT discussions/{id}/preferences` | Bookmark, subscribe or advance read state without changing the post revision. |
| `POST messages`, `PUT messages/{id}/read` | Send to active members or acknowledge an incoming message. Group read state is per account. |
| `PUT polls/{id}` | Compare prior choices in `vorher`. Options start at 0. Only named polls show active voter names. Voting ends at deadline or closure. |
| `POST events` | Create a fixed meeting or time proposals with guests. Retry with the same `vorgang` UUID. A changed plan under that UUID or cancelled event returns 409. Read back via `GET events/{vorgang}`. No extra invitation is sent. |
| `PUT events/{id}` | Use `antwort` for availability and `teilnahme` for attendance. Organizers can use `festlegen` or `absagen`. The server checks version, prior reply and the attendance sequence. |
| `POST events/{id}/join` | Short-lived LiveKit access requires the admission window and any required consent to an active recording. |
| `POST calls`, `POST calls/{id}/join`, `POST calls/{id}/end` | Start, join as a participant or end a direct call. Check state before retrying calls or joins. |

`GET polls` lists discussions with a poll in the opening post. Tasks, comments, replies and messages may carry titled polls. Attach at creation or add once to an existing task. Existing definitions are immutable. For `GET` and `PUT polls/{id}` use `bereich=fragen` (default), `aufgaben` or `nachrichten`. `nr=0` means the main entry. Comments and replies start at 1, e.g. `polls/{id}?bereich=aufgaben&nr=2`. Messages allow only 0. Neither poll nor results are visible outside the conversation or after comment deletion.

Submit files with the post. Format, size and malware checks run before saving. Rejection or scanner failure leaves neither post nor receipt.

<a id="freigabe-und-rückfall"></a>

## Release and rollback

[011](../apps/staging/migrations/011_mobile.sql) adds device authorization and [012](../apps/staging/migrations/012_mobile_operations.sql) adds receipts with row-level security. Both preserve existing records. Shared database changes require [separate approval, verified backup and recovery](approval.md). Staging contains live data and must not be used for iPhone testing.

On rollback disable mobile routes, retain the tables and run the previous service with the extended schema. Only use versions with [active reporting protections](content-protection.md#vor-einer-freigabe). The old service can read and write records but lacks the iPhone API. Recheck minimum build and device sessions before reactivation.

### Verify locally

Use [isolated PostgreSQL](../CONTRIBUTING.md#local-testing). Each scenario gets its own database. The transition test checks upgrades, reapplication and checksums. The [rollback test](../tests/iphone-fallback.mjs) uses a pinned historical revision including its original German paths. The API creates a task, the old service sets **In Arbeit**, the API completes it and the old service reads revision 3.

```sh
node --test tests/mobile-data.staging.mjs tests/transition.staging.mjs tests/account-deletion.staging.mjs
previous=$(mktemp -d)
git archive 53412e02d01e9949c1f96d55f8f9f227ea737def apps/api apps/staging apps/web apps/desktop/medien | tar -xf - -C "$previous"
ln -s "$PWD/node_modules" "$previous/node_modules"
node tests/iphone-fallback.mjs "$previous"
```

The [browser test](../tests/iphone-browser.mjs) compares HTTP behavior with the web UI. Local video tests check credentials and denial for a third account. Verify audio, video and interruptions separately on two devices.
