# Permissions and responsibility

[Architecture](../README.md) · [Operations](staging.md) · [Content reports](content-protection.md)

The [server rules](../apps/staging/rules.mjs) are authoritative. The [local prototype](../apps/api/README.md) lacks full enforcement. See also the [access checks](../apps/staging/access.mjs) for invitations and account blocks.

## Roles and actions

An active account makes you a member. On [first startup](../apps/staging/start.mjs), the address in `MITTE_STAGING_VERWALTUNG` receives administrator privileges. The UI cannot grant or remove them. Leading a project confers release planning rights for that project. Editing its other details still depends on the team and administrator rules.

| Action | Member | Administrator |
| --- | --- | --- |
| Invite members | Yes, resend own pending invitations | Yes, resend any pending invitation |
| Block or unblock accounts | No | Other accounts only |
| [Delete own account](#delete-your-account) | Yes, on mitte.de | No |
| Read, edit or delete [applications](../apps/staging/applications.mjs) | No | Yes |
| Set up, rename or remove [passkeys](passkeys.md) | Own only | Own only |
| Edit a team or a project with a team | Team members only | Yes |
| Edit a project without a team | Creator only | Yes |
| Remove or change a project's team | No | Yes |
| Plan or edit releases | Project lead only | Yes |
| Edit, assign to a release, reject or reopen tasks | All tasks | All tasks |
| Edit an open discussion's initial post without a poll | Own only | Own only |
| Edit comments and replies | Own only, discussions must be open | Same |
| Delete comments and replies | Own only, discussions must be open | Any, including closed discussions |
| Close or reopen a discussion | Author of initial post only | Yes |
| Start [recording an event](staging.md#aufnahmen-von-terminen) | Anyone in the call | Same |
| View or download a recording as MP4 | Invitees only | Same |
| Stop a recording | Person who started it only | Same |
| Delete a recording for everyone | Recorded participants only | Same |
| Record or reopen a decision | No | Yes, recording requires reasons |

Introductions stay open. Only administrators can change a recorded decision by reopening and recording it again. The earlier decision stays in the history.

Deleting a comment or reply removes its text, poll, votes and attachment references. A placeholder preserves links to later contributions. When administrators delete someone else's comment, the internal log records time, account and location without content. This action is unavailable for initial posts, tasks, articles and messages. The [content protection draft](content-protection.md) provides a separate temporary block and a reasoned decision by an administrator independent of the author and reporter.

The shared test service blocks applications and supports sign-in with existing passkeys.

<a id="welche-rechte-haben-verbundene-ki-apps"></a>

## AI app permissions

Each [MCP connection](../apps/mcp/) to `https://mitte.de/mcp` has its own grants. The [web service](../apps/staging/mcp.mjs) also checks the member's permissions. Retrieved content may reach the AI provider.

| Browser grant | What the app can do |
| --- | --- |
| **Verbinden** alone | Read shared content and member profiles, including optional contact details. |
| **In meinem Namen schreiben** | Edit shared entries, reply and rate posts. Changes are visible immediately and may trigger email. |
| **Private Nachrichten einbeziehen** | Read direct and group conversations. With write access, also send messages and mark conversations as read. |
| **Umfragen einbeziehen** | Read polls, results and visible names. Creating polls requires write access. Chat polls also require access to messages. |
| **Releases planen** | Plan releases with write access as a project lead or administrator. |
| **Bewerbungen einbeziehen** (v0.4) | Administrators only. Read applications, contact details, history and internal notes. With write access, draft emails for personal confirmation in MITTE OS. |

[Applications](../apps/mcp/README.md#applications) always require a separate grant. Existing connections never gain rights automatically. Web MCP excludes invitations, account management, profile settings, local files, comment deletion and recording or reversing decisions, even for administrators.

Disconnect apps individually under [MCP-Verbindungen](https://mitte.de/os/verbindungen). New grants survive browser sign-out and expire 90 days after approval or the latest renewal. Legacy grants remain tied to the browser session for at most 31 days until reconnected. A password change, new authenticator app or account block ends all connections. Turn off the morning email separately under [Benachrichtigungen](https://mitte.de/os/konto/benachrichtigungen).

[Local MCP](../apps/mcp/README.md#local-tools) uses a separate session with the account's rights. Read access includes private messages. `MITTE_SCHREIBEN=1` adds tools including invitations and, for administrators, decisions. Applications require `MITTE_BEWERBUNGEN=1` as well as administrator status.

## Assign or return responsibility

- **Projects.** Any project editor can assign any active member without their acceptance. Select **Noch offen** to clear the assignment. The project returns to **Geplant** because every other status requires both a team and a lead.
- **Leads outside the team.** You can plan releases. To change other project details or return responsibility, ask a team member or administrator. For projects without a team, ask the creator or an administrator.
- **Tasks.** All members can take or reassign tasks. **In Arbeit** requires an active assignee. Set **Offen** or **Erledigt** before removing an assignment.
- **Blocked accounts.** Names stay on projects, tasks and teams. The team can reassign a project. Only administrators can edit a teamless project whose creator is blocked.

<a id="eigenes-konto-löschen"></a>

## Delete your account

Members confirm deletion under [Sicherheit](https://mitte.de/os/konto/sicherheit) using a password and app code or a passkey. The [service](../apps/staging/account-deletion.mjs) acts immediately. Deletion is irreversible. AI apps cannot delete accounts. Administrators are exempt because startup requires a designated administrator and the UI cannot remove that role.

| Area | Effect |
| --- | --- |
| Account | Deletes name, email, location, photo, contact details, preferences and the member's application and history. |
| Access | Removes sessions, passkeys, recovery codes, invitation link, AI connections and Supabase sign-in. |
| Contributions | Discussions, comments, articles, tasks, votes, sent messages and attachments remain. Names and @ mentions become **Ehemaliges Mitglied** with the account number. Automatically generated discussion quote headers change where the name and source map to the account. Free text, code samples and quoted words remain unchanged. |
| Chat reactions | Deletes the member's own reactions. |
| Teams | Removes the member. A team of one retains an unnamed place. |
| Projects and tasks | Unnamed assignments remain transferable as for blocked accounts. |
| Events | Cancels upcoming events the member organized and emails cancellations to calendar invite recipients. Removes the member from other upcoming events. Past events stay unchanged. |
| Recordings | The initiator or last person able to delete a recording must wait for recording and processing to finish. If no other active member can delete it, MITTE asks for separate confirmation. Without it, the account and recordings remain. Confirmation immediately blocks affected videos. The recording service removes files on its next sync. Downloaded copies remain. |
| Retention | The internal log retains the account number. [Backups](data-backup.md) may contain data for about 31 days. |

If Supabase is unavailable, the account still closes immediately. The primary service removes the photo and sign-in on its next hourly run. Administrators cannot reactivate a deleted account. Reinviting the same address creates an unrelated account.

## Open proposals

The rules above continue to apply pending a decision.

- Let a project lead outside the team step down independently while leaving other editing rights with the team.
- Let a proposed lead accept or decline. Keep the current assignment until acceptance.

The [discussion on decision-making](https://mitte.de/os/frage/36e387a5-b5d0-4e7c-bc52-e05c2464c1b3) covers team notification and who decides disputes.
