# MITTE OS

[MITTE](https://mitte.de/) is a workspace for proposing ideas, organizing projects and recording decisions. Members can participate without writing code. AI apps can research, compare proposals and highlight objections. People make the decisions.

[Member handbook](https://mitte.de/os/wissen) · [What's new](https://mitte.de/os/neuigkeiten) · [Public updates](https://mitte.de/updates/) · [Contributing](CONTRIBUTING.md) · [Engineering guides](docs/README.md)

## Start developing

Use Node.js 24 or later. Run these commands from the repository root.

```sh
git submodule update --init sources/mitte.de
npm ci --ignore-scripts
export MITTE_WEBSITE="$PWD/sources/mitte.de/website"
```

- **Expo design work** — Follow the [shared web, iOS and Android guide](apps/expo/README.md) to start the isolated PostgreSQL preview, build the app and test it in a browser. Use the same preview for administrative workflows.
- **Classic browser client** — Run `npm start`, then open [localhost](http://127.0.0.1:4322/). This [SQLite prototype](apps/api/README.md) has limited access controls. Use fictional data and keep it on loopback.
- **Tests** — Run `npm test` for the repository tests. The [local testing guide](CONTRIBUTING.md#local-testing) covers the isolated database, browser and desktop suites.

## Development and releases

| Branch | Site | Data and delivery |
| --- | --- | --- |
| `dev` | [dev.mitte.de](https://dev.mitte.de/) | Expo, existing MITTE sign-in, persistent [test profiles](preview/README.md) and an in-memory mailbox |
| `staging` | [staging.mitte.de](https://staging.mitte.de/) | Production rehearsal with **real accounts, files, read receipts and email** |
| `main` | [mitte.de](https://mitte.de/) | Production. Explicit approval required |

Start a short-lived branch from `dev` and open a PR against `dev`. Follow the [release process](CONTRIBUTING.md#release-process) before promoting a tested candidate. Never test writes or deliveries with real data. A merge alone grants no permission to migrate the shared database.

<a id="architektur-der-geschlossenen-beta"></a>

## How the workspace fits together

| Area | Implementation |
| --- | --- |
| Website and sign-in | Cloudflare serves the [public site](https://github.com/christianreber/mitte.de/tree/main/website) and routes workspace requests to Render. The [Dev gateway](preview/README.md) isolates test data. |
| Clients | [Expo](apps/expo/) shares one app across web, iOS and Android. The [classic client](apps/web/) still supports the [Mac](apps/macos/) and [Windows](apps/windows/) shells. [Rollout checks](docs/expo-rollout.md) cover compatibility and fallback. |
| Application service | The [Node.js service](apps/staging/service.mjs) enforces [permissions](docs/permissions.md), uses Supabase for authentication and stores versioned records in PostgreSQL. [Passkeys](docs/passkeys.md) are optional. Installed iPhone clients retain [access](docs/iphone-access.md) and [data](docs/iphone-data.md) APIs. |
| AI apps | The [MCP guide](apps/mcp/) describes local and web access, granular grants, private content and revocation. |
| Meetings and files | LiveKit handles calls and meetings. The [operations guide](docs/staging.md) covers recordings, email and calendar replies. [Upload scanning](docs/virus-scan.md) and [backups](docs/data-backup.md) use separate storage and permissions. |

<a id="im-arbeitsbereich-mitmachen"></a>

## Working in MITTE OS

Start at [Start](https://mitte.de/os/start). Introduce yourself under **Vorstellungen**, reply to a discussion or offer help under **Aufgaben → Mithelfen**. The inbox groups activity by topic. Private and group messages have their own unread counts. Members can plan meetings, attach polls, edit shared articles and track releases on the roadmap.

[Account security](https://mitte.de/os/konto/sicherheit) covers passkeys, recovery codes and other sessions. [Notification settings](https://mitte.de/os/konto/benachrichtigungen) control email and alerts. See [roles and permissions](docs/permissions.md) for access and account deletion, and [content protection](docs/content-protection.md) for reports, consent and withdrawal. Reviewing an application and sending an invitation are separate actions.

<a id="gestaltung-von-auswahlfeldern"></a>

## Selection controls

Keep single-choice fields consistent with the project team selector. Use labelled controls, keyboard navigation, Enter to confirm and Escape to cancel. Mark the current value and open menus without moving the page. Give icons accessible names. Check focus and menu bounds at narrow and wide widths.

Use the [shared Expo choice component](apps/expo/src/components/choice.tsx). In the classic client use a labelled `<select>` with the shared [selection behavior](apps/web/selection.js) and [styles](apps/web/selection.css). Agree on exceptions before implementing them. See [workspace typography](CONTRIBUTING.md#workspace-typography).

<a id="lizenz"></a>

## License

The core team is tracking the MITTE OS license decision in MIT-03. Third-party assets and libraries retain their own licenses.
