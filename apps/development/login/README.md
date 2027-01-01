# Personal device login boundary

[The coordinator](index.mjs) has no HTTP endpoint, production client factory or connection to the synthetic pilot. The [offline tests](../../../tests/development-login.mjs) exercise the OpenCode 2.7.0 SDK with an in-memory transport. After installing the pinned worker dependencies, run `node --test tests/development-login.mjs` from the repository root.

## Trusted service contract

Only a trusted service can construct `createDeviceLogin({openOwner, authorize, present})`. Derive the owner UUID from an authenticated principal. Never accept a browser-supplied owner, callback destination, credential, attempt ID or device code.

- `authorize(owner, {signal})` checks current membership and permission for a personal connection. It returns `{owner, realm:'personal'}` only for an eligible owner. Test identities must be excluded.
- `openOwner(owner)` synchronously leases a fresh `{owner, directory, client, destroy}`. Use a separate trusted OpenCode server and credential store per owner, outside repository execution. Supply an official `OpenCode.make` client pinned to that server. Exclude ambient keys and shared identities. Disable request logging, including URL paths. A different project directory alone cannot isolate server credentials.
- `present(owner, {url, instructions, notice, expiresAt}, {signal})` delivers plain text once to the authenticated owner over a private channel. Keep the display out of logs, telemetry, browser history and session data. Respect expiry and cancellation.
- `destroy({signal})` must terminate the private runtime and erase its local state even if an SDK call is still in progress. The supervisor must also retire orphaned runtimes after a crash. A failed teardown blocks further login for that owner.

## Lifecycle

Start `signIn(owner, {confirmed:true, signal})` only after a separate human decision. The coordinator accepts the OpenAI integration's automatic `chatgpt-headless` method and polls the attempt on the same server. It verifies a single newly labelled OAuth connection using integration metadata. It never calls `credential.list`, which returns secret values. The earlier of the attempt expiry and the five-minute local deadline ends the flow.

`check(owner)` checks current authorization and OpenCode's local connection metadata. `disconnect(owner)` cancels a pending attempt or removes the local credential and retires the runtime. Neither operation demonstrates upstream validity or provider-side revocation. No login result authorizes a model request, changes a test grant or proves that a subscription can be used in a hosted service. Provider support, isolated hosting, live sign-in, renewal and remote revocation remain unverified.
