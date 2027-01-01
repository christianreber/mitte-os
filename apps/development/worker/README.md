# OpenCode rehearsal worker

Run from the repository root on a **trusted Linux x64** host with Node.js 24 and a local Docker daemon. This operator-only rehearsal uses the official OpenCode server and client at 2.7.0. Its deterministic Chat Completions test provider always requests the same read and edit, regardless of the prompt. It needs no personal subscription or external model credentials. Use only synthetic prompts.

## Prepare and test

```sh
(
  set -eu
  cd apps/development/worker
  umask 022
  npm ci --ignore-scripts --no-audit --no-fund
  chmod a+r agent.mjs model.mjs verify.mjs
  env -u DOCKER_HOST -u DOCKER_CONTEXT -u DOCKER_TLS -u DOCKER_TLS_VERIFY -u DOCKER_CERT_PATH \
    docker --host=unix:///var/run/docker.sock build --network=none -t mitte-development-node:24.22.3 .
)
node --test tests/development-worker.mjs
```

Preparation downloads the pinned Node base image and npm dependencies. Docker builds the minimal runtime without network access during build steps. Install into an operator-owned directory and keep it immutable while sessions run. The manager needs Docker access. Keep it separate from the public web service and protect this host like a deployment runner.

## Execution

- Each approved session gets an unprivileged container with a read-only root, no external network, no Linux capabilities, one CPU, 768 MiB of memory, 96 processes and a 128 MiB temporary filesystem. Its only bind mounts are three reviewed scripts and their pinned dependencies, all read-only.
- The manager sends only the pinned commit ID, the expected source file and the prompt on standard input. The private server talks to a loopback-only model. Its password is random per run. Only four known events reach the session log.
- After OpenCode exits, a separate restricted Node process checks the actual label function against the base and two synthetic IDs. The manager verifies the exact source change and expected label again. No generated code runs on the host. A source change outside this single rehearsal fails closed.
- The candidate is a local Git object with the supplied base as its parent. A temporary index keeps the working tree and branch untouched. No ref is created. The stored patch survives garbage collection of the unreachable candidate object.
- The manager enforces 90 seconds including startup. An independent container watchdog ends work after 85 seconds inside the container. Stop and recovery remove only containers with that session's label and check for removal before releasing the slot.

This exercise does not validate personal model connections, arbitrary project changes, a full Expo build of the candidate or remote delivery. Do not mount credentials, the Docker socket or a checkout inside the worker.
