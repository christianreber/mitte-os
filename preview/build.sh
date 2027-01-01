#!/usr/bin/env bash
set -euo pipefail
export EXPO_NO_TELEMETRY=1 CI=1
npm ci --ignore-scripts --no-fund --no-audit
npm --prefix preview ci --ignore-scripts --no-fund --no-audit
node preview/node_modules/@embedded-postgres/linux-x64/scripts/hydrate-symlinks.js
npm --prefix apps/expo ci --ignore-scripts --no-fund --no-audit
npm --prefix apps/expo run export:web
node --test preview/gateway.test.mjs
