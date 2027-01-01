# Isolated Expo development service

[dev.mitte.de](https://dev.mitte.de) follows the `dev` branch. Use the private access code and a sample account. Kim can review applications, Max and Lea are members, and Jonas has not yet given consent. Everyone shares these fictional accounts. Never enter real information or upload actual documents. The scanner is a test double. A restart, including a free-tier cold start, resets the data.

## Runtime

Use a dedicated unprivileged Linux x64 Node 24 web service in Frankfurt. Build with `bash preview/build.sh`, start with `bash preview/start.sh` and check `/healthz`. Set `PORT` and `PREVIEW_CODE_HASH` (the SHA-256 digest of a random access code with at least 128 bits of entropy). Do not link a production or staging environment group. Do not supply mail, video, storage or external database credentials.

Only the gateway listens publicly. The internal service binds to loopback and uses a private Unix socket for a fresh local PostgreSQL cluster. It applies the schema and migrations there, then seeds the examples from `tests/collaboration-preview.mjs`. Email stays in the test mailbox and files in memory. Desktop downloads, the production mobile API and MCP are blocked on the gateway. TLS is required for the host-only session cookies.

The separate Cloudflare Worker `mitte-os-expo-vorschau` runs `preview/worker.mjs`. Bind only `dev.mitte.de`, with no wildcards or overrides. It needs no credentials or other bindings. The worker checks the host and the browser origin before forwarding to the fixed Render hostname. Review and deploy Worker changes separately. If the service is replaced, verify the new destination before changing the Worker.

## Checks and promotion

Run `node --test preview/*.test.mjs`. Verify denial without a code, sample login, tasks, messages, applications and sign-out. Deploy only the checked commit from `dev`. Roll back by redeploying a known good commit. To retire the service, detach only the development domain and stop this service.

Promote the application through `staging` and then `main` using the regular service entry point. Never run this preview or its test fixtures on either branch. Staging shares production data. It is the deployment rehearsal, not a sandbox.
