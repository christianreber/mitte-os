# Backup and recovery

[Production and staging](../README.md) share accounts, database and private storage. A failure can affect both services. Production writes one daily snapshot to a dedicated private S3 bucket in Frankfurt, separate from Supabase, calendar mail and malware scans.

**Only recovery administrators may read exports.** They include private meetings, applications and direct messages. Keep copies off Git, public storage and chat. Changes since the last successful run can be lost. Arrange a verified snapshot before critical work.

## Coverage

| Included | Recovery details |
| --- | --- |
| Accounts and workspace | Account mappings, profiles and optional contacts, projects, teams, tasks, discussions with polls and votes, decisions, messages, feedback and document revisions. |
| Attachments | Images including current profile photos, PDFs, Markdown files and videos. [Supabase database backups](https://supabase.com/docs/guides/platform/backups) alone omit the files. |
| Meetings | `mitte.termin` covers both services, invitees, proposals, responses, attendance and pending mail. The `live` flag is true for production, false or absent for staging. |
| Moderation and consent | From migration 010, `mitte.meldung` includes cases and temporarily hidden originals, including reported profile photos. `konto.teilnahme` holds consent records and pending withdrawals. |
| Chat | From migration 013, reactions in `mitte.reaktion` and reply references in `eintrag.antwort_auf`. |
| Applications | Applications and their history. Deleted applications persist in earlier snapshots until expiry. |
| Notifications | Restore blocks pending rows in `mitte.hinweis`. Check [calendar mail](#calendar-mail) separately. |

The next successful daily backup removes cases decided more than six months ago from the database. Keep older snapshots protected until expiry. Reconcile later reports, decisions and withdrawals before reopening. Pre-010 snapshots lack cases and consent. Leave uncertain content blocked and [involve administrators](content-protection.md).

### Exclusions

- **Authentication.** No passwords, second factors, [passkeys](passkeys.md), one-time codes, sessions, invitation links or MCP grants. Verify identity before replacing lost sign-in mappings and second factors. Members must reconnect AI apps and set up passkeys again.
- **Temporary data.** No presence, typing indicators, admission requests, direct call sessions, conference audio, video or chat, short-lived AI application drafts, original calendar reply emails or [scan copies](virus-scan.md). Missed calls remain in messages. Processed calendar responses remain in meetings.
- **[Recordings](staging.md#recordings).** Neither videos nor `mitte.aufnahme` mappings are included. Completed files stay in a private bucket until deletion. Keep access blocked until you reconcile remaining files with available records. Obtain approval before removing orphans. MITTE cannot control downloaded copies.
- **Operations.** Store configuration and credentials in the approved password manager. Source code lives in the two Git repositories. Exports exclude operational logs, mailboxes and public traffic statistics.

## Storage and monitoring

Configure a private, versioned S3 bucket in Frankfurt. Require transport and server-side encryption. Expire objects after 30 days, noncurrent versions after one more day and incomplete uploads after one day. S3 deletes asynchronously. Grant only [conditional creation](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes-enforce.html) under `mitte/*` to the service. Deny reads and deletes. Test the separate emergency reader regularly.

Set `MITTE_SICHERUNG_SPEICHER`, `MITTE_SICHERUNG_ID` and `MITTE_SICHERUNG_SCHLUESSEL` on the production Render service. See [schema](../apps/staging/schema.sql) and [roles](../apps/staging/access-rights.sql).

| Check | Expected result |
| --- | --- |
| [Backup service](../apps/staging/backup.mjs) at startup and every 30 minutes | A database lock and reservation allow one successful run per Berlin calendar day. Under `mitte/YYYY-MM-DD/<uuid>/`, upload each file under `dateien/`, then `stand.json.gz`. S3 confirms SHA-256 for each write. Only then does the `mitte.sicherung` row commit. Missing files produce `unvollstaendig.json.gz` and a failed run. Ignore partial folders. Failure releases the reservation for retry. |
| [Daily check](../.github/workflows/backup.yml) at 03:17 and 09:17 UTC | [Today's status](https://mitte.de/gesundheit/sicherung) returns `Gesichert` without exposing data. The request can wake a sleeping service. |
| [Operations check](../.github/workflows/operations.yml) twice per hour | The site and database respond and the last complete backup is less than 36 hours old. |
| [Monthly rehearsal](../.github/workflows/recovery.yml) on the first day of the month | Synthetic data covers missing attachments, corruption and blocked notifications. It cannot verify the actual contents of S3. |

Enable GitHub Actions failure notifications and confirm receipt. Schedules may slip. On failure check Actions, Render logs for `Datensicherung fehlgeschlagen`, database access, private storage and S3 write permissions. After resolving the issue, restart the service to retry and recheck today's status.

## Restore rehearsal and incident response

1. In an incident, stop writes and email on both services. Preserve the current state for investigation. Select the last intact snapshot before the failure.
2. With the emergency reader, download the complete snapshot folder including `dateien/` and `stand.json.gz` to an encrypted machine accessible only to recovery administrators. Start isolated local PostgreSQL on a Unix socket without network access.
3. From the repository root, run `npm ci` and then the [rehearsal](../apps/staging/restore.mjs) with the actual socket path, port and snapshot folder.

   ```sh
   MITTE_TEST_SOCKET=/path/to/socket MITTE_TEST_PORT=5432 npm run backup:verify -- /path/to/snapshot
   ```

   The rehearsal creates a fresh `mitte_probe_*` database and a private folder under `daten/`. It verifies file checksums and disables imported accounts. It sends no email. Stop and investigate errors. Local copies can persist after failure. For automated checks without manual inspection, append `--aufraeumen` to remove the test database and output even on error. Remove the downloaded source separately after documenting results.

4. Compare account, entry and file counts. Check two article revisions, a poll and its votes, an application and its history, an image, a PDF and a video. Verify meetings separately for both services. The summary omits meeting and application counts. Missing lists in older snapshots import as empty. Investigate discrepancies and, if needed, test an earlier snapshot in another empty environment.

### Reapply account deletions

Re-delete accounts [removed](permissions.md#delete-your-account) after the snapshot. The previous database records their IDs in `mitte.protokoll` under `konto-geloescht`. This log is outside the export. If the database is lost, check later snapshots for `mitte.konto.mail` starting with `geloescht:` or `loeschung-offen:`.

<a id="kalenderpost-vor-dem-wiederanlauf-prüfen"></a>

### Calendar mail

**Keep both mail services disabled.** The import leaves [meeting mail jobs](../apps/staging/event-mail.mjs) intact. Invitations, cancellations and organizer updates may already have gone out. In the local rehearsal database count meetings without exposing addresses.

```sql
SELECT CASE WHEN inhalt->>'live' = 'true' THEN 'mitte.de' ELSE 'Staging' END AS service,
       count(*) AS meetings,
       count(*) FILTER (WHERE inhalt ? 'post') AS with_delivery,
       count(*) FILTER (WHERE inhalt ? 'statusAb') AS with_status_update
FROM mitte.termin
GROUP BY 1
ORDER BY 1;
```

A meeting can count in both columns and have multiple recipients. A service with no meetings has no row. Compare pending work with the last known delivery state, hold uncertain or completed jobs and record the result for both services.

### Reopen services

1. After approval, transfer the verified snapshot to a fresh environment and restore files under their original private paths. The local rehearsal never overwrites the active service.
2. Verify each sign-in mapping and restore only the original account status. Old sessions and codes remain invalid. Check sign-in, private file access and meeting isolation. Switch both services, then enable email last.
3. Record time, duration and outcome. Securely remove temporary copies. Rehearse monthly and after schema changes.

## Existing images (MIT-63)

After a successful rehearsal, use [image inventory](../apps/staging/image-inventory.mjs) with the unpacked snapshot and temporary maintenance access. A dry run compares current images, excluding profile photos, PDFs and videos. The verified backup must be less than 36 hours old. Missing images, changed references or checksum mismatches stop replacement. Wait for a current backup and repeat. `abweichend` counts changed bytes after re-encoding and cannot establish the presence of personal metadata.

Replacement needs separate approval for the exact snapshot date. The tool rechecks originals and verifies the new copy by reading it back. Only an unchanged reference may switch before removal of the active original. Older backups remain until expiry.
