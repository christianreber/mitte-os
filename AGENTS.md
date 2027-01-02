# Working on MITTE OS

These rules apply to the entire repository. Read [CONTRIBUTING.md](CONTRIBUTING.md) and the affected tests before changing code.

## Branches and deployment

Keep exactly three long-lived branches. Feature work starts from `dev`. Open a short-lived topic branch only when needed and target `dev` with its PR. Remove it once the work has landed and no other PR or deployment depends on it. Protect unmerged work, historical release tags and active review branches. Never use a permanent branch per feature, platform or testing tool.

| Branch | Site | Purpose |
| --- | --- | --- |
| `dev` | [dev.mitte.de](https://dev.mitte.de) | Development with [isolated PostgreSQL and test profiles](preview/README.md), dedicated storage and an in-memory mailbox. Never copy production data, credentials, sessions or email delivery configuration here. |
| `staging` | [staging.mitte.de](https://staging.mitte.de) | Pre-production rehearsal with real production data. Test the exact release candidate, build and start commands, health checks and rollback plan. Do not duplicate production jobs. |
| `main` | [mitte.de](https://mitte.de) | Approved production releases only. |

Promote reviewed changes from `dev` to `staging`, then the verified tree from `staging` to `main`. Recheck the diff and the deployed version at each step. A production release requires explicit approval. Treat every staging interaction as a real action, including read receipts. Use only synthetic local or development data for write, delete, notification and mail tests.

## Language and implementation

- Write code in English across all platforms. This includes identifiers, comments, filenames, directories, test names, scripts, new branch names, commit messages, developer documentation and PR descriptions.
- Preserve German product copy and content. Keep existing API and database contracts, stored keys, public links and integration identifiers compatible until a separately reviewed migration changes them. Never rewrite a released migration or rename a required status check in isolation.
- Define the observable goal. Reproduce defects with synthetic data and add a regression test. Make small changes and reuse existing components, accessibility support and [selection controls](README.md#selection-controls).
- Check read and write permissions on the server. Show recipients and content before sending or granting access. Label internal notes, preserve input on errors and make recovery clear.

## Roadmap

- Before starting, look for the matching task in the [roadmap](https://mitte.de/os/aufgaben/roadmap). Reuse it or create one for a new independent assignment in the right project.
- Mark it **In Arbeit** when work starts. Record the responsible person without replacing existing assignments. Link it to the agreed release and review that choice as scope changes. Move it only after an explicit decision.
- Mark work **Erledigt** once implemented and verified. If delivery is in scope, verify the target site first. Track release status separately.
- Record blockers and the next step. Reopen incomplete work. Use **Abgelehnt** only for an explicit rejection.
- Use the UI or authorized MCP connection. Verify saved status and release. Include task numbers in PRs and report any updates blocked by missing access.

## MCP and permissions

- Review both [local and web MCP access](apps/mcp/) with every code change. Explain the effect on fields, statuses, links, rights, automations and tools in the PR, including why a change has no impact.
- Use the same business rules as the UI. Never silently extend grants. Check read rights, writes and private messages separately. Update tools, descriptions, examples and tests as needed.
- Check allowed access, denial and revocation with fictional accounts. For web integration changes also check redirects on both public service domains.

## Verification and release

- Follow [workspace typography](CONTRIBUTING.md#workspace-typography). Use the shared list-title weight and check that the browser does not synthesize bold text.
- Test success, access denial, repeated input, loss of connection, two concurrent windows and the previous client. Check narrow and wide layouts, the keyboard and desktop. Preserve drafts, focus and reading position.
- Cover changes that arrive while someone is writing, such as a recipient leaving. Never derive the audience or a storage key from whatever data is left. Check links and administration under the limits of each site, because dev and staging block some endpoints.
- Measure bundle size and release data on a fresh web export. After a rollout, check version and health several times with pauses, since a first success can still be followed by errors.
- Run the [relevant checks](CONTRIBUTING.md#local-testing) and report omissions. Review the full diff and exclude secrets, personal data and real accounts from test material, logs and images.
- Review README, handbook, public guidance and affected MITTE OS articles before each PR. Describe documentation impact, fixes, tests and the deployment environment.
- After confirmed delivery, credit contributors and link the deployed commit and changelog where available. Draft any public comment until authorized to post.
- Keep migrations sequential under `apps/staging/migrations/`. Test old and new states with synthetic data. A staging merge never authorizes a shared database change. Require separate approval, a verified backup and a recovery plan.
