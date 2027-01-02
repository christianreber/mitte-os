# MITTE OS release checklist

Follow the [contribution and release process](../CONTRIBUTING.md#release-process). Keep the README, member help, website and changelog consistent with shipped features. Test web sign-in and both MCP access methods separately. Use isolated synthetic data for writes, delivery and restore tests.

For major access or volume changes, run `node --test tests/load-test.mjs` with [local PostgreSQL](local-test.md) and `MITTE_TEST_SOCKET`. The test uses 500 members and 1,000 discussions, with 50 requests per comparison and five concurrent requests. Expect complete results, no other users' private messages and a 95th percentile below one second. Stop after 60 seconds or the first invalid result. This excludes browser, network and production latency.

<a id="staging-und-gemeinsamer-datenbestand"></a>

## Shared data

**Staging uses real production accounts, projects, files and mail.** Use reviewed PRs and passing required checks for both branches. Rehearse only approved flows. Check [staging email](staging.md#staging-email) before and after the release without sending messages.

### Migration approval

Service startup never applies [schema migrations](../apps/staging/migrations/). Use [local tests](../tests/transition.staging.mjs) to check empty and existing databases, repeated runs, order and checksums. Keep released SQL unchanged. [The runner](../apps/staging/migrations.mjs) maps renamed files to the original database records.

1. Reconcile a [verified backup](data-backup.md) with authentication and private storage. Document compatibility and recovery. Obtain **separate approval for the exact pending files and rollback plan** before any shared database change. Merging a PR grants no database permission.
2. Use the [GitHub workflow](#github-migrations) or a separate, temporary maintenance connection. For local maintenance only, set `MITTE_WARTUNG_DATENBANK`, `MITTE_STAGING_PROJEKT` and the service CA if applicable. Never pass credentials as arguments. Run `node apps/staging/maintenance.mjs` to list pending files.
3. For an approved local change, set `MITTE_FREIGABE` to every pending filename in order, comma-separated without spaces, and `MITTE_SICHERUNG_TAG` to the verified backup date. Run `node apps/staging/maintenance.mjs --anwenden`. The tool requires a backup less than 36 hours old and applies all changes in one transaction. Failure rolls back the transaction.

<a id="migration-über-github-freigeben"></a>

### GitHub migrations

The [manual workflow](../.github/workflows/migration.yml) runs only on `main`. In **Settings → Environments**, restrict `datenbank` to `main`, require a reviewer and disable administrator bypass. Without a reviewer the write job can start immediately. GitHub cannot distinguish people and automation sharing one account. For independent review, use a second account and enable **Prevent self-review**. AI agents must never approve their own deployments.

| Environment setting | Value |
| --- | --- |
| Secret `MITTE_WARTUNG_TOKEN` | [Expiring Supabase token](https://supabase.com/docs/guides/platform/personal-access-tokens) restricted to this project and **Database → Database permissions → Read and write**. |
| Secrets `MITTE_STAGING_PROJEKT` and optional `MITTE_STAGING_CA` | Project ID and the root certificate used by the service. |
| Variable `MITTE_WARTUNG_POOLER` | Hostname only from **Connect → Session pooler**. Port 5432 is fixed. Omit the URL and password. |

After approval, GitHub requests a [short-lived login](https://supabase.com/docs/reference/api/v1-create-login-role) and assumes the [table owner role](https://supabase.com/docs/guides/database/postgres/roles) `postgres`. This grants broad database access. Keep the token exclusively in the protected environment. The service password stays unchanged. Failure of the experimental login endpoint stops the job.

**Read-only verification.** Before first use and after each rotation, leave both workflow inputs blank. Have the reviewer approve the read-only run. It checks checksums and lists pending files without applying them. `Ausstehende Migrationen []` means the database is current. Replace the token with the same permissions before expiry. Revoke the old token only after a successful read test.

**Apply changes.**

1. In [Actions](https://github.com/christianreber/mitte-os/actions/workflows/migration.yml) provide the 40-character commit SHA and exact ordered file list. The commit must belong to a branch in this repository and have passed the database check. A topic branch can qualify before staging.
2. Read the SQL preview and checksums. The preview job has no database access. Only the listed SQL comes from the chosen commit. Tooling comes from `main`.
3. Review the SQL, commit and rollback plan before **Review deployments**. The second job requires today's completed backup in Berlin time and the exact database state. If the backup is pending just after midnight, retry later. After application, expect `Verbleibende Migrationen []`.

### Compatibility by migration

Retain additive columns and tables on rollback. Restore a compatible service first. Verify [restoration](../tests/backup.staging.mjs) with synthetic data, including original account assignments, poll votes, meetings and reports.

| Migration | Required checks and rollback constraints |
| --- | --- |
| 001–002 | Account references and mail scheduling. Check message access, teams, mentions, votes and outbox. Older code retains its fields. |
| [003](../apps/staging/migrations/003_name_change.sql) | Reused names (MIT-62). Revisions force old windows to reload. Existing assignments, authors and AI permissions stay intact. Verify reassignment locally and avoid assigning reused names until both services are current, including after rollback. |
| [004](../apps/staging/migrations/004_polls.sql) | Check [concurrent votes](../tests/polls.staging.mjs), chat membership and [MCP grants](../tests/mcp-access.staging.mjs). Only new grants may enable polls or release editing. Private polls also require messages. AI apps cannot vote. Older clients omit polls and preserve votes. |
| [005](../apps/staging/migrations/005_events.sql) | Private meetings, attendance and calendar revisions. Service access only. Older apps ignore the table. Check [guest changes, invitations, cancellations and admission](local-test.md#ballots-scheduling-and-video), [calendar replies](staging.md#calendar-replies) and [event tests](../tests/events.staging.mjs). Only the organizer receives the full guest list. Confirm production backup coverage. |
| [006](../apps/staging/migrations/006_application_draft.sql) | Temporary application drafts. Check [personal confirmation and revocation](staging.md#ai-application-drafts). |
| [007](../apps/staging/migrations/007_deleted_comments.sql) | Deleted comment numbers. Apply before enabling deletion. Older apps keep the placeholder. |
| [008](../apps/staging/migrations/008_mcp_account.sql) | Apply **before staging**. Updated services require these fields. Existing grants retain scope, expiry and session binding. Account-based duration requires renewed consent. After rollback, reconnect newly authorized apps. |
| [009](../apps/staging/migrations/009_recordings.sql) | Apply before provisioning [recording storage](staging.md#recordings). Only the service can access the table. Without storage credentials the service can run without it. [Test consent, access and deletion](../tests/recording.staging.mjs). Older services ignore deletions. Reconcile pending work before rollback and after restart. Never expire finished recordings automatically. |
| [010](../apps/staging/migrations/010_reports.sql) | Protected reports and optional `konto.teilnahme`. Never backfill consent. See the checks below. |
| [011](../apps/staging/migrations/011_mobile.sql) and [012](../apps/staging/migrations/012_mobile_operations.sql) | Apply both in order before enabling [iPhone access](iphone-access.md). They add device authorizations and repeated-write detection. |
| [013](../apps/staging/migrations/013_chat.sql) | Adds `eintrag.antwort_auf` and `mitte.reaktion` for chat replies and reactions. Existing data stays unchanged and only the service gets access. Without it, the updated service keeps working and hides replies, reactions and typing. On rollback keep the column and table. Older services show replies as normal messages but do not remove a person's reactions when that account is deleted. Check access, rollback and deletion with [synthetic data](../tests/chat.staging.mjs). |

### Consent and reports

Review [legal prerequisites](content-protection.md#before-release), the approved website revision in `sources/mitte.de`, [privacy notice](https://mitte.de/datenschutz/#meinungen), [participation rules](https://mitte.de/teilnahme/#zugang) and [service version](../apps/staging/consent.mjs). Publish the terms before registration. Coordinate both services, website and backup.

- **MIT-154, 30 December 2026 review draft.** Workspace consent supersedes the MIT-149 per-action prompt. Migration 010 suffices. Locally test both missing checkboxes and both confirmations. Missing consent, the 29 December version or withdrawal must block workspace data while preserving account security, sign-out and deletion. Current consent should allow a post and vote without another prompt.
- Save drafts before reload. Withdraw in a second window and check the pending review. Test both interfaces, desktop, both MCP methods and mobile. Protected reads and writes must return HTTP 412 without current consent, even after earlier individual approval. Reconcile decisions, withdrawals and open reviews before rollback. The 29 December service lacks this gate. Keep affected access blocked until corrected.
- **MIT-145.** Use three local accounts to test comment links, multiple cases, report times, names and reasons. Links must never open private conversations. Block new reports while an older service can bypass media checks or overwrite hidden data. Staging requires a session-free HEAD to `https://mitte.de/gesundheit` returning HTTP 200 and `X-Mitte-Meldeschutz: aktiv`. If problems arise after a report, restrict access and fix forward. An older version cannot protect open cases.

### Media and presence

Check private storage for `application/pdf` and `text/markdown` before startup if auto-setup is off. Configure [malware scanning](virus-scan.md) independently and test with synthetic files. Review AWS processing without opt-out and visible-by-default presence, which is per process. No new table is needed for local media and presence.

Verify [meeting services](staging.md#meetings-and-video) separately. The website Worker may enable camera, microphone and screen sharing only on the served room page. Existing private meeting records support hiding and separating meetings.

<a id="weblinks-für-die-desktop-apps"></a>

## Desktop web links

Signed [Mac](../apps/macos/README.md) and [Windows](../apps/windows/README.md) packages support MIT-133 links from 0.2.0.5. Run `npm test`, `npm run test:app` and `node tests/video-events.cjs` in `apps/desktop` to simulate OS events locally without changing associations.

1. Check `/os/im-browser/konferenz/<id>` opens only that room after sign-in and admission. Separate call windows require MIT-132. With an expired session a calendar link must return to the original room. Only explicit browser choice or confirmed load failure opens a browser.
2. Verify each package. Bundle the [association Worker](../apps/macos/association.mjs) with [web targets](../apps/desktop/web-targets.mjs). Route only [Apple](https://mitte.de/.well-known/apple-app-site-association) and [Windows](https://mitte.de/.well-known/windows-app-web-link) association paths. Preserve the Apple identifier and passkeys. Set `MITTE_WINDOWS_PAKETFAMILIE` from the verified test install. Both endpoints must serve JSON without redirects or sign-in.
3. Check article history and revisions open in-app. Application lists, details and MCP confirmation links stay in the browser. Order Apple exceptions before profile matches and use Windows `excludePaths`.
4. Once OS caches refresh, test running and closed apps with synthetic accounts. Open comment links from email and meetings and rooms from calendars. Check second factor, denial, browser choice and uninstall. Source app and OS preferences may favor the browser. Address-bar tests alone are insufficient.
5. On failure restore prior associations and halt distribution. Retain the passkey association and browser fallback for installed clients. Update “Infrastruktur von MITTE” and public guidance only after checking shipped packages.

<a id="veröffentlichung"></a>

## Release

- Start [Run workflow on main](https://github.com/christianreber/mitte-os/actions/workflows/checks.yml). After a successful full run, use authenticated GitHub CLI in the matching clean checkout with all release tags. Run `node .github/check-scope.mjs --freigabe` and record the result URL. Release only this revision within 24 hours. Recheck after changes or failures.
- Update the [website](https://github.com/christianreber/mitte.de) first. It forwards email verification for application photos. Serve HTML and scripts from one revision.
- Set a distinct random `MITTE_WEITERLEITUNG` of at least 32 characters per environment, first in Cloudflare secrets and then on the corresponding Render service. Never log it. Keep only the minimal `/gesundheit` probe directly accessible. Check sign-in, MCP discovery and protected pages on both public domains. Use response reference numbers for diagnosis. Roll back the receiving app before the forwarding layer.
- Merge to `main` only with explicit production approval. Review Render blueprint changes separately. Check service IDs and routes before renaming anything. Abort any plan that replaces services.
