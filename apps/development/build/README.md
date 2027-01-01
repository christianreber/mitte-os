# Private Expo preview

Use Linux with Node.js 24, Git, Bubblewrap (`bwrap` with unprivileged user namespaces), system fonts and Chromium at `/usr/lib/chromium/chromium`. Install the root and Expo dependencies from reviewed lockfiles. Prepare the [OpenCode worker](../worker/README.md) for the full check.

```sh
node --test tests/development-build.mjs
```

The manager checks access and selects the base and candidate. The builder requires a trusted ancestor of HEAD with the same dependency lock, one parent and exactly one reviewed change to the commit-label helper. It exports selected Git blobs into a temporary directory, rejects symlinks and mounts preinstalled dependencies read-only.

Two separate offline Bubblewrap namespaces run the Expo web export and Chromium. Playwright intercepts requests to a synthetic origin. It checks the label on the actual session copy button, taps on mobile and presses Enter on desktop. Both actions must copy the full original commit. No MITTE account, cookies, external model, deployment or listening port is involved.

The result includes two PNGs and a SHA-256 checksum. Hash the Expo files in sorted relative path order, feeding each path, a NUL byte, its decimal byte length, another NUL byte and its bytes. Screenshots and synthetic fixtures are outside this checksum.

Only one job runs per manager. Cancellation or the four-minute deadline stops it. Temporary files are removed before the slot is released. Missing isolation fails the build.
