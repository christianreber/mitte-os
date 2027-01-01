# OpenCode rehearsal worker

Run from the repository root on a **trusted Linux x64** host with Node.js 24 and a local Docker daemon. This operator-only rehearsal uses the official OpenCode server and client at 2.7.0. A deterministic Chat Completions provider on the trusted host requests a read and one of two approved edits, selected independently of the prompt. It needs no personal subscription or external model credentials. Use only synthetic prompts.

## Prepare and test

```sh
(
  set -eu
  cd apps/development/worker
  umask 022
  npm ci --ignore-scripts --no-audit --no-fund
  chmod a+r runner.mjs bridge.mjs transport.mjs verify.mjs
  env -u DOCKER_HOST -u DOCKER_CONTEXT -u DOCKER_TLS -u DOCKER_TLS_VERIFY -u DOCKER_CERT_PATH \
    docker --host=unix:///var/run/docker.sock build --network=none -t mitte-development-node:24.22.3 .
)
node --test tests/development-worker.mjs
```

Preparation downloads the pinned Node base image and npm dependencies. Docker builds the minimal runtime without network access during build steps. Install into an operator-owned directory and keep it immutable while sessions run. The manager needs Docker access. Keep it separate from the public web service and protect this host like a deployment runner.

## Execution

- Each approved session gets an unprivileged container with a read-only root, no external network, no Linux capabilities, one CPU, 768 MiB of memory, 96 processes and a 128 MiB temporary filesystem. Its only bind mounts are the four reviewed guest scripts and their pinned dependencies, all read-only.
- The manager starts the job with the pinned commit ID, source file and prompt. OpenCode connects to a private loopback HTTP bridge. Its requests cross the container boundary in memory over the job’s attached pipes. No URLs, HTTP headers, provider credentials or personal model configuration are forwarded.
- The host validates the channel, step, fixture model, message sequence and requested tools. Before each of the three completions it awaits the manager’s job-specific authorization check. The callback is mandatory even for a standalone synthetic test. A missing callback fails before Git or Docker starts. A denial, timeout, malformed message or cancellation ends the run. A delayed grant cannot revive it.
- A fresh channel admits one outstanding request. Six guest frames carry readiness, three requests, verification and the result. Four host frames carry the job and three replies. The limits are 128 KiB per guest frame and 16 KiB per host frame. The adapter reports only four allowlisted progress events. Raw model traffic, error bodies and callback diagnostics never enter session history.
- After OpenCode exits, a separate restricted Node process checks the actual label function against the base and two synthetic IDs. The manager verifies the exact source change and expected label again. No generated code runs on the host. Only the selected label and length are accepted.
- The candidate is a local Git object with the supplied base as its parent. A temporary index keeps the working tree and branch untouched. No ref is created. The stored patch survives garbage collection of the unreachable candidate object.
- The manager enforces 90 seconds including startup. An independent container watchdog ends work after 85 seconds inside the container. Stop and recovery remove only containers with that session's label and check for removal before releasing the slot.

The [Expo builder](../build/README.md) verifies the candidate separately. Personal model connections, arbitrary project changes and remote delivery remain outside this exercise. Do not mount credentials, the Docker socket or a checkout inside the worker.
