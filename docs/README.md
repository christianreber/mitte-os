# Engineering guides

| Task | Start here |
| --- | --- |
| Set up a workspace | [Local fixtures](local-test.md) · [Expo](../apps/expo/README.md) · [Shared Dev service](../preview/README.md) |
| Change a client | [Expo rollout](expo-rollout.md) · [Browser](../apps/web/) · [macOS](../apps/macos/) · [Windows](../apps/windows/) |
| Plan a MITTE OS app | [Entwicklung product brief](apps/development/README.md) · [MITTE accounts and OpenCode integration](apps/development/architecture.md) |
| Maintain installed iPhone clients | [Authentication](iphone-access.md) · [Data and fallback](iphone-data.md) |
| Check access and privacy | [Permissions](permissions.md) · [Passkeys](passkeys.md) · [Content protection](content-protection.md) · [MCP](../apps/mcp/) |
| Rehearse a release | [Checks and promotion](../CONTRIBUTING.md#release-process) · [Operations](staging.md) · [Release approval](approval.md) |
| Protect stored data | [Backups and recovery](data-backup.md) · [Upload scanning](virus-scan.md) · [Report a vulnerability](../SECURITY.md) |

Keep the owner guide for each topic up to date and link to it from other guides. For architecture decisions, record the alternatives, rationale and unresolved objections.

Start each MITTE OS app on a short-lived branch from `dev` using the `app/` prefix, for example `app/entwicklung`. Follow the existing [branch and review process](../CONTRIBUTING.md#branches-and-pull-requests).
