# Run the Entwicklung rehearsal

This is a private engineering test for the [first cloud session](../../docs/apps/development/README.md). Run it from the repository root on an isolated Linux x64 host with Node.js 24, Git, Docker and a fresh socket-only PostgreSQL test cluster. The browser only needs the Expo site. No local checkout is needed on the phone.

## Prepare the host

Follow the [local test setup](../../CONTRIBUTING.md#local-testing) to install the pinned website, root dependencies and a disposable PostgreSQL cluster. Set `MITTE_TEST_SOCKET`, `MITTE_TEST_PORT`, `USER` and `MITTE_WEBSITE` for that cluster. Do not run these commands against any shared service. The test role must be able to create disposable databases. For browser checks, set `CHROME_PATH` to a Chromium executable or install Chrome.

```sh
npm --prefix apps/expo ci --ignore-scripts
npm --prefix apps/expo run export:web
```

[Prepare the worker](worker/README.md) once on the same host. The manager needs access to a dedicated local Docker daemon and a clean, trusted application checkout. Its worker image must be prepared before approval. The worker has no network access, repository mount, Docker socket, subscription or GitHub credentials. Its only editable source is the commit-label helper copied from the original base commit.

## Exercise the pilot

```sh
node tests/development-pilot.mjs 4328
```

Wait for the manager to report ready. Open `http://127.0.0.1:4328/os/entwicklung` inside the test environment. Keep the fixture service on loopback. Never publish it. Sign in with an existing [fictional preview account](../../docs/local-test.md). Kim, Max and Lea are invited. Jonas has no pilot grant. The launcher creates a temporary invitation list and disposable databases. It starts the manager in a child process. Stopping the entire launcher ends the rehearsal and removes the databases.

1. Select **Neue Session**, inspect the pinned revision and choose **Plan erstellen**. Planning works while disconnected. The rehearsal always proposes the same edit, even if the private instruction is changed. Choose **Testmodell verbinden** to enable the free scripted model for this test profile for 15 minutes. **Plan freigeben** starts execution. Each run has a hard limit of three requests and 90 seconds.
2. Close the tab. Return using the session path in another browser. Open the diff, tests and component preview. Copy the full base ID. The candidate is a separate local Git object. No branch or PR is created.
3. Choose a reviewer by name and share the candidate. Verify that only that person can comment. Revoke access and try the same path again.
4. Start another session and choose **Stoppen**. Check the final state after reloading. The manager keeps the execution slot occupied until Docker confirms removal.
5. In a separate run choose **Verbindung trennen** and confirm with **Jetzt trennen**. The active job stops, the plan history remains and another account's connection stays intact. A new connection cannot resume the stopped job. Expiry has the same effect. No external model receives a prompt or credential.

## Reproduce the checks

```sh
node --test tests/development*.staging.mjs preview/gateway.test.mjs
node --test tests/development-worker.mjs
node tests/development-browser.mjs
DEVELOPMENT_DOCKER=1 node tests/development-browser.mjs
node --test tests/development-parallel.mjs
```

The parallel check explicitly launches five containers. Allow five times the [worker resource limits](worker/README.md) on the host. The first browser check uses a controlled adapter. The Docker variant runs OpenCode Server with a host-side test provider over a private loopback bridge. Both replace the test site between mobile and desktop login while retaining the manager. Set `MITTE_EXPO_SHOTS` to an output directory for screenshots with fictional data.

## Service boundary

The standalone entry point is `node apps/development/start.mjs`. Its private configuration requires a socket directory in `DEVELOPMENT_PG_SOCKET`, a port in `DEVELOPMENT_PG_PORT`, the local database role in `USER`, and an empty dedicated database named `mitte_development`. The launcher uses a randomly named test database instead. A second manager cannot acquire the database lock.

Set `DEVELOPMENT_INVITES` to an absolute, private JSON file mapping synthetic account UUIDs to fictional display names. Replace it atomically to withdraw access. Missing or invalid files deny access. Set `DEVELOPMENT_MANAGER_PORT` and use a random service credential in `DEVELOPMENT_MANAGER_TOKEN`. Only the synthetic preview service needs the matching token and `DEVELOPMENT_MANAGER_URL` set to the loopback HTTP address. No user-supplied identity headers are forwarded. The default preview and deployed services do not enable this configuration.

The launcher starts a separate [access listener](access.mjs) on loopback and passes its origin in `DEVELOPMENT_ACCESS_URL` and an independent random signing key in `DEVELOPMENT_ACCESS_TOKEN` to the manager. Never reuse the manager token for access checks. The listener reads only synthetic accounts in the socket-only preview database. Closing a tab or signing out leaves approved jobs running. Removing an invitation, deactivating an account, withdrawing consent or losing the access listener invalidates the grant. Missing access configuration prevents startup.

A future hosted pilot requires [separate hosting, provider and access decisions](../../docs/apps/development/architecture.md). Never connect a personal model, enable public ingress or grant release permissions to this fixture.
