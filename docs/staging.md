# Staging and production operations

**[Staging](https://staging.mitte.de/) and [production](https://mitte.de/) share real accounts, content and files.** Staging can change read receipts, subscriptions and bookmarks, send real email and put posts in production digests. Rehearse only approved releases there. Use [local fixtures](local-test.md) or [isolated development](../preview/README.md) for experiments. Keep automated writes, deletions and delivery tests local.

[Deployment](#ci-and-deployment) · [Verification](#verification) · [Release checklist](approval.md) · [Recovery](data-backup.md) · [Architecture](../README.md)

## Services

| Site | Branch and Render service | Fixed origin behind Cloudflare |
| --- | --- | --- |
| mitte.de | `main` · `mitte-os-production` | `mitte-os-staging-4ghk.onrender.com` |
| staging.mitte.de | `staging` · `mitte-os-staging` | `mitte-os-test-4ghk.onrender.com` |

**`mitte-os-staging-4ghk.onrender.com` is production.** Render fixes an address when it creates a service. Renaming changes only the dashboard name, so both addresses keep their historical names.

Only production handles the shared outbox, recaps, scheduled account deletions and [daily backups](data-backup.md). Staging has [separate email credentials](#staging-email). The [staging Worker](../apps/staging/redirect.mjs) forwards only staging session cookies for `staging.mitte.de/*`. The banner says **Staging · Echte Daten**. Password changes and administration stay on mitte.de.

### Setup in Frankfurt

1. **Supabase.** Disable public signup. Enable password login and [authenticator codes](https://supabase.com/docs/guides/auth/auth-mfa/totp). For a new installation, apply the [schema](../apps/staging/schema.sql), then [access rights](../apps/staging/access-rights.sql) once as administrator. Give `mitte_staging` a random password and login access without schema modification rights. Production can provision the private `mitte-staging` bucket and enable MP4, MOV and WebM. Staging normally verifies the existing bucket. See the [Markdown exception](virus-scan.md#setup-in-frankfurt).
2. **Amazon SES.** Verify `updates@mitte.de` and check SES domain records in Cloudflare. Limit delivery to this sender and region. [Sandbox](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html) recipients also need verification. The [HTTPS API](https://docs.aws.amazon.com/ses/latest/APIReference-V2/API_SendEmail.html) avoids [Render's blocked mail ports](https://render.com/docs/free).
3. **Render.** Use the [blueprint](../render.yaml) on `main`. Both services use Node 24, `npm ci --omit=dev --ignore-scripts`, `npm run staging` and `/gesundheit` returning `Bereit`. Staging also [builds the Expo export](../apps/expo/README.md#auf-mittedeos-ausliefern) and sets `MITTE_WEB=expo`. Change its build command before the first Expo deployment and set the variable only after that build succeeds. Disable auto-deploy on both. Only staging sets `MITTE_BETRIEB=test`. A branch mismatch or production `MITTE_SES_*` or `MITTE_SICHERUNG_*` settings on staging stop startup.
4. **Before syncing.** Compare dashboard names, IDs, fixed origins and plans. Names in the blueprint and its `fromService` references match the dashboard. Until 26 December 2026 `mitte-os-staging` was the blueprint name of the production service. Confirm by service ID that a plan leaves the service behind mitte.de on `main` and its paid plan. Abort any plan that creates, replaces or deletes services. Review blueprint changes manually. Referenced settings update on sync. Check both services after rotation.
5. **Website.** [Render loads the pinned submodule](https://render.com/docs/git-provider). Run `git submodule update --init sources/mitte.de` locally. Serve only `sources/mitte.de/website/`. Staging shows bundled statistics and does not increment production counts. Pin approved public revisions through the normal branch process. Confirm **Anmelden** and **Bewerben** on the homepage and library when signed out, **Dashboard** and **Abmelden** when signed in, and the logo's return link.

Keep a single instance unless the in-memory state below is shared across instances. Free instances can take longer to answer after idle periods.

### Render settings

Keep credentials in protected service settings, outside Git, logs and test reports. Configure [forwarding](approval.md#release), [malware scanning](virus-scan.md), [meetings](#meetings-and-video) and [recordings](#recordings) separately.

| Variable | Value |
| --- | --- |
| `MITTE_STAGING_PROJEKT` | Shared Supabase project ID. |
| `MITTE_STAGING_DATENBANK` | PostgreSQL URL for that project's `postgres` database, direct or via session pooler on port 5432, without URL options. |
| `MITTE_STAGING_CA` | Optional project root certificate. Keep certificate verification enabled. |
| `MITTE_SUPABASE_PUBLIC`, `MITTE_SUPABASE_SECRET` | Both project keys stay server-side. |
| `MITTE_STAGING_VERWALTUNG` | Preselected first administrator email. Registration order is irrelevant. Production must allow delivery to it. |
| `MITTE_ANSCHRIFT` | Two-line public imprint address matching Cloudflare. |
| `MITTE_SES_ID`, `MITTE_SES_SCHLUESSEL` | Production SES credentials. |
| `MITTE_SES_TESTADRESSEN` | Comma-separated fallback recipients, including the administrator. |
| `MITTE_SES_MODUS` | `automatisch` checks production access and suppression lists every five minutes via `ses:GetAccount`. Otherwise the test list applies. |
| `MITTE_SICHERUNG_SPEICHER`, `MITTE_SICHERUNG_ID`, `MITTE_SICHERUNG_SCHLUESSEL` | Private production backup bucket and dedicated write access. |

<a id="automatische-prüfung-und-testversion"></a>

## CI and deployment

The [checks workflow](../.github/workflows/checks.yml) uses synthetic accounts and temporary PostgreSQL. [Scope selection](../.github/check-scope.mjs) includes additions, moves and deletions. The highest applicable level wins. New commits supersede earlier PR runs.

**During the Expo rewrite**, [Expo checks](../.github/workflows/expo.yml) run on PRs into `dev` that touch the client, the service, the preview, dependencies, tests or the workflow. They check types, lint, storage, native exports and the exported web client against an isolated database. Run the [relevant additional tests locally](../CONTRIBUTING.md#local-testing) for desktop and service changes. Each push to `dev` verifies the merged result before deployment.

The broader [promotion checks](../.github/workflows/checks.yml) still apply to `staging` and `main`. When restoring them on `dev`, remove the direct pull request trigger from the Expo workflow to avoid duplicate runs.

The shared route map, service, desktop, build configuration, dependencies and unknown files use the regular checks. An Expo change in a mixed PR still runs the Expo suite. These shortcuts never qualify as release evidence. Keep historical check names and proof labels in sync with GitHub rules and the migration workflow.

For release branches, the five required checks cover these levels. Desktop jobs can confirm the selected scope even when platform tests are unnecessary.

| Scope | Examples | Coverage |
| --- | --- | --- |
| Small | Known documentation, selected styles and icons | Application, security, database and Chrome |
| Standard | Selected web features and MCP logic | Also current desktop app and passkeys on Apple Silicon and Windows x64 |
| Full | Authentication, permissions, database, desktop, dependencies, checks and unknown paths | Also Intel Mac, Windows ARM64, previous desktop versions and Windows builds, installation and removal |

The run summary shows scope or links reused evidence. A staging push can reuse an internal PR's successful checks only for the matching merge parents. Promotion to `main` requires the successfully deployed staging revision for reuse. All five checks, scope, tree including website and desktop release tags must match. Evidence expires after 24 hours. Without matching evidence tests run again. Comparison errors require full checks.

Cache only npm downloads, Electron and PostgreSQL archives, keyed by platform, architecture and dependencies. Keep clean installs and download verification. Exclude credentials, test data and installed programs. Full checks also run nightly at 01:37 UTC, on manual dispatch and on version tags. Those runs do not deploy. Follow the [release checklist](approval.md#release) before an official release.

1. Store the [deploy hook](https://render.com/docs/deploy-hooks) for **mitte-os-staging** as the GitHub Actions secret `MITTE_STAGING_DEPLOY_HOOK`. If the service changes, update the expected service ID in the workflow. Only the staging deployment step receives this secret.
2. After successful checks GitHub compares the current staging branch with the tested SHA, deploys that revision and verifies [version](https://staging.mitte.de/gesundheit/version) and [health](https://staging.mitte.de/gesundheit) three times with pauses. Public contributor images are checked afterward. On failure compare the branch and latest Render deployment before retrying the failed job for the current revision.
3. Deploy production separately after explicit approval. Check the revision and sign-in on both domains. To measure rollout time, record the first staging PR run's creation time, each matching Render live timestamp, domain confirmation, approval wait, scope and cache hits separately.

### Verify published assets

From the exact released checkout, compare both URLs against their local equivalents. [Versioned CSS](../apps/staging/files.mjs) also versions font references. Check the commit IDs even when documentation is the only change. Run the comparison only when both services should serve that checkout.

```sh
node --input-type=module <<'JS'
import assert from 'node:assert/strict'
import {ui, staticFile} from './apps/staging/files.mjs'
const path = ui.match(/\/os\/base\.css\?v=[0-9a-f]+/)[0]
for (const domain of ['staging.mitte.de', 'mitte.de']) {
  for (const asset of [path, path.split('?')[0]]) {
    const url = new URL(asset, 'https://' + domain)
    const {inhalt: content} = await staticFile(url, {setHeader() {}})
    const response = await fetch(url, {signal: AbortSignal.timeout(15000)})
    assert.equal(response.status, 200, url.href)
    assert.ok(content.equals(Buffer.from(await response.arrayBuffer())), url.href)
    console.log(new Date().toISOString(), url.href, 'matched')
  }
}
JS
```


## Accounts and access

For existing installations use the [migration approval process](approval.md#migration-approval) before changing any shared schema, grants or policies. Preserve the existing role. Both services need the changes before rollout.

- **Invitations** require `eingeladen_von`, `einladungslink` and `linkcode`.
- **Applications** require `bewerbung`, `bewerbungsverlauf` and `antwortweg`. Publish the website revision in its own repository first. Enable the public link once the form works.
- **Devices and [passkeys](passkeys.md#deployment-and-rollback)** require the additions to `mitte.sitzung`, including `passkey_bis` and `passkey_abfrage`, and the `mitte.passkey` table with grants and policy. The service requires that table at startup. The device number is independent of the cookie. Only a coarse device description and last renewal are retained for the overview. Earlier versions tolerate these additions.

### Invitations

`/registrieren` leads to a core team application. The preapproved administrator starts at `/einladung`. Under **Mitglieder → Einladen**, members can preview the welcome email. **Einladung senden** allows registration and sends the email with a public sample image. Send only requested invitations and observe [delivery restrictions](#outbound-email).

Members can resend their own pending invitations after one minute. Existing or blocked accounts receive no repeat invitation. Responses conceal account status and other members' invitations. Only administrators can resend another member's invitation, approve an address without sending mail or block accounts.

**Personal links.** Members can copy their [invitation link](../apps/staging/invitation-link.mjs) in the same view. JavaScript removes the random fragment from the address bar and posts it to `/einladung`. Opening shows the inviter's name. Entering an address requests a code, subject to normal limits and 20 requests per link per instance in ten minutes.

The registration path used at account creation determines attribution, even with a pending email invitation or a forwarded link. Administrators can check it under **Mitglieder → Einladen** and **Zugänge**. Renewal or blocking the inviter invalidates the link and related confirmations. Backups retain attribution only.

### Sign-in and recovery

`GET /api/sitzung` checks menu state. Only `PUT /api/sitzung` renews a valid session after origin, profile ID, active account and expiry checks. [Database and cookie](../apps/api/session.mjs) both expire after 31 days, including passkey sessions. Sign-out, password changes and blocking revoke affected sessions. Expired sessions require sign-in. Pending second-factor checks live in memory for five minutes. Restart sign-in after service restart.

- Registration and password reset require a six-digit email code, valid for ten minutes and five attempts. A wrong code allows immediate correction. A replacement after one minute invalidates the old code. Mark inputs for [Safari](https://developer.apple.com/documentation/security/enabling-password-autofill-on-an-html-input-element) and exclude [1Password suggestions](https://www.1password.dev/web/compatible-website-design).
- Verification issues a single-use, operation-specific confirmation bound to a protected browser cookie for ten minutes. Show email and new password fields together only then. [Pwned Passwords](https://haveibeenpwned.com/API/v3#PwnedPasswords) receives only the first five hash characters. Check the padded response locally. Retry later on failure. Existing sign-ins remain available.
- New members provide a location and photo, optionally a contribution statement. Workspace members see these details. Store a square copy stripped of metadata. Preserve existing profiles. Registration leads to authenticator setup. Password changes require sign-in again. Allow correction of authenticator codes until five failures or five minutes.
- Blocking ends sessions. A password reset retains the second factor. Both remove all passkeys. Check alternative sign-in methods **before** a password change. Members can save recovery codes in **Sicherheit** and use one with their password if the authenticator is lost. Administrator recovery without a code requires approval from two other administrators.

<a id="bewerbungen"></a>

### Applications

**Bewerben** links to `/api/bewerben`. The form submits the complete six-digit code automatically. It allows five attempts in ten minutes. Verification grants one submission within 60 minutes. Codes and confirmations live in memory. Request another code after restart. Share state and rate limits before scaling.

Only verified applicants can enter a name and contribution (required), LinkedIn, X and a photo (optional). Re-encode and crop photos to 256 × 256 without metadata. Keep application data separate from profiles.

Only administrators see **Mitglieder → Bewerbungen** and its history, including manual entries from email. Staging blocks administration and sending. Use local fixtures for the following checks.

| Action | Result |
| --- | --- |
| **Prüfung beginnen** | Status change only. Notes and decisions stay internal. |
| **E-Mail ansehen** | Preview with a placeholder button. |
| **E-Mail senden** | Greeting, body, closing and [personal reply link](#application-replies). Questions set **Rückfrage offen** until a reply reopens review. General messages preserve status. |
| **Absage senden** | Send the rejection and close the application. |
| **Zusage vermerken** | Record acceptance silently. **Einladung senden** separately grants registration and sends mail. Public registration stays closed. Member invitations remain independent. |
| **Bewerbung löschen** | Remove photo, history and reply routes. Sent invitations survive. Backups may retain data for about 31 days. Confirm retention and privacy terms before launch. Until then administrators delete manually. |

Active administrators get a notice without application text on submission or reply. **Verlauf → Aktualisieren** separates internal actions, outgoing mail and replies. The service checks state and repeated requests. Delivery and database writes can fail independently. Check history and provider status before retrying uncertain sends.

### AI application drafts

[Local testing](local-test.md#profiles-editing-and-applications) requires [migration 006](approval.md#compatibility-by-migration). Manual review works without it. Staging blocks AI application access too.

`mitte.bewerbungsentwurf` binds each draft to the application, member and local session or web authorization. Confirmation locks the database record and rechecks recipient and state. Drafts expire after 30 minutes. Preparing a draft removes expired records. Deleting the application, session or authorization removes related drafts immediately. Backups include confirmed history only. Read and draft audit logs omit message bodies.

## MCP access

Both [MCP methods](../apps/mcp/README.md) use existing business rules. Web clients get temporary OAuth access via browser consent on each domain separately. Preserve existing scopes. Polls require migration 004 and `mitte.umfragen`, plus `mitte.nachrichten` in chats. Writes require `mitte.schreiben`. Release planning also requires `mitte.releases` and the appropriate role. Check both app registration and connection scopes. Older apps may need to register again.

1. For an existing installation, review the three MCP tables beginning with `mitte.mcp_programm` in [schema.sql](../apps/staging/schema.sql) and the corresponding section starting at `GRANT SELECT, INSERT, UPDATE, DELETE ON mitte.mcp_programm` in [access-rights.sql](../apps/staging/access-rights.sql). Apply approved changes together, retaining the role. Startup checks all three tables. Account-based grants require migration 008.
2. Update the service and [staging routing](../apps/staging/redirect.mjs) together. Production routing lives in `website/worker.mjs` in the mitte.de repository. Only machine routes for `/mcp`, registration, tokens and metadata accept app authorization without cookies. Consent uses the browser session.
3. Signed-out `/mcp` must return 401 pointing to `/.well-known/oauth-protected-resource/mcp`. Match resource and issuer to the requested domain. Locally grant read-only access, run `ueberblick`, disconnect under **MCP-Verbindungen** and verify revocation. Check redirects on both public domains without a session.
4. To roll back, revert routing and service together. Retain tables until both services agree.

The app registers its redirect addresses. Display the actual destination. Pending consent lasts ten minutes in one instance's memory. Restart authorization after service restart. Share requests before scaling.

- The single-use code lasts 90 seconds and requires PKCE S256. Access tokens last one hour.
- Refresh rotates the token. For one minute a retry returns the same successor to tolerate a lost response or competing windows. Later reuse revokes the grant. Authorization codes never allow replay.
- New account grants last 90 days from exchange or renewal. Earlier grants end with the browser session or after 31 days at most. Only renewed consent extends the term. Password change, authenticator replacement or account blocking revoke grants immediately. Reconnect after restore because backups exclude connections.

<a id="termine-und-video-im-testbetrieb"></a>

## Meetings and video

[Staging meetings](https://staging.mitte.de/os/termine) and production share [migrations 004 and 005](approval.md#compatibility-by-migration). Lists, rooms and outgoing invitations are separate. Production meetings carry the internal `live` marker. Unmarked meetings belong to staging. Hiding a past meeting affects only the member's list. Verify backup coverage on production. Poll posts can also appear there as ordinary posts.

1. For each service use a dedicated [LiveKit project key](https://docs.livekit.io/reference/api/projects/keys/). Configure `LIVEKIT_URL` (`wss://<project>.livekit.cloud`), `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET`. Without them members can still schedule in-person meetings and external links.
2. Before setting `MITTE_TERMINE=aktiv` on production, configure [malware scanning](virus-scan.md), LiveKit, [calendar replies](#calendar-replies) and sender-restricted SES `ses:SendRawEmail`.
3. With [two local profiles](local-test.md#ballots-scheduling-and-video), open **Termin finden**, select invitees and times and confirm a proposal. Check **Termine** and the calendar link to the correct domain without credentials. Rooms open 15 minutes early. Saving with delivery enabled can send real mail.
4. Only the room page can request camera, microphone and screen sharing. Test permission grants, denial, start and stop sharing and browser fallback. Since 0.2.0.5 [Mac](../apps/macos/README.md#mitte-video) and [Windows](../apps/windows/README.md#mitte-video) open a dedicated window. Public app links apply only to mitte.de. Older clients and rolled-back web versions offer browser links. After releasing clients, update **Was passiert bei einem Videoanruf?** and its diagram in **Infrastruktur von MITTE**.

### Room access and chat

A link alone grants no entry. Signed-in invitees can join directly. Other signed-in members may request admission once the room opens. At approval and join, verify that the approver is invited and connected via [LiveKit](https://docs.livekit.io/reference/other/roomservice-api/). A one-use admission covers the call and current chat only. Guests cannot see event details, addresses or the invitee list.

Room-scoped `canPublishData` allows chat with current participants. There are no conversation records, tables or extra MCP rights. Verify with two local accounts.

- Requests last 90 seconds, approval allows 60 seconds to join and a connected guest entry expires two minutes after the last status check. State lives in one instance. Request again after restart and share state before scaling.
- Removing a connected participant requests disconnection via LiveKit. Cancellation, rescheduling or a venue change closes the old room for everyone.
- The room checks access every 15 seconds. Denial ends the call immediately. On service failure retry every five seconds and leave after a minute without confirmation.

### Direct calls

[Calls](../apps/api/calls.mjs) use the same room page and LiveKit credentials. **Anrufen** appears only with LiveKit configured. Only the two parties see the room. Others get the same response as for an unknown room. Only members on the same service receive ringing. Limit each account to 30 calls in ten minutes.

One browser tab waits up to 25 seconds per request and forwards calls to the others. Ringing lasts up to 45 seconds or at most 15 seconds after the caller closes the window. Restarting clears in-memory calls silently. Share state before scaling. Calls have no dedicated table or MCP access. Only missed calls create an unread private message. Members cannot forge it. It never sends mail. Older clients show **Verpasster Anruf**.

<a id="aufnahmen-von-terminen"></a>

### Recordings

Direct calls cannot be recorded. Enable or disable meeting recordings outside active meetings. Earlier tickets only work in rooms without recording support.

1. Review processing agreements and update the [privacy notice](https://mitte.de/datenschutz/) with purpose, consent and withdrawal, sound, video, names, screen shares, access, downloads, retention until manual deletion, LiveKit and Amazon S3. Assign regular retention reviews. LiveKit guarantees [EU processing](https://docs.livekit.io/deploy/admin/regions/data-residency/) starting at Scale.
2. Apply [migration 009](approval.md#compatibility-by-migration) after approval. Use the [CloudFormation template](recording-storage.yaml) separately per service in `eu-central-1`. The [CloudShell script](recording-storage.sh) provisions encrypted private storage and both IAM keys and prints confidential Render settings.
3. **Keep versioning off. Never expire finished videos in `aufnahmen/`.** Check inherited rules. Abort incomplete uploads after one day. Review [recovery](data-backup.md).
4. Verify permissions with a harmless test file in isolated storage. `Dienstzugang` reads and deletes videos and needs `s3:ListBucket` to distinguish missing files from access errors. Deny writes. LiveKit receives `Schreibzugang` at each start. Permit writes and aborting its uploads only. Deny read, list and delete.
5. Set `MITTE_AUFNAHME_SPEICHER` from `Speicher`. Use `MITTE_AUFNAHME_ID` and `MITTE_AUFNAHME_SCHLUESSEL` for service access, `MITTE_AUFNAHME_SCHREIB_ID` and `MITTE_AUFNAHME_SCHREIB_SCHLUESSEL` for LiveKit. Leaving all five unset hides recording. Partial configuration prevents startup.

**Consent and capture.** **Beitreten** confirms the notice about possible or ongoing recording. All participants can dismiss the notice and start recording. The first start applies to everyone. **Aufnahme startet …** persists until LiveKit confirms capture. Check the red dot and **Aufnahme läuft** on both devices. Only the initiator can stop. Block new starts and joins until stop confirmation.

Browsers publish tracks with LiveKit defaults. [LiveKit Cloud](https://docs.livekit.io/transport/media/ingress-egress/egress/composite-recording/) combines [gallery and screen sharing](https://github.com/livekit/egress/blob/main/template-default/src/Room.tsx) with audio into an MP4, excluding chat. MITTE requests 1280 × 720, 30 fps and 48 kHz audio. [Pricing](https://livekit.com/pricing) is per minute. Check the free tier limit of two concurrent recordings and the [three-hour file limit](https://docs.livekit.io/deploy/admin/quotas-and-limits/).

**Playback and deletion.** Check the current invitation for each stream or download, even with a forwarded link. Anyone who participated in the recording can delete it for everyone. Admitted guests can use the call link for deletion without file access. Block new reads immediately. Retry failed storage deletion. Purge failed or deleted records 30 days after successful cleanup. Copies already saved on devices survive.

[Test in Safari and Chrome](local-test.md#cloud-recordings) with two synthetic accounts and a separate LiveKit project. Start from the second account after dismissing the notice on the first. Share, stop and reshare under changing bandwidth. Check readability, freezes and audio sync in playback and download. Delete and verify both the old link and storage.

## Outbound email

Reserve SES for account mail, invitations and internal notifications. Restrict [sending](https://docs.aws.amazon.com/ses/latest/dg/control-user-access.html) to the `mitte.de` identity in Frankfurt and sender `updates@mitte.de`. Grant `ses:GetAccount`. Production delivery requires AWS approval, active sending and [suppression of permanent bounces and complaints](https://docs.aws.amazon.com/ses/latest/dg/sending-email-suppression-list.html). After 15 minutes without verification, production falls back to `MITTE_SES_TESTADRESSEN` and AWS recipient restrictions.

Check Render logs, SES and sender mailbox responses on failures. Stop invitations on complaints. Contact suppressed recipients again only after investigation and an explicit request.

<a id="echter-mailversand-auf-staging"></a>

### Staging email

Use dedicated `MITTE_TESTVERSAND_ID` and `MITTE_TESTVERSAND_SCHLUESSEL`. Verify `ses:SendEmail` and `ses:SendRawEmail` (calendar invites, changes and cancellations) in IAM Policy Simulator for this identity. Check denial for other senders and regions. No mail is needed for this check.

Redeploy with `MITTE_TESTVERSAND=aktiv` to enable. [Delivery health](https://staging.mitte.de/gesundheit/versand) checks account status. **Bereit** cannot prove sending permissions. Remove the flag and redeploy to disable. Pending calendar mail may resume on reactivation.

**All members can receive real messages.** Direct invitations carry `[MITTE Staging]` in the subject. Preferences are shared. General notifications use the common production outbox.

### Calendar delivery

- While finding a time, notify active invitees with meeting mail enabled. Individual answers stay silent. Changed times trigger **Zeiten geändert** only for guests with outstanding answers. New invitees get the first invitation. Guest-list changes alone notify only new invitees.
- For fixed meetings, changes and cancellations honor each recipient's preference, including the organizer's. The organizer is attending by default. Only their file includes the full guest list and statuses. Guest files contain only the recipient's participation address. **In Kalender eintragen** omits attendee addresses. Check manual import when forwarding to another calendar.
- Changing only the fixed guest list sends new invitations, personal cancellations for removed guests at the previous time and an updated organizer list. Other acceptances and the room survive.
- Changed replies in MITTE or the calendar for newly mailed fixed events update only the organizer's calendar, possibly by email. Batch for 30 seconds, recheck preferences, preserve UID and sequence and refresh the timestamp ([RFC 5546](https://www.rfc-editor.org/rfc/rfc5546.html#section-3.2.2.2)). Exclude unchanged replies, proposals and old events without a send order.
- Queue mail in the meeting record. Retry up to five attempts per guest. Newer revisions replace pending messages for that event.

### Inbox and immediate mail

On initial schema setup, earlier replies and notices start read. Preserve direct message read states. **Start** shows **Posteingang** for unread notices, grouping the latest 100 by topic. Expo shows up to five topics with **Alle ansehen** linking to the inbox. The classic client shows ten at a time on **Start**. Private conversations remain under **Nachrichten**.

**Mein Profil → Benachrichtigungen** controls mail only. Activity mail, invitations and recaps link there in HTML and text. Security codes are independent. Treat article comments and feedback responses as replies.

| Event | Recipients subject to preferences |
| --- | --- |
| Direct or group message | Recipient or each other participant separately |
| [Mention](#mentions) or assignment | Mentioned member or new assignee |
| New discussion | Other active members, limited to team and leads for projects |
| Discussion reply | Author, prior participants and subscribers |
| Task change | Assignees, creator and prior participants |
| Decision | Active members |
| Article comment | First author, last editor and prior participants |
| Feedback | Administrators, plus author and prior participants for replies |

Suppress self-notifications, read receipts and agreements. For multiple reasons prefer the most personal one. General project activity and introductions stay in the inbox without their own immediate mail.

**Before rollout.** Add `mitte.hinweis.kontext`, `mitte.konto.mailvorschau` and `mitte.eintrag.weitere` through the approved schema process. Preserve old messages. Group chats resolve active account IDs when saved, storing the first in `empfang` and others in `weitere`. Images inherit message access. Read state in `persoenlich.gruppen` uses each group's first message ID and counts incoming messages only.

[Mail](../apps/api/notice-mail.mjs) identifies actor and change. Comment numbers stay stable through append-only history and deletion placeholders. Skip deleted comments. Embed 88 × 88 avatars or initials. Keep other media in the workspace. Older jobs without context use the previous template.

For private messages store only sender and message IDs in the job context. Check recipient access and preview settings on every attempt. Shared items use a short excerpt. Clear context after completion. Reply in MITTE OS. Activity mail sets `nicht-antworten@mitte.de` as Reply-To without inbound processing.

### Chat replies, reactions and typing

Requires [migration 013](approval.md). Until then the service hides these functions. The [Expo app](../apps/expo/README.md) provides the interface. The classic web client shows replies as normal messages.

- **Updates.** An open conversation holds a request to `/api/chat` for up to 25 seconds. New messages, reactions and typing answer it at once. Reactions do not change a message revision or send mail.
- **Typing.** Kept in memory only and expires after six seconds. The app never transmits the text being typed.
- **Two services.** Staging and production share the database but not memory. Typing is not visible between them. Reactions arrive with the next request.
- **Access.** Only participants see reactions and typing. AI apps cannot use `/api/chat`.

Staging conversations are real. Test sending, reacting and deleting [locally](local-test.md#chat-with-two-accounts) only.

### Scheduling and retries

[The outbox](../apps/staging/outbox.mjs) runs on save, at startup and every 30 seconds. Five failed attempts set `fehlgeschlagen`. `versandt` means SES accepted the message. Losing the response after acceptance can cause duplicate mail on retry.

After [migration 002](approval.md#compatibility-by-migration), check the [delivery plan](../apps/staging/delivery-plan.mjs). Cap scheduled notifications at 100 per triggering account per hour. Account mail and recaps have separate limits. Keep all notices in the inbox.

- **New discussions** default to immediate mail. Check preferences at scheduling and delivery. Announce up to three topics per author per hour, counting each topic once across the group. Keep the individual limit separate. Without migration 002 or with the old outbox, only internal notices appear.
- **Direct messages and mentions** send immediately, then at most one combined message per conversation, recipient and type in the next five minutes.
- **Replies, article comments and task changes** send immediately, then at most one [digest](../apps/api/digest-mail.mjs) every 30 minutes per person across topics. Reset after 30 quiet minutes. Store up to 100 events. Recheck preferences, unsubscribes and discussion read state for each before grouping. Use current comment text. Show up to 20 topics with one excerpt each and count the rest. Send a full single message for one remaining event. Clear content after completion. Older production versions send only the first event from a staging digest. Upgrade both services close together. This grouping excludes direct messages, mentions and assignments.

### Daily and weekly recaps

Both [recaps](../apps/staging/recap.mjs) default on and retain opt-outs. With production SES active, check at startup and every half hour from 08:00 Berlin time. Daily mail covers yesterday's discussions, decisions, completed tasks and new projects. Monday weekly mail covers the prior week including Sunday, plus new help requests and members. Schedule weekly first. Skip daily when weekly is scheduled. Show up to five links per section. Exclude private messages and comment text.

Plan both in one transaction. `ein_rueckblick` deduplicates per account, period and type. Locking prevents concurrent plans for the same morning. A scheduled job counts for both even after subscription changes. Recheck preferences before delivery and include [unsubscribe settings](../apps/api/recap-mail.mjs).

Optional `mail.morgen` enables and extends `mail.tag`. Disabling daily mail removes the extension. Monday weekly delivery also replaces the extended daily. MCP `morgenueberblick` uses the same prior-day data without sending.

[Free Render instances](https://render.com/docs/free#spinning-down-on-idle) may sleep after 15 idle minutes. The [07:54 Berlin check](../.github/workflows/morning-briefing.yml) in the main repository can wake production without member data. Delays retry on startup only for the current day. Missing all of Monday skips the weekly recap.

Group [changelog](../apps/web/release-notes.js) entries by `version`, `kurz` and `eintraege`. Set `tag` to the Berlin release date (`YYYY-MM-DD`) on publication. Undated previews appear only in the changelog.

<a id="verweise-mit-"></a>

### Mentions

Store Markdown such as `[@Kim](/os/mitglieder/1)` or `[@Handbuch](/os/wissen/{id})`. Tasks, projects, discussions, decisions, feedback and teams follow the same pattern. The [web app](../apps/web/references.js) resolves current names and titles by ID, preserving stored text for deleted targets and ordinary links. Editors, exports and older clients retain readable full links.

[Notifications](../apps/api/notifications.mjs) count each account once per post, including repeated links and plain `@Anzeigename`. Edits notify newly mentioned members only. Compare articles against the previous revision and include the article link. Count comments separately. Ignore page references, code samples and image descriptions. In private messages only recipients receive notifications.

## Inbound email

Configure [Amazon SES receipt](https://docs.aws.amazon.com/ses/latest/dg/receiving-email-setting-up.html) only for `antwort.mitte.de` in Frankfurt. Leave normal delivery for mitte.de intact. **Never replace an active rule set.** [The template](calendar-mail.yaml) is for first setup without an existing rule set. Validate with an isolated mailbox. The receiver reads no existing mailbox.

1. Verify the subdomain in SES and deploy the template without `Paket`. Use a reviewed checkout to package [inbox.mjs](../apps/staging/inbox.mjs) **as `posteingang.mjs`** for the configured Lambda entry point `posteingang.handler`. Place it beside [calendar-reply.mjs](../apps/staging/calendar-reply.mjs) at the ZIP root. Include the locked runtime dependencies of `postal-mime`, `ical.js` and `@aws-sdk/client-s3` in `node_modules`. Exclude credentials and configuration.
2. Upload to private storage as `pakete/<ZIP SHA-256>.zip`. Set `Paket` to this path and update the stack. Only the SES rule may deposit raw mail in the encrypted `eingang/` prefix before invoking Lambda via the [SES receipt event](https://docs.aws.amazon.com/ses/latest/dg/receiving-email-action-lambda-event.html). Expire raw messages after one day. Limit mailbox access to Lambda reads under this prefix in `MITTE_POST_EIMER`.
3. Check function, permissions, spam and malware scanning. Require a single verified recipient, DMARC and either DKIM or SPF. Reject messages over 2 MiB. Configure separate random keys of at least 32 bytes per route. Use Secrets Manager for template-generated keys. The receiver skips routes with no key before reading mail. Application replies require additional configuration.
4. Activate only after confirming the rule set is available. Set MX only for `antwort.mitte.de` to `10 inbound-smtp.eu-central-1.amazonaws.com`. Set up monitoring and retries. Log no addresses, contents, links or keys. Return only HTTP statuses.

| Prefix | Lambda key | Signed destination and service key |
| --- | --- | --- |
| `t-` | `MITTE_TERMINPOST_GEHEIMNIS` | `https://staging.mitte.de/api/termine/kalenderantwort` · `MITTE_TERMINPOST_GEHEIMNIS` |
| `l-` | `MITTE_LIVE_TERMINPOST_GEHEIMNIS` | `https://mitte.de/api/termine/kalenderantwort` · `MITTE_TERMINPOST_GEHEIMNIS` |
| `b-` | `MITTE_POST_GEHEIMNIS` | `https://mitte.de/api/bewerben/post` · `MITTE_POST_GEHEIMNIS` |

<a id="kalenderantworten-vor-der-freigabe-prüfen"></a>

### Calendar replies

Use the [local mailbox](local-test.md#calendar-mail-and-replies) to check sender, permissions and rendering of [Nodemailer](https://nodemailer.com/message/calendar-events) multipart invitations sent via [SES raw mail](https://docs.aws.amazon.com/ses/latest/dg/send-email-raw.html). Match ID, reply address and sequence in the calendar file and email. Changing time resets acceptances. Changing the venue alone preserves them.

Check acceptance, decline, time changes and duplicate delivery with synthetic data. Native clients must send a response from the invited address. Saving to a calendar alone has no effect. Verify signature, age, account, personal reply address and meeting revision. Expect 404 for a signed request for a nonexistent meeting and 403 for a bad signature.

Without a key, invitations skip native RSVP requests. Browser replies require sign-in and confirmation via the meeting link. Desktop uses the same view. MCP gains no extra rights. To roll back, first disable calendar receipt in the service. Key rotation changes personal reply addresses. Older invitations retain their browser link.

### Application replies

Anyone with the [30-day reply link](../apps/staging/application-mail.mjs) can send a message to the team without seeing application details. Keep it in questions, messages and rejections. Until direct receipt is configured, email replies use the previous mailbox. Show available methods in the UI and mail.

Enable `MITTE_POST_GEHEIMNIS` on production only after a successful isolated receipt test. Discard automatic responses, attachments and HTML-only messages. Forward signed plain text up to 20,000 characters. Verify age, signature and original applicant address. Deduplicate repeated events.

<a id="qualitätssicherung"></a>

## Verification

Run [local tests](../CONTRIBUTING.md#local-testing) with `npm ci` and `npm test`. For database and browser checks, use local PostgreSQL with permission to create empty databases. Set `MITTE_TEST_SOCKET` to the absolute socket directory and optional `MITTE_TEST_PORT` (default 5432).

```sh
MITTE_TEST_SOCKET=/tmp npm run test:staging
MITTE_TEST_SOCKET=/tmp npm run test:browser
```

Tests create and drop randomly named databases. Browser checks need Chrome, PostgreSQL tools and free local ports 4347–4349, 4351 and 4355. Separate profiles cover virtual passkeys, application approval and rejection and restored data. Identity provider, storage and delivery are simulated.

In isolation with two test mailboxes check registration, QR setup, sign-in, password change, sign-out and blocking. Assign a task, answer a discussion, record a decision and send a private image. Verify links and recipients. A third account must have no access to the private message or attachment. **Stop and restrict access on unauthorized access, data loss or misdelivery.**

### Compatibility checks

Test old and current clients against synthetic data before promotion. Preserve additive fields on rollback.

- **Discussions.** List arrows affect the question. Unread replies appear by the title. Answers have independent votes. Repeating a vote clears it, choosing the opposite switches it. Only personal votes can change, and closed discussions stay closed. Score equals upvotes minus downvotes. Profile and directory karma sum scores on authored questions and replies excluding self-votes. Voting is public to members. The browser uses names in `zustimmung` and `ablehnung`. Concurrent edits reload and reapply only the member's choice, preserving other votes. Report a conflict after three retries.
- **Legacy votes.** Before enabling downvotes add `mitte.eintrag.gegenstimmen` and retain `alte_zustimmung`. Older services replace `inhalt` and `zusatz` and see only likes. Back up downvotes separately with each entry (0 for the question, 1 onward for replies). Adding an old-client like clears that person's matching downvote. Removing the like or editing leaves other votes intact.
- **Profiles.** Optional Instagram, X, LinkedIn, Crunchbase and GitHub profiles, phone number, public contact email and up to two websites appear to signed-in members only when filled. Keep the sign-in address separate and never prefill it. [Validate](../apps/api/contact.mjs) ownership from the session, convert handles such as `@kim` to profile URLs on the expected domain and require HTTP(S) websites. Preserve `kontakt` on older clients. Send only changed fields with prior values. Conflicting edits return 409.
- **Feedback.** Members can see and answer closed tickets. Check [recipient rules](#inbox-and-immediate-mail).
- **Media.** Allow images, PDFs, Markdown and videos up to 10 MB per file (1 MB for Markdown), 25 MB and 20 new files per post. Validate format and access server-side. Restrict message files to participants. Use local PDF.js. Require valid UTF-8 for download-only Markdown and exclude HTML and external images from previews. [Scanning](virus-scan.md) gates new PDFs, videos and Markdown on shared services. Rebuild images from pixels.
- **Presence.** Only signed-in members see the workspace list. Account administration and MCP consent and management show the count and link. Video reports activity without showing the list. Visible tabs poll every 20 seconds. Polling alone cannot extend presence. Each process separately retains active IDs for up to five minutes in memory. No history or MCP access.
- **Desktop reload.** [The service](../apps/staging/files.mjs) hashes HTML with versioned assets. Verify the document ID and `X-Mitte-Oberflaeche` on sync, including unchanged responses. Server-only changes should leave the UI loaded. [Desktop](../apps/web/storage.js) waits for two matching responses and ten idle seconds in an overview. Pending drafts, saves, conflicts and hidden windows defer reload. Reload once per target and window. Browser tabs stay unchanged. Reload already open apps once on initial rollout. Installed client updates are separate. See the [Mac stale-client test](../apps/desktop/tests/app.cjs).
- **Upgrades from v0.1.** Review `konto.persoenlich`, `konto.beigetreten`, `eintrag.angelegt`, `eintrag.erledigt_am`, `eintrag.weitere`, `eintrag.zusatz` and unique index `ein_rueckblick`. Leave unknown dates empty. Keep `bearbeitet`, `hilfe` and `vorstellung` in `zusatz` and preserve reply positions. Group chats require v0.2 or newer. During mixed deployment only users of newer clients see those messages.
- **Comment deletion.** [Migration 007](approval.md#compatibility-by-migration) enables deletion. [Deleted comments](../apps/web/deleted.js) retain position and number in `eintrag.geloescht` even if an old client edits the placeholder. Placeholder text alone never deletes. Unreferenced files lose access but remain in storage and earlier backups. The service lacks deletion rights there.

### Recovery

Check database reachability at `/gesundheit`, Render logs and `SELECT status, count(*) FROM mitte.hinweis GROUP BY status`. Keep content and secrets out of logs. Review bounces and deletion jobs regularly.

Before schema changes, back up PostgreSQL, accounts and private files separately. [Supabase backups omit files](https://supabase.com/docs/guides/platform/backups). Follow the [restore procedure](data-backup.md) in isolation with sending disabled. Invalidate sessions and codes and disable previous send jobs. For application-only failures restore a compatible Render version supporting all stored fields and outbox jobs. Keep automatic deployment off.
