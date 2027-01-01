# Isolated Expo development service

[dev.mitte.de](https://dev.mitte.de) runs the `dev` branch. Only use fictional information and files. The virus scanner is a test double. The service has no external mail delivery, live video credentials, production MCP access or downloads. The test mailbox is in memory. All session cookies are host-only and require HTTPS.

## Sign in

When enabled, **Mit mitte.de anmelden** opens the normal first-party sign-in. Enter the private preview code once to activate a personal test profile. The profile starts as a member with a generated name and a fictional email address. Consent in development is separate. A production login does not copy the member's name, email, roles, password, tokens or content into development. The signed proof carries a stable, dev-specific pseudonym, which should be treated as personal data.

**Mit einem Beispielkonto testen** keeps the private code and four shared accounts available for testing. Kim can review applications, Max and Lea are members, and Jonas starts at consent. Access to the code allows access to these shared profiles, including the test administrator. Share it only with invited testers. A new code does not remove previously activated personal profiles.

Sign-out revokes the current dev grant. Dev sessions last at most eight hours and end on restart. Sign-out on either site leaves the other site's session independent. An inactive live account cannot start another dev session. To disable shared login, remove the public verification key and restart dev. Keep the disk attached.

## Runtime and data

Use a single unprivileged Linux x64 Node 24 service in Frankfurt, built with `bash preview/build.sh`, started with `bash preview/start.sh` and monitored at `/healthz`. Set `PORT` and `PREVIEW_CODE_HASH` (the SHA-256 digest of a random access code with at least 128 bits of entropy). Never link a live or staging environment group. Only the gateway listens publicly. The internal service and PostgreSQL use loopback and a private Unix socket, respectively.

Without a disk this is a disposable preview. A process restart or cold start resets all data and shared sign-in is disabled. Upgrading a running ephemeral instance starts from fresh fixtures. It does not import unsaved data from the old instance.

For persistent Dev, mount a dedicated Render disk at `/var/data`, set `PREVIEW_DATA_DIR=/var/data/mitte-dev` and set `PREVIEW_INITIALIZE=1` for the first boot only. Remove the initialization flag once the seed completes. Subsequent boots verify the mount, ownership, database major version and cluster identifier before loading the existing accounts. A failed initialization or unknown disk requires inspection. Never clear or reinitialize it automatically. Profile changes, shared content and uploaded test files survive restarts. Session tickets and intercepted mail do not. Keep free disk space under observation. A disk survives restarts but is not a backup. Snapshot it before database upgrades. Test a restore into a separate dev service before relying on it.

## Identity boundary

- Deploy `worker.mjs` as `mitte-os-expo-vorschau` on the single custom domain `dev.mitte.de`. It only proxies the dedicated Render hostname. The only cross-origin write it accepts is a form POST from `https://mitte.de` to `/__preview/finish`.
- After approval, deploy `identity-worker.mjs` as a separate production-controlled Worker with a service binding named `MITTE` to `mitte-de`. Bind exactly `https://mitte.de/os/dev-login`, without a wildcard. Disable workers.dev, preview URLs and request-body logging. Never put its secrets in dev, CI output or the repository.
- Store a P-256 signing key (base64url PKCS#8 DER) as the identity Worker's `SIGNING_KEY` and an independent 32-byte random base64url secret as `SUBJECT_KEY`. Preserve the subject key across signing key rotations. Only the paired public key (base64url SPKI DER) goes to the dev service as `PREVIEW_SSO_PUBLIC_KEY`. Publish it after the workers and disk have been verified.
- The identity Worker passes only the existing website session cookie to the production service's `GET /api/sitzung`. It returns a signed proof valid for 60 seconds via a fixed form POST. The verifier checks the issuer, audience, expiry and single-use browser challenge. Invitations expire after ten minutes. The test database contains only the pseudonym-to-test-profile mapping. No production schema or application migration is required.

## Verification and rollback

Run `node --test preview/*.test.mjs`. After installing the embedded PostgreSQL package as in `build.sh`, run `node preview/storage-restart.mjs`. This creates a private temporary directory and tests sample accounts, concurrent first sign-in, ordinary member rights, consent, profile edits and file persistence across two boots. It uses no external database.

Check the deployed commit and service health. Test both a fresh login and an existing dev profile in a browser. Verify that sign-out, rejected proofs, tasks, projects, messages and applications work. To roll back, remove the public key first and retain the disk. Remove only the new exact production route and identity Worker if necessary. Revert to a compatible service revision without changing the existing website or staging routes.

Use the regular service entry point for promotion through staging and main. Never run this preview or its test fixtures on either branch.
