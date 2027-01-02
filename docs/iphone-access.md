# Legacy iPhone access

Already installed iPhone builds use the [v1 API](api/ios-v1.yaml) on `https://mitte.de`. The [Expo app](../apps/expo/) uses web sign-in. Keep `minimumBuild` at or below 6 while supporting [Build 6](https://github.com/christianreber/mitte-os/tree/ed64c6eea56d8b57cad7c737c8c1fe1557e64a31/apps/ios).

The mobile routes require both the authentication service and valid `MITTE_IOS` settings. Shared staging uses real accounts and content and ignores this setting.

## Local checks

Run the offline [contract test](../tests/ios-contract.test.mjs) from the repository root with `node --test tests/ios-contract.test.mjs`.

For integration, start [isolated PostgreSQL](../CONTRIBUTING.md#local-testing) with `MITTE_TEST_SOCKET` and, if needed, `MITTE_TEST_PORT`. Use the matching website checkout. Tests create disposable databases, fictional accounts and in-memory mail and files. Never expose the simulated sign-in or test databases to the network.

```sh
export MITTE_WEBSITE="$PWD/sources/mitte.de/website"
node --test tests/mobile-access.test.mjs tests/mobile-access.staging.mjs tests/mobile-data.staging.mjs
node --test tests/iphone-redirect.mjs
node tests/iphone-browser.mjs
```

Both Workers run in-process with requests redirected locally. Chrome and a virtual authenticator cover passkey success, cancellation followed by password and second factor, and direct return. HTTP tests cover stale writes, delayed retries, immediate read and write blocking and rollback. Verify HTTPS handoff, passkeys and Keychain storage separately on an iPhone.

## Sign-in and revocation

All paths below start with `/api/v1/`.

1. `GET auth/authorize` starts system sign-in for public client `mitte-ios` with PKCE S256, random `state` and a build number. The only callback is `/api/v1/auth/callback` on the configured public HTTPS origin. The `weiter` value `/os/iphone/…` is a single-use ticket, bound to the browser with a short-lived HttpOnly cookie.
2. Require fresh authentication even with an existing web session. Preserve that session. **Mit Passkey anmelden** requires explicit selection. Password and second factor work too. Only the latest second-factor prompt applies. Closing the dialog cancels sign-in. Workspace consent is separate.
3. Before returning directly to the app, the server rechecks the ticket, origin, PKCE request, state, expiry and build. Restart expired or mismatched flows. The app checks destination, issuer and state. `POST auth/token` exchanges the code within 90 seconds using the PKCE verifier.
4. Keep the 15-minute access token in memory and only the refresh token in the device-bound Keychain. Coalesce concurrent refreshes. Each refresh rotates both tokens and extends the session to 31 days. Reusing an old refresh token ends that device session and requires fresh authorization. The database stores token hashes only.
5. Send `Authorization: Bearer …` for mobile data. Cookies, `X-Mitte-Profil` and MCP grants cannot authorize this API. Browser sign-in retains origin checks.
6. List personal sessions in the web UI or with `GET auth/devices`. `POST auth/devices/{id}/revoke` ends one owned session. On sign-out send `{"token":"…"}` with the refresh token to `POST auth/revoke`, available even during a mandatory update. If remote revocation fails after local sign-out, end the session in the web UI.

## Production prerequisites

1. Rehearse [rollback](iphone-data.md#release-and-rollback) in isolation. Obtain [separate shared database approval](approval.md), verify backup and recovery, then apply migrations 011 and 012 in order.
2. With release approval, deploy the website Worker from `mitte.de/website/worker.mjs` before the compatible service. Both need the same random `MITTE_WEITERLEITUNG` secret of at least 32 characters. Passkeys and callbacks use `https://mitte.de`. Staging has its own Worker.
3. Keep `MITTE_MAC_KENNUNG` and configure [Apple association](../apps/macos/association.mjs) with `MITTE_IOS_KENNUNG` set to the signed application identifier including the prefix and `.de.mitte.os.iphone`. Verify `webcredentials` and the `applinks` callback `/api/v1/auth/callback` at `https://mitte.de/.well-known/apple-app-site-association` and confirm Associated Domains in the signed app.
4. Activate the version policy only after approval. Verify association and sign-in on supported device builds.

## Minimum build and rollback

`GET /api/v1/app-config/ios` is public when enabled. The live service requires an App Store destination. Internal TestFlight access alone cannot guarantee availability. This historical example illustrates the rule.

```json
{
  "minimumBuild": 2,
  "latestBuild": 2,
  "latestVersion": "1.0.0",
  "updateUrl": "https://apps.apple.com/de/app/id6853816223"
}
```

Protected requests require a positive integer `X-Mitte-Build` matching `CFBundleVersion`. Missing or invalid values return 400. In this example build 1 receives 403 with `{"code":"APP_UPDATE_REQUIRED","minimumBuild":2}`. Builds from `minimumBuild` to below `latestBuild` may show an optional update. The client controls the header, so check permissions independently.

- Check old and new builds and availability in each country and on supported devices. Announce the latest version first. Raise the minimum only when needed and approved.
- Restore compatibility first for incompatible service changes. Roll back a bad minimum by redeploying the previous valid setting. The service reads it at startup. Invalid settings prevent startup, so keep the last good instance until checks pass.
- To disable mobile access, remove `MITTE_IOS` and restart. Keep the tables. Existing sessions expire or can be revoked on the web. Review sessions and supported builds before reactivation.
