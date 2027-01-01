# Local SQLite service

Run `npm start` from the repository root after [setup](../../README.md#start-developing). [The launcher](start.mjs) binds to `127.0.0.1:4322` and stores the workspace under `daten/mitte.sqlite`. Use only fictional accounts. The first account is the local administrator. The shared document can expose private messages and the [service](service.mjs) enforces only some per-record permissions. Never expose it on a network. Use [isolated PostgreSQL](../../docs/local-test.md) to test permissions.

| Request | Behavior |
| --- | --- |
| `GET /api/stand` | Read the workspace version and data. A matching `?seit=12` returns 204. |
| `PUT /api/stand` | Save text and images atomically. A stale version returns 409 and preserves stored data. |
| `GET /api/bilder/{kennung}` | Read an image by its stable ID across article versions. |
| `GET /api/sitzung` | Return the account number or zero for guests. Only the current account receives its email. |
| `PUT /api/profil` | Check previous field values, preserve omitted fields and validate [contact data](contact.mjs) with the same rules as staging. |

[Accounts](accounts.mjs) and sessions are separate from workspace data. Registration and sign-in create a session. `POST /abmelden` ends it. The service stores salted scrypt password hashes and uses an `HttpOnly`, `SameSite=Strict` cookie with a [31-day session lifetime](session.mjs).
