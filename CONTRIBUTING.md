<a id="an-mitte-os-mitarbeiten"></a>

# Contributing to MITTE OS

Start with a specific use case. Who is affected, what is difficult today, and how can a reviewer tell that the change works? Link the MITTE OS task when available. Describe the goal so that someone without workspace access can follow it.

<a id="verantwortung-für-code"></a>

## Contributor responsibilities

Read the [code of conduct](CODE_OF_CONDUCT.md) and [security policy](SECURITY.md). Report sensitive issues privately through the channels they describe. If you find suspicious code, avoid running it and use the [confidential reporting process](docs/content-protection.md).

Submit your own work or code you have permission to use. Credit sources and include the applicable licenses. Hidden access paths and malicious functionality are prohibited. The same rules apply to AI-generated changes. Have a second person review the change before release.

Use fictional accounts and synthetic data. Keep credentials, private logs, personal information and real membership applications out of GitHub, including screenshots and test output.

## Language and compatibility

Use English for source code, identifiers, comments, tests, new file and directory names, branch names, commit messages, pull requests and developer documentation. Keep the interface, member communications, help text and public content in German. Tests should still assert the German text that users see.

Keep existing API routes, payload fields, database names, storage keys, deep links and other published contracts compatible. Introduce a migration and test the transition before renaming a persisted or externally visible identifier. Older clients must keep working during the rollout.

## Branches and pull requests

The only long-lived branches are `dev`, `staging` and `main`. Changes move through them in that order.

1. Create a short-lived topic branch from the latest `dev`, for example `discussion-read-state`. Keep each pull request focused on one change.
2. Open the pull request against `dev`. Include the [review checklist](#review-checklist), reproducible test steps and results. During the [temporary Expo rewrite pause](docs/staging.md#ci-and-deployment), review the diff and local test results before merging. Check the Expo run on the merged commit before deploying to dev.
3. Delete a topic branch only after its work has been fully merged, no open pull request depends on it and no work remains on the branch.
4. Promote a tested release candidate from `dev` to `staging`. Follow the [release process](#release-process) before promoting it to `main`.

<a id="lokal-prüfen"></a>

## Local testing

The web app requires Git and Node.js 24 or later. Run these commands from the repository root.

```sh
git submodule update --init sources/mitte.de
npm ci --ignore-scripts
export MITTE_WEBSITE="$PWD/sources/mitte.de/website"
```

Start with the affected flow. For example, run `node --test tests/events.test.mjs` to check event rules and `node tests/events-browser.mjs` with the local database below to test the interface in Chrome. The [local preview](docs/local-test.md) provides test accounts. Follow the [Expo guide](apps/expo/README.md) for the shared app. Point native builds at the isolated test service before signing in.

For changes to permissions, email or authentication, run the relevant PostgreSQL tests too. For a full local run, use `npm test` followed by the block below in the same terminal. This starts a temporary database on a local socket. Tests create their own accounts and intercept email. To run just one database test, replace the two npm commands inside the block with a command such as `node --test tests/events.staging.mjs`.

```sh
(
  set -eu
  export PATH="$(pg_config --bindir):$PATH"
  MITTE_TEST_SOCKET="$(mktemp -d /tmp/mitte-test.XXXXXXXX)"
  export MITTE_TEST_SOCKET MITTE_TEST_PORT=55892
  export PGDATA="$MITTE_TEST_SOCKET/database"
  initdb -A trust --encoding=UTF8 --locale=C
  pg_ctl -l "$MITTE_TEST_SOCKET/server.log" -o "-h '' -k $MITTE_TEST_SOCKET -p $MITTE_TEST_PORT" start
  trap 'pg_ctl -m fast stop && rm -rf "$MITTE_TEST_SOCKET"' EXIT
  npm run test:staging
  npm run test:browser
)
```

[CI](.github/workflows/checks.yml) tests the desktop app against the new web service on Apple Silicon, Intel Macs and Windows x64 and ARM64. Depending on the [scope of the checks](docs/staging.md#ci-and-deployment), it also covers earlier versions and Windows installation. Fetch the release tags before comparing versions. On a Mac with PostgreSQL, run the compatibility suite locally with these commands.

```sh
(
  set -e
  cd apps/desktop
  npm ci --ignore-scripts
  ./node_modules/.bin/install-electron
  npm run test:compatibility
)
```

<a id="schrift-im-arbeitsbereich"></a>

## Workspace typography

- Use the system font defined in `apps/web/base.css`. Keep `font-synthesis-weight: none` in effect for new views, dialogs and buttons so Chrome on macOS cannot artificially thicken glyphs.
- Use the shared `strong` rule at weight 460 for list titles such as tasks and releases. Keep descriptions at 400 and headings at 550. Preserve intentional emphasis such as unread posts.
- Compare the result with the task list in Chrome and Safari on macOS at narrow and wide widths. Inspect the computed font properties in developer tools. For new lists, extend the comparison in `tests/browser.mjs` and run it against the local test database.

<a id="änderungen-prüfen"></a>

## Review checklist

Describe each relevant case in the pull request with brief steps and results. For visual changes, include before and after screenshots with synthetic data where useful.

| Area | What reviewers should verify |
| --- | --- |
| Interface | Narrow and wide layouts, keyboard navigation, clear controls, empty lists and long text. |
| Input | Drafts survive synchronization and network failures. Repeating an action creates no duplicate entry. |
| Permissions and email | An unauthorized member cannot read restricted data through the API. Email tests show recipients, contents and the triggering action. |
| Shared data | Old and new clients can read and update the same records without dropping unfamiliar fields. Concurrent edits are preserved or lead to a clear conflict message. |
| [AI apps via MCP](apps/mcp/) | Check both local and web access for every code change. Verify results, links, permissions, read-only access, separate grants and revocation as applicable. |
| Desktop | An open app detects interface changes and protects drafts, transfers in progress and the active session. |

Complete **Impact on AI apps (MCP)** in the [PR template](.github/pull_request_template.md) for every code change. Explain the effect on each access method, even if neither changes. Check new tools with existing grants first, then with new grants. Existing grants must never silently gain privileges. Update the [guide](apps/mcp/README.md), [local tests](tests/mcp.test.mjs) and [web access tests](tests/mcp-access.staging.mjs) as needed. The full suite covers both access methods. A documentation-only check verifies the local tool list.

<a id="staging-und-veröffentlichung"></a>

## Release process

1. **Development.** Validate the merged change on [dev.mitte.de](https://dev.mitte.de/). Use only its [isolated database and test profiles](preview/README.md). Keep outbound email disabled and production secrets out of this environment. Test delivery, deletion and other destructive scenarios locally.
2. **Staging.** Promote the release candidate to `staging` for a rehearsal of the exact production release. After the checks and deployment succeed, compare the [deployed revision](https://staging.mitte.de/gesundheit/version) with the tested commit. Check [service health](https://staging.mitte.de/gesundheit) and the affected views. Keep production jobs and public side effects under a single owner. Staging must never run a second copy of a scheduled production job or duplicate a public action.
3. **Live data.** [Staging](https://staging.mitte.de/) and [production](https://mitte.de/) share real accounts, files and content. Opening a discussion can change its read state. A post may appear in a live digest, and [staging email](docs/staging.md#staging-email) can reach real members. Never use staging for test posts, deletions or delivery tests.
4. **Database changes.** Add sequential migration files under `apps/staging/migrations/`. Leave released migrations intact. Test both versions with synthetic data and plan how the old client and service will keep working. Before applying a migration to the shared database, obtain separate approval, verify a current backup and confirm the recovery procedure. A branch merge grants no database approval.
5. **Production.** Obtain explicit production approval for the tested release before merging `staging` into `main`. If the candidate changes, rehearse it again. Follow the [operations guide](docs/staging.md) to verify the deployed revision and the affected flow on [mitte.de](https://mitte.de/).
6. **Follow-up.** Update the related task and thank contributors in the pull request. Summarize follow-up changes, tests and release status. Link the deployed commit and any changelog entry. Apply the [topic branch cleanup rules](#branches-and-pull-requests).

<a id="changelog-und-öffentliche-updates"></a>

## Changelog and public updates

[Release notes](apps/web/release-notes.js) feed the internal changelog, morning briefing and [public updates](https://mitte.de/updates/). Set the order of versions first. Setting `oeffentlich: true` publishes every entry for a version, including GitHub names and references. Write plain text and store references separately.

A contribution can appear under a public GitHub name with `nurInitiale: true` while photo consent is pending. The service and changelog then display only the initial. Remove this flag only after consent and account mapping are confirmed.

For a first contribution, an administrator verifies the MITTE account mapping and photo consent with the contributor. Store the lowercase GitHub username once in `mitte.konto.beitragskonto`. A self-reported profile link is insufficient. The website displays the current profile photo as a 96 × 96 pixel thumbnail only for a public contribution. Set the mapping to `NULL` to remove it. Keep photos, account numbers and internal image URLs out of the repository.

After staging deployment, run `node tests/post-images.mjs` to check every entry and image without signing in. Resolve missing mappings before promotion. After release, run `node tests/post-images.mjs https://mitte.de` once the public version list is current.

Use `vorschau: true` for previews. The in-app release announcement uses `currentVersion`. Only groups with a date and summary appear in the morning briefing. The icons in `auswahl` select three featured contributions for the website. Compare `/updates/` with `/os/neuigkeiten` and run `node --test tests/updates.test.mjs tests/personal.test.mjs` after changes.
