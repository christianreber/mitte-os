# MITTE development service

[dev.mitte.de](https://dev.mitte.de) serves the existing public website. Select **Anmelden** to sign in on mitte.de and enter the Expo web app on Dev. The first valid sign-in creates a separate test member with a fictional name and email address. Consent in development is separate. There is no shared password, extra access code, role selector or public access to fixture accounts. Every active MITTE account can use Dev. Use fictional data only.

The public pages come from the existing pinned website submodule. No request is proxied to production for site content or statistics. Public application pages can be inspected without signing in. Anonymous writes are blocked. Only use fictional test data.

Open [Projects](https://dev.mitte.de/os/projects) directly or follow an existing German project link. Both use Expo in the browser. Older comparison links no longer select a client. Pages outside the [Expo route map](../apps/expo/src/domain/routes.ts) and desktop shells still use the existing web client.

## Sign-in design preview

Open [the sign-in preview](https://dev.mitte.de/__preview/sign-in) to inspect the shared account forms without signing in. Use **Weiter** to see the second factor, **Passwort vergessen?** for recovery or **Konto erstellen** for the [registration form](https://dev.mitte.de/__preview/register). Edit the fictional details and try choosing a sample photo. Inputs and image previews stay in the browser. The preview never requests a passkey, submits a form, issues a session or sends mail. Use the normal **Anmelden** link on the Dev homepage to sign in through mitte.de.

## Login and privacy

The persistent preview adds a one-time set of fictional members, project work, discussions, introductions and articles. Each test profile gets seven assigned tasks and five sample conversations once. Sample authors have no sign-in credentials. Existing edits and deletions survive subsequent logins and restarts. Never restore a production backup into this service.

- The dedicated identity Worker on exactly `https://mitte.de/os/dev-login` uses the `MITTE` service binding to request only `GET /api/sitzung` from the official website Worker. The existing sign-in flow handles passwords, passkeys and authentication factors on the main site.
- Dev receives a signed, single-use, browser-bound proof valid for 60 seconds. Only a stable, dev-specific pseudonym associates a test profile with the original account. Treat that mapping as personal data. No production cookie, member ID, profile fields, roles, password or content are copied to dev.
- The dev Worker only proxies the dedicated Render hostname. The only cross-origin write it accepts is a form POST from `https://mitte.de` to `/__preview/finish`. Dev tickets are host-only, HttpOnly and valid for up to eight hours. Sign-out revokes the dev ticket. Restarting Dev ends its sessions. Signing out of one site leaves the other site's existing session independent.
- Outgoing mail is intercepted in memory. The virus scanner is a test double. Live video, desktop downloads, mobile API and hosted MCP access are disabled.

## Native sign-in during development

Expo defaults to the isolated Dev service. Local simulators can point at a loopback test server for fictional password sign-in. Production and staging are not native preview targets.

The app opens the system browser at `/__preview/app/start` with a random state and an S256 challenge. The existing browser-bound MITTE proof confirms the identity. The gateway returns a single-use code and the state to the fixed `mitte-expo://dev-login/` callback. The app checks the state and exchanges the code and verifier within 60 seconds at `POST /__preview/app/exchange`. The native HTTP cookie jar receives a normal secure, HttpOnly Dev ticket. No session is passed through a URL. The same revocation, restart, time limit and consent checks apply as on web. No change to the live Worker or the existing iPhone v1 contract is required.

Before native distribution, verify the browser return, passkeys, private cookies, sign-out and revoked sessions on physical devices. Keep Dev-only data isolated and check cancellation and expired return codes. Never use a production account in local fixtures.

## Deployment

Deploy `identity-worker.mjs` separately from the dev Worker. Use only the exact HTTPS route above, no wildcard or workers.dev endpoint. Keep a P-256 signing key (base64url PKCS#8 DER) in the identity Worker's `SIGNING_KEY` secret and an independent 32-byte random base64url secret in `SUBJECT_KEY`. Preserve the subject key across signing key rotations. Only the matching public key (base64url SPKI DER) goes to Render as `PREVIEW_SSO_PUBLIC_KEY`. Never log request bodies, key material or proofs.

Use one unprivileged Linux x64 Node 24 service with `bash preview/build.sh`, `bash preview/start.sh` and `/healthz`. Mount a dedicated disk at `/var/data`, set `PREVIEW_DATA_DIR=/var/data/mitte-dev` and set `PREVIEW_INITIALIZE=1` for first boot only. Remove that flag once the seed completes. The first boot starts from synthetic fixtures. It does not import data from previous ephemeral instances. Later boots verify the mount, ownership, database major version and cluster identifier. Profile changes, shared content and uploaded test files survive restarts. Monitor disk space and snapshot before upgrades. Never reset a missing or unrecognized database automatically.

Verify the checked commit on Render before switching `worker.mjs` on the single custom domain `dev.mitte.de`. Never attach production credentials or deploy the development entry point to staging or main. If authentication fails, disable the dev gateway and remove only the dedicated identity route if necessary. Keep the disk and subject key. Use a compatible service revision for rollback.

## Verification

Run `node --test preview/*.test.mjs`. With the dependencies installed as in `build.sh`, run `node preview/storage-restart.mjs` for a real local PostgreSQL restart using only synthetic users. Verify role separation, denial, consent, session revocation and the return to a project after login.
