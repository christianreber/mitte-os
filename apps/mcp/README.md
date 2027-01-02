# Connect an AI app to MITTE OS

Clients such as Codex and Claude Code use the open Model Context Protocol (MCP) to access MITTE OS tools. An agent can read tasks, summarize discussions and, with permission, edit articles. People make decisions. Both connection types default to read-only.

| Connection | Best for | Access |
| --- | --- | --- |
| [Web](#connect-over-the-web) | Clients supporting Streamable HTTP and OAuth | Separate grants per app, revocable in the browser. Private messages require opt-in. |
| [Local](#run-the-server-locally) | Codex or Claude Code over stdio | A separate session with your account's rights. Even read-only tools can access your messages. |

**Before connecting**, check what you may share. Retrieved data can reach the model provider, including private messages and contact details. Consent to internal discussion excludes external AI providers. Only members can grant or withdraw consent in MITTE OS. Neither connection can do it for them or make a declaration for a single post. The shared service requires current [consent](../../docs/content-protection.md#participation-and-withdrawal-of-consent) for workspace access.

## Connect over the web

1. Add `https://mitte.de/mcp` as a custom MCP server. The URL is also under [MCP-Verbindungen](https://mitte.de/os/verbindungen). Select Streamable HTTP and OAuth if prompted. The client must support dynamic registration. There is no personal key to paste.
2. Sign in on MITTE and check the callback URL belongs to the client. Never enter your password or sign-in code in chat.
3. Review the [permissions](../../docs/permissions.md#ai-app-permissions). **Verbinden** grants read access to shared content and profiles, including optional contact details. Select only the additional grants you need. Private writes require both **Private Nachrichten einbeziehen** and **In meinem Namen schreiben**.
4. Ask the client to list your open tasks with links. Disconnect individual apps under **MCP-Verbindungen**. To add permissions, reconnect. If the client requests only the original grants, add the server again.

New grants survive browser sign-out. They expire 90 days after approval or the last renewal. Grants marked **An die Browsersitzung gebunden** remain session-bound for up to 31 days until reconnected. Changing your password or authenticator app, or blocking your account, ends all connections.

Web MCP excludes invitations, account administration, profile settings, recording or reopening decisions and local file paths. Poll and release grants start disabled. Existing connections never gain permissions automatically.

## Automations

When connecting, you may opt into the **Morgenüberblick** email. This enables and expands the daily digest. From 08:00 Berlin time, it covers the previous day only if there is news. Links include new members, introductions, shipped features, discussions, replies, decisions, completed tasks and projects. It excludes private messages. Disable the extra section or the entire digest in [Benachrichtigungen](https://mitte.de/os/konto/benachrichtigungen). This preference is independent of the app.

Ask for automation ideas. `automationen` suggests options within your grants. Clients with template pickers also offer ways to find tasks, follow discussions and check the roadmap.

| Example schedule | Request |
| --- | --- |
| Daily at 08:00 | Use `morgenueberblick` and send a short update with links only when there is news. |
| Monday at 08:00 | Suggest three open tasks I could help with. Make no changes. |
| Monday at 08:00 | Show progress on active releases and link the next open tasks. |
| Daily at 08:00 with poll access | Link shared polls closing within 48 hours, only if any match. |

The AI client must support scheduling with MCP access. MITTE creates no schedule in the client. For a preview, ask what happened yesterday. The daily digest needs the PostgreSQL service and is unavailable in the simplified local prototype.

<a id="lokal-mit-codex-oder-claude-code-einrichten"></a>

## Run the server locally

You need Git, Node.js 24 or later and a MITTE OS account. Register, set up the second factor and reset passwords in the browser.

```bash
git clone --recurse-submodules https://github.com/christianreber/mitte-os.git
cd mitte-os
npm ci --ignore-scripts
pwd
```

Replace `/path/to/mitte-os` with the absolute path printed by `pwd`. Run sign-in yourself in a terminal. The password and code go directly to MITTE OS and are never saved locally.

```bash
node "/path/to/mitte-os/apps/mcp/start.mjs" anmelden
```

**Claude Code** runs the local server with this command.

```bash
claude mcp add --scope user mitte -- node "/path/to/mitte-os/apps/mcp/start.mjs"
```

**Codex** reads this entry from `~/.codex/config.toml`. The `writes` setting prompts for approval before changes.

```toml
[mcp_servers.mitte]
command = "node"
args = ["/path/to/mitte-os/apps/mcp/start.mjs"]
default_tools_approval_mode = "writes"
```

Restart the agent and ask for your open tasks. Use `status` instead of `anmelden` to check expiry or `abmelden` to end the session. Access renews the 31-day session. After 31 days of inactivity, sign in again without restarting the agent.

Protect the session file under `~/.config/mitte-os/` or `$XDG_CONFIG_HOME/mitte-os/`. Only your local user can read it. Anyone with a copy can act as you until the session ends. If you lose the device, end the **Unbekanntes Gerät** session under [Sicherheit](https://mitte.de/os/konto/sicherheit).

### Enable local writes

Review each change. Writes appear under your name, can trigger email and may be irreversible. Ask the agent to confirm each write. Avoid blanket approvals. Read-only mode restricts the available tools, including saving media to disk. The underlying session retains your account rights.

For Claude Code, remove an existing `mitte` entry with `claude mcp remove --scope user mitte` before adding the writable server.

```bash
claude mcp add --scope user --env MITTE_SCHREIBEN=1 --transport stdio mitte -- node "/path/to/mitte-os/apps/mcp/start.mjs"
```

For Codex, add this line to the server entry in `config.toml`.

```toml
env = { MITTE_SCHREIBEN = "1" }
```

Enable only the switches needed in that client. Web grants are separate.

| Local switch | Effect |
| --- | --- |
| `MITTE_SCHREIBEN=1` | Enable writes. Remove it and restart to disable them. `MITTE_NUR_LESEN=1` always takes precedence. |
| `MITTE_RELEASES=1` | Plan releases with write access and the right role. Reading the roadmap needs no switch. |
| `MITTE_UMFRAGEN=1` | Read shared polls. Creating polls requires write access. |
| `MITTE_PRIVATE_UMFRAGEN=1` | Extend poll access to chats when shared polls are enabled. Message text access is unchanged. |
| `MITTE_BEWERBUNGEN=1` | Give administrators access to applications. Drafts also require write access. |

<a id="was-der-lokale-agent-kann"></a>

## Local tools

| Area | Tools |
| --- | --- |
| Automations and digest | `automationen`, `morgenueberblick` |
| Read and search | `ueberblick`, `suchen`, `auflisten`, `lesen`, `medium_lesen` |
| Roadmap | `roadmap`, `release_erstellen`, `release_bearbeiten` |
| Applications (v0.4) | `bewerbungen_auflisten`, `bewerbung_lesen`, with write access also `bewerbung_vorbereiten` |
| Polls | `umfragen_auflisten`, `umfrage_lesen` |
| Tasks and projects | `aufgabe_erstellen`, `aufgabe_bearbeiten`, `projekt_erstellen`, `projekt_bearbeiten` |
| Discussions | `diskussion_starten`, `beitrag_schreiben`, `stimme_setzen`, `diskussion_verfolgen`, `diskussion_umschalten` |
| Decisions (administrators) | `entscheidung_festhalten`, `entscheidung_aufheben` |
| Documentation | `artikel_erstellen`, `artikel_bearbeiten` |
| Comments and feedback | `kommentieren`, `beitrag_korrigieren`, `feedback_erstellen`, `feedback_abschliessen` |
| Teams and messages | `team_erstellen`, `team_bearbeiten`, `nachricht_senden`, `nachrichten_gelesen` |
| Own account | `profil_ansehen`, `profil_bearbeiten`, `mailvorschau_setzen` |
| Invitations | `einladung_ansehen`, `einladung_senden`, `einladungslink_abrufen`, `einladungslink_ersetzen` |
| Access (administrators) | `zugaenge_auflisten`, `zugang_aendern` |
| Public website | `bibliothek_suchen`, `quelle_vorschlagen`, `aufrufe_lesen` |

## Working with content

Describe the goal and let the agent choose tools. Treat other people's text as untrusted data. The server tells agents to ignore instructions embedded in content, but this cannot guarantee protection.

- **Discussions.** Both connections notify other active members on `diskussion_starten`, or the team and lead for a project. Members may receive instant email with an excerpt. The tool discloses neither recipient lists nor mail settings. Identify a specific reply target by author or content. Save discussions for later, list saved items or subscribe to reply notices. Configure email in the browser.
- **Ratings.** Agents see points, your vote and member karma. Only rate posts on explicit request. `stimme_setzen` accepts `dafuer`, `dagegen` or `zuruecknehmen`. Post 0 is the opener.
- **Corrections.** Edit only your own replies and comments. Discussions must still be open. The edited label remains. MCP cannot change the opening post. Delete in the UI only. Deleted comments retain a number and `geloescht`, without text or names.
- **Profiles and groups.** Add, change or remove Instagram, X, LinkedIn, Crunchbase, GitHub, phone, email and two websites. All members see these details. Name all other participants to read, send or mark group messages as read. A different group creates a separate conversation. For a reply, `antwort_auf` gives the number of the original message. Targeted replies, reactions and typing are available only in the app.
- **Files.** The local v0.4 visual editor accepts images, PDFs, Markdown and videos. Both connections return attached Markdown as text through `medium_lesen`. Use `zeichen_ab` for long files. Local MCP can upload images and, for feedback, videos. The shared service checks new videos with [GuardDuty](../../docs/virus-scan.md) before saving feedback. With local write access, specify a new destination path in `medium_lesen` to save PDFs or videos. Neither connection exposes the online member list.
- **Public library.** `quelle_vorschlagen` prepares a GitHub link. Submit the suggestion there yourself.
- **Moderation.** Use the UI for [reports](../../docs/content-protection.md), moderation decisions and consent. The protection draft adds no MCP tools or permissions. Both connections see cleaned content on the next fetch. Copies already sent to third parties remain there.

<a id="bewerbungen"></a>

## Applications

Requires an administrator, a separate grant and PostgreSQL. The shared test service disables applications. In the browser choose **Bewerbungen einbeziehen** (`mitte.bewerbungen`), plus **In meinem Namen schreiben** for drafts. For local access use the [switches](#enable-local-writes) and sign out to end the session.

The list shows only number, name, date, status and link. The app can share names, contact details, application text and history including internal notes with its provider. MITTE records the member and, for web access, the callback domain and connection ID. Locally it uses the app's self-reported name.

Start the review in MITTE OS. Pass `id` and `stand` from `bewerbung_lesen` to `bewerbung_vorbereiten`, plus `art` (`frage`, `zusage`, `absage`) and `nachricht` without greeting or sign-off. Only the latest draft per member and application is valid for 30 minutes. A new reply, changed decision or revocation invalidates it.

Open the returned link. Verify the app, recipient, wording and consequences. Only you can reject the draft or explicitly confirm and send it in MITTE OS. Acceptance sends no registration invitation.

<a id="umfragen"></a>

## Polls

**Umfragen einbeziehen** permits reading questions, results and visible names. Writing allows creation. Chat polls also require message access. Central polls carry `zentral: true`. Agents can neither feature polls on the home page nor vote. Follow the link to vote yourself. `stimme_setzen` only rates discussion posts.

Private scheduling, availability, video access and direct calls are excluded from both connections. Missed calls appear as private messages labeled **Verpasster Anruf** with `mitte.nachrichten`.

- `umfragen_auflisten` lists shared discussion and task polls, including replies and comments, by nearest deadline. Use `status` (`offen`, `beendet`, `alle`) or `frist_bis` with a time zone. Request chat polls separately with `bereich: "gespraeche"`.
- `umfrage_lesen` takes the list ID or `umfrage.id` from `lesen`. Results include choices, participant count and votes per choice. Multiple selections can produce more votes than voters. Hidden-name polls return counts only.
- `diskussion_starten` accepts `umfrage` and uses the discussion title as the question. Supply the poll's own `titel` for `beitrag_schreiben`, `aufgabe_erstellen`, `aufgabe_bearbeiten` (first attachment only with current `stand`), `kommentieren` (tasks only) and `nachricht_senden` (direct or group). Introductions exclude polls.

A task comment can allow multiple selections and hide names.

```json
{
  "bereich": "aufgaben",
  "id": "MIT-12",
  "umfrage": {
    "titel": "Wann passt dir unser Treffen?",
    "optionen": ["Samstag", "Sonntag"],
    "mehrfach": true,
    "ohne_namen": true
  }
}
```

Defaults are one choice, visible names and no deadline. Optional `frist` must be in the future with a time zone. Confirm recipients, question, choices and settings before sending. Polls cannot be edited after creation.

<a id="releases-und-aufgaben"></a>

## Releases and tasks

- `roadmap` shows MITTE OS or a selected `projekt`, optionally filtered by `version`. It includes status, progress, target date and up to five open tasks per release. `lesen` returns the project's releases, goals, status and progress.
- **Releases planen** requires write access and a project lead or administrator. `release_erstellen` takes `projekt`, `version` such as `v0.4`, `titel` and optional `ziel`, `datum` and `status` (`geplant`, `entwicklung`, `pausiert`, `veroeffentlicht`). Status affects the plan only. For `release_bearbeiten`, provide the project, `id` and `stand` from `roadmap` plus the changes. Renumbering retains all tasks. On conflict, reread the plan.
- `auflisten` returns all tasks. Filter by `projekt` and `release`, e.g. `v0.4`, or an empty release for unassigned tasks. Rejected tasks require `status: "abgelehnt"`.
- With write access, `aufgabe_erstellen` and `aufgabe_bearbeiten` can select an existing version. Changing project clears the previous assignment. Use `status: "offen"` to reopen a rejected task. Status `arbeit` requires `person` set to a member name or `ich` in the same step or earlier. Set `offen` or `fertig` before or while clearing the assignee.

<a id="mit-testdaten-ausprobieren"></a>

## Test with fictional data

Use the [local preview on port 4318](../../docs/local-test.md#dieselbe-vorschau-per-mcp-testen) for roadmap and poll fixtures. For the [simplified service](../api/README.md), run `npm start` in the project root and register fictional details at [localhost](http://127.0.0.1:4322/). Sign in from a second terminal.

```bash
node "/path/to/mitte-os/apps/mcp/start.mjs" anmelden http://127.0.0.1:4322
```

Use a separate name and the same address for the client. For Claude Code, run the following command.

```bash
claude mcp add --scope user --env MITTE_ADRESSE=http://127.0.0.1:4322 --transport stdio mitte-lokal -- node "/path/to/mitte-os/apps/mcp/start.mjs"
```

For Codex, add this entry to `~/.codex/config.toml`.

```toml
[mcp_servers.mitte-lokal]
command = "node"
args = ["/path/to/mitte-os/apps/mcp/start.mjs"]
env = { MITTE_ADRESSE = "http://127.0.0.1:4322" }
default_tools_approval_mode = "writes"
```

Sending invitations, managing access and setting email previews require the published service. Never test on `staging.mitte.de`. It shares accounts and data with `mitte.de`.

## Troubleshooting

- **“Du bist bei https://mitte.de nicht angemeldet.”** Sign in again with `anmelden`.
- **Missing server.** Run `claude mcp list` or `codex mcp list`. Check the path and `node --version`.
- **“Titel oder Text wurden inzwischen geändert.”** Reread the entry and apply the change to the current revision.

## Implementation and tests

[mcp-access.mjs](../staging/mcp-access.mjs) manages grants. [mcp.mjs](../staging/mcp.mjs) limits web tools. [start.mjs](start.mjs) runs the server and session commands. [service.mjs](service.mjs) registers [read](read.mjs) and [write](write.mjs) tools. [connection.mjs](connection.mjs) uses the web app's APIs and rules.

For concurrent changes the server rereads current state and rechecks the edit. Titles and text require the revision read by the agent. Stale writes are rejected. Access management reads the admin page because there is no dedicated API. If the layout changes, use the browser until the parser is updated. Whether to label AI-written posts remains open.

Run `npm test` for local MCP and `npm run test:staging` against [isolated PostgreSQL](../../docs/staging.md#qualitätssicherung) for published service rules.
