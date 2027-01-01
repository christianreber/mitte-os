## Goal and task

<!-- Describe who benefits and how. Link the MITTE OS task when available. Use English for the PR and German for user-facing copy. -->

## How to verify

<!-- Give the starting state with synthetic data, steps, expected behavior and actual results. Include safe screenshots for visual changes. -->

## Quality checks

<!-- Remove irrelevant checks. List commands, results, skipped checks and known limitations. -->

- [ ] Added or updated relevant tests and recorded the results below.
- [ ] Checked narrow and wide layouts, keyboard access, error handling and preservation of user input.
- [ ] Verified permissions, recipients and email locally with fictional accounts.
- [ ] Checked concurrent updates, older data, client compatibility and desktop behavior.
- [ ] Reviewed the full diff and images for private data and credentials.

## Impact on AI apps (MCP)

<!-- Required for every code change. Explain what changes for local and web access or why both are unaffected. Include supporting tests. -->

- [ ] Reviewed both access methods, including new fields, status values, links and automation.
- [ ] Kept tools and documentation in sync and verified that existing grants gain no privileges.
- [ ] For permission changes, tested reading, writing, private content and revocation with fictional accounts.

## Release notes and rollback

<!-- Describe compatibility, data changes, rollback and a short German changelog suggestion. State which environment you verified. -->

- [ ] Reviewed the README, handbook, public instructions and relevant MITTE OS help articles. Listed updates or explained why none are needed.
- [ ] For schema changes, tested old and new versions locally and documented the backup, restore path and separate migration approval.

Topic branches target `dev`. Use isolated synthetic data on [dev.mitte.de](https://dev.mitte.de/), with outbound email disabled and no production secrets. Promote the tested candidate through `staging` for an exact release rehearsal. **Staging shares production data.** Avoid test writes, duplicate public actions and extra scheduled jobs. Merging into `main` requires explicit production approval. Delete a merged topic branch only if no open PR depends on it and no work remains.
