# Local testing

Follow [local setup](../CONTRIBUTING.md#local-testing) with Node.js 24+ in the repository root. Set `MITTE_WEBSITE="$PWD/sources/mitte.de/website"` in the environment to use the website submodule. The SQLite service otherwise looks for `../mitte/website` and falls back to a basic account page.

**Use fictional accounts, media and messages. Keep all previews on loopback.** Never expose the known test passwords, test databases or simulated sign-in publicly. Staging shares production data and can send real email.

| Preview | Run from the repository root | Storage |
| --- | --- | --- |
| [Expo workspace](http://127.0.0.1:4328/os/) | [Build the web export](../apps/expo/README.md#local-development), then `MITTE_WEB=expo node tests/collaboration-preview.mjs 4328` | Isolated PostgreSQL |
| [Classic workspace](http://127.0.0.1:4328/os/) | `node tests/collaboration-preview.mjs 4328` | Isolated PostgreSQL |
| [Polls](http://127.0.0.1:4318/os/) | `node tests/roadmap-preview.mjs 4318 --umfragen` | In-memory SQLite |
| [Events](http://127.0.0.1:4319/os/) | `node tests/roadmap-preview.mjs 4319 --termine` | In-memory SQLite |
| [Registration and persistence](http://127.0.0.1:4322/) | `npm start` | `daten/mitte.sqlite` |

For port 4328 start [isolated PostgreSQL](../CONTRIBUTING.md#local-testing), export `MITTE_TEST_SOCKET` and use one workspace at a time. Leave `PREVIEW_DATA_DIR` unset for disposable data. Ctrl+C removes the temporary database. Email stays in memory. See [development storage](../preview/README.md) for the separate persistent service.

The seeded previews use `kim@example.org` (admin), `max@example.org`, `lea@example.org` and `jonas@example.org` with password `Mitte-Roadmap-2026!`. PostgreSQL also requires code `123456`. Use separate browser profiles for different users. In-memory previews lose all changes on exit.

## Expo smoke test

Open tasks, introductions, projects, messages, the inbox and an event. Follow direct links after sign-in. Change a task in a second window, check read state, type a draft and resize without losing focus. From the repository root run `npm run test:expo` with the web export, website and isolated database ready. The workflows below describe the classic interface. Some controls differ in Expo.

<a id="profile-texte-und-bewerbungen"></a>

## Profiles, editing and applications

Use the PostgreSQL workspace on port 4328.

- In [Neue Nachricht](http://127.0.0.1:4328/os/nachrichten/neu), search **An** by first or last name. Test arrows, Enter, Escape and group selection. Use **Online** on different pages with hover, touch and keyboard. An inactive member should disappear on the next sync after five minutes. Compare **Von mir erstellt** with profile links. Distinguish creator from assignee.
- Open the [sample discussion](http://127.0.0.1:4328/os/frage/04abcde0-1234-41bc-beef-001122334456), begin a reply and close a profile preview with Escape. Edit Kim's reply with lists, links and mentions. Check **Markdown**. Select a sentence on a narrow screen, choose **Zitieren** by keyboard and verify the snapshot and source link survive an edit.
- Insert an image and a multipage PDF. Move above the PDF with ↑, press Enter, undo the line break and test click placement, Shift+→, cut, paste and undo in Chrome and Safari. Check image removal and undo, PDF paging and download, inline video and Markdown attachments. Repeat after **Entwurf sichern**, **Entwurf öffnen** and sending. Verify visibility as Max. Test Markdown in comments and project descriptions too.
- As Max open **Mein Profil → Benachrichtigungen → Lokales Testpostfach** after Kim starts a discussion. Disable immediate discussion mail. A new topic without a mention should appear only in the inbox and eligible digest.
- As Kim open [Bewerbungen](http://127.0.0.1:4328/os/mitglieder/bewerbungen) and confirm or discard a follow-up, acceptance or rejection draft. They expire 30 minutes after seeding. Max must see none. Use [local MCP](../apps/mcp/README.md#applications) for more drafts.

<a id="virenprüfung-im-editor-ausprobieren"></a>

### Simulated file scanning

The PostgreSQL preview simulates GuardDuty in memory. Files stay local. Generate two harmless PDFs with unused filenames.

```sh
node --input-type=module -e "import {writeFileSync} from 'node:fs'; import {approval,rejection} from './tests/scan-copies.mjs'; writeFileSync('Freigabe.pdf',approval,{flag:'wx'}); writeFileSync('Ablehnung.pdf',rejection,{flag:'wx'})"
```

Submit `Ablehnung.pdf` in a discussion. The full draft must remain and the other account must see no post. Replace it with `Freigabe.pdf` and verify successful sharing. The exact rejected bytes trigger the simulation regardless of filename. Repeat for project descriptions and Kim's decisions. Save and reopen a Markdown attachment such as `![Plan.md](<md:0123456789abcdef> "Ablauf")` using the uploaded file's real ID.

<a id="abstimmungen-terminfindung-und-video-lokal-testen"></a>

## Chat with two accounts

Start the [Expo app](../apps/expo/README.md), sign in to two browsers with different test accounts and open the same conversation.

1. Type on one side. The other side shows the typing indicator, which disappears a few seconds after the last key.
2. Reply to a message. **Antwort abbrechen** clears the reference. The sent message shows the quote on both sides.
3. Add a reaction and select it again to remove it. Hover over the counter to see names.
4. Disconnect and send. The message offers **Erneut senden** and appears only once after the retry.

`npm run test:expo` covers replies, reactions and typing with two synthetic accounts.

## Ballots, scheduling and video

Use port 4328 or 4319. Central **Abstimmungen** require deadlines and remain advisory. Compare a short poll in **Diskussionen** and verify decisions remain separate.

1. Under **Termine → Neuer Termin** compare **Fester Termin** (immediate calendar file) with **Termin finden** (requires confirmation even for one slot). Search names, include teams with no other active members and verify the guest list and **Privat** labels.
2. As Max answer one slot, reload and leave another open. As Kim use **Termin ändern → Weitere Zeit** to add an earlier slot. Max should see the poll on the home page with existing answers preserved. Move or remove an answered slot and check the number of lost replies. If Max answers while the dialog is open, preserve edits and reconfirm additional losses.
3. Try **+ → Termin planen** in discussions, task and article comments and chats. Chat guests must be participants. Only invitees see the card. Confirm, edit and cancel in place while preserving drafts. Compare guest details with an uninvited account.
4. Confirm a time. Guests can use **Termin herunterladen** and later **Absage herunterladen**. **In Kalender eintragen** gives the organizer a private entry without inviting people again. No automatic import occurs.

<a id="kalendereinladungen-und-antworten"></a>

### Calendar mail and replies

On port 4328 open `/api/termine/testpost` for Kim and Max. Inspect each `.eml` for the two fixed fixtures. Expect no image, one room link in the location and one event link in the note. Only the organizer's calendar file lists both people.

Send a simulated calendar reply as Max. Kim's open event should update within about 15 seconds. Compare **Zu- oder absagen** in the message. Opening the link alone must change nothing. After 30–60 seconds only Kim should receive an update with the original ID. Time changes reset Max to **Offen** and invalidate old replies. Location changes preserve replies. Cancellation reaches both mailboxes. Check opt-out under **Benachrichtigungen**. No mail leaves the preview.

### Video and direct calls

Without LiveKit, use an address or custom HTTPS link. For local video bind LiveKit to loopback with a random key. Configure only the test service with `LIVEKIT_URL=ws://127.0.0.1:7880`, `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` (at least 32 characters). Keep credentials outside Git. The ordinary PostgreSQL preview accepts only local LiveKit.

- Check admission time in **Videoanruf heute Abend**. In **Videoraum ausprobieren**, join as Kim and Max. Camera and microphone start off. Preview each device and publish only on **Beitreten**. Admission starts 15 minutes early and closes at scheduled end. Existing calls can continue for 15 minutes.
- Switch devices under **Geräteeinstellungen** and test shortcuts Ctrl+Shift+A/V (⌘ on Mac). Device detection should transmit no media. Check active speaker, thumbnails, pinning, **Galerie**, screen sharing, fullscreen, Escape and narrow controls without scrolling.
- Send room chat messages with Enter and insert lines with Shift+Enter. Check unread count and that rejoining clears only the returning user's chat. Follow links back to event and discussion.
- Open a copied call link as an uninvited member. No event or guest details should appear. Request entry and admit as Max. The visitor can chat but cannot admit others. Removing Max as Kim must disconnect him. In a separate call verify immediate cancellation for everyone and that **Vergangen & abgesagt → Aus meiner Liste entfernen** only affects the current user's view without mail.
- Start a direct call with **Anrufen**. Verify ringing across Max's tabs, draft preservation, acceptance, camera, sharing, busy status for Lea, hang-up, decline and **Zurückrufen**. Only missed calls appear in chat, without mail.
- For [macOS](../apps/macos/README.md) or [Windows](../apps/windows/README.md), use a development build with `MITTE_TEST_ORT` pointing to the preview and an isolated profile. Verify one window per room, device permissions, sharing, anonymous background alerts and sign-out ending the call. **Im Browser öffnen** should pass only the call link.

Run `node --test tests/events.test.mjs tests/calls.test.mjs`, `node tests/events-browser.mjs` and `node tests/calls-browser.mjs`. With desktop dependencies run `npm run test:calls` in `apps/desktop` and `node apps/desktop/tests/video-events.cjs` from the root. The latter rejects cloud URLs and stops before joining unless local LiveKit is configured.

### Optional cloud video

**Cloud use can incur charges. Audio, video, names and shared screens leave the machine.** Use synthetic inputs and a dedicated [LiveKit test project](https://cloud.livekit.io/projects/new), preferably in Frankfurt. Never reuse staging or production credentials. Store the three `LIVEKIT_*` values with a `wss://` project URL in a private, user-readable-only environment file outside the repository.

Run `node --env-file="$HOME/.config/mitte-os/livekit-test.env" tests/roadmap-preview.mjs 4320 --termine`. In two browser profiles open [Termine](http://127.0.0.1:4320/os/termine) and **Videoraum ausprobieren**. Expect **Verbunden · LiveKit Cloud** after joining. **Lokaler Test** means the local service is active. For multiple devices use a separately secured environment.

<a id="aufnahmen-mit-livekit-cloud"></a>

### Cloud recordings

Real MP4 recording requires LiveKit Cloud and [private Frankfurt S3 test storage](staging.md#aufnahmen-von-terminen) with automatic deletion and separate read/delete and write credentials. Both services may charge for use.

1. Supply only the local test process with `MITTE_TEST_LIVEKIT_URL`, `MITTE_TEST_LIVEKIT_API_KEY`, `MITTE_TEST_LIVEKIT_API_SECRET`, `MITTE_TEST_AUFNAHME_SPEICHER`, `MITTE_TEST_AUFNAHME_ID`, `MITTE_TEST_AUFNAHME_SCHLUESSEL`, `MITTE_TEST_AUFNAHME_SCHREIB_ID` and `MITTE_TEST_AUFNAHME_SCHREIB_SCHLUESSEL`.
2. With isolated PostgreSQL run `node tests/collaboration-preview.mjs 4328 --aufnahme`. Each start uses unique room names. Missing credentials and local video endpoints fail startup. Without this option recording stays disabled.
3. Open the first printed event. Confirm **Videoraum ausprobieren** joins `/os/konferenz/` with recording available. Start recording, wait for the red indicator, enable devices and share a screen. Stop, play and download the recording.
4. In Safari and Chrome test synthetic audio and visual pulses, devices started before and after recording, repeated static and moving shares, and muting. Compare the downloaded MP4, including first signals after each share. Target at least 95% of camera and shared signals each within 100 ms of audio. Missing pulses count as failures.
5. Delete recordings before stopping. Stopping removes the temporary database only. Verify S3 retention and remove test files and temporary credentials.

For offline checks use `node --test tests/recording.test.mjs tests/recording.staging.mjs` and `node tests/recording-browser.mjs`. They cover permissions, concurrent starts, stop, late join, old recordings, deletion during storage failure and byte-for-byte download. The browser test simulates recording and storage. Local LiveKit enables real connections with synthetic sharing. `MITTE_TESTVIDEO` supplies a local MP4. These checks do not measure media quality.

## Polls

On port 4318 open the [seeded poll](http://127.0.0.1:4318/os/frage/04abcde0-1234-41bc-beef-001122334456). Max, Lea and Jonas have voted. Check **Ergebnis ansehen**, profiles, voting, **Auswahl ändern** and withdrawal. Multiple-choice percentages use participant count. In **Diskussionen → Neue Frage → Umfrage** set a deadline and hide names. Members see their selection and totals. The service stores selections per account. Closed polls remain readable. Reopening permits voting only before the deadline. Try **+ → Umfrage hinzufügen** in replies, tasks, comments and group chats. Edit before sending and compare with another account.

<a id="dieselbe-vorschau-per-mcp-testen"></a>

### Local MCP

Keep port 4318 running. Sign in with `node apps/mcp/start.mjs anmelden http://127.0.0.1:4318`. Give the [test connection](../apps/mcp/README.md#test-with-fictional-data) its own name. Replace the absolute path in this Codex example.

```toml
[mcp_servers.mitte-preview]
command = "node"
args = ["/path/to/mitte-os/apps/mcp/start.mjs"]
env = { MITTE_ADRESSE = "http://127.0.0.1:4318", MITTE_UMFRAGEN = "1" }
default_tools_approval_mode = "writes"
```

Compare open v0.4 tasks, poll results and links with the preview. Restart the connection after changing options. For isolated write tests add `MITTE_SCHREIBEN = "1"` and `MITTE_RELEASES = "1"`. Kim can plan releases. Max can read and assign tasks but cannot change a release. Hidden-name polls expose counts only. Private polls require `MITTE_PRIVATE_UMFRAGEN = "1"` and a separate request.

## SQLite registration and persistence

On port 4322 choose **Registrieren** with a synthetic image, location, unused name, fictional email and test password of at least 12 characters. The first local user receives admin rights. Sign out with **Abmelden**, test an incorrect password and sign in again. Tabs in one profile share the session. There is no email verification or second factor.

- Open ⌘K or Ctrl+K while typing. Check arrows, Enter and Escape. Compare `jahr finanzieren`, `koenig`, `passwort`, `KI Modelle`, `KI-Modelle`, `Email`, `E Mail` and `quelle prüfen`. With unchanged examples `MIT 100` stays open without results. `MIT 01` and `MIT-01` reach the same task.
- Reload [Diskussionen](http://127.0.0.1:4322/os/fragen) through sign-in. Compare return links from [MIT-01](http://127.0.0.1:4322/os/aufgabe/a1), **Modellvergleich** and **Meine Aufgaben**. Create a task without a project, verify assignment and counts before and after **Erledigt**, and add formatted comments and images.
- Vote, reload, withdraw, close and reopen a discussion. Check read-only votes while closed. As admin record a decision and create a task. Compare article versions using **Historie**.
- Use another browser profile to check synchronization, ticket replies, closing and reopening, and welcome mail previews. Check rejected LinkedIn domains preserve profile input. Verify member and article mentions after renaming and reloading. Email addresses must not trigger mention search.
- Save and reopen a draft with an image, edit the sent post and verify **bearbeitet** persists after replies. Check profile **Benachrichtigungen** links for assignments, replies and direct messages. Mail is preview-only. Test applications on port 4328 or via `npm run test:browser` with isolated PostgreSQL.
- Restart with Ctrl+C and `npm start`. Saved posts and files persist. Navigation retains unsaved edits within a tab, reloading loses them. Stop before copying the ignored `daten` directory. The shared local database includes private messages. It imports no earlier design-study browser data.

Files and text commit together. Limit each file to 10 MB, Markdown to 1 MB, new attachments per post to 25 MB and the whole transfer to 40 MB. Concurrent edits can conflict even across tasks. Download unsaved state, reload and reapply manually. Treat the download as private since it includes all text and pending images.
