#!/bin/bash
set -euo pipefail

# All checks hit a dedicated local service with ephemeral test accounts.
cd "$(dirname "$0")/.."
folder="$(mktemp -d /tmp/mitte-desktop.XXXXXX)"
export MITTE_TEST_PORT=55892 MITTE_TEST_SOCKET="$folder" PGDATA="$folder/database"
system=mac
cleanup() {
  if [[ -f "$folder/database/postmaster.pid" ]]; then pg_ctl -m fast stop; fi
  rm -rf "$folder"
}
trap cleanup EXIT
if [[ "$(node -p 'process.platform')" == win32 ]]; then
  system=windows
  export PGDATA="$(cygpath -w "$PGDATA")" MITTE_TEST_SOCKET=127.0.0.1
  MITTE_TEST_PASSWORT="$(node -p 'crypto.randomUUID()')"
  export MITTE_TEST_PASSWORT
  printf '%s\n' "$MITTE_TEST_PASSWORT" > "$folder/password"
  initdb -U mitte_test -A scram-sha-256 --pwfile "$folder/password" --encoding=UTF8 --locale=C >"$folder/setup"
  rm "$folder/password"
  pg_ctl -l "$folder/database.log" -o "-h 127.0.0.1 -p $MITTE_TEST_PORT" start
  # Check Windows file paths, access lists, and closing SQLite on both processors.
  (
    cd ../..
    export MITTE_WEBSITE="$(cygpath -w "$PWD/sources/mitte.de/website")"
    node --test tests/storage.test.mjs tests/mcp.test.mjs tests/mcp.staging.mjs tests/mcp-access.staging.mjs
  )
  npm run icons:windows
  node windows-weblinks.cjs
else
  initdb -A trust --encoding=UTF8 --locale=C >"$folder/setup"
  pg_ctl -l "$folder/database.log" -o "-h '' -k $MITTE_TEST_SOCKET -p $MITTE_TEST_PORT" start
fi
npm test
npm run test:app
node tests/video-events.cjs
npm run test:calls
node tests/passkey.cjs

# The standard run only needs the current app. Earlier revisions need the full run.
if [[ "${MITTE_PRUEFUMFANG:-voll}" == standard ]]; then
  echo "Current app and passkeys verified. The nightly run covers previous versions."
  exit 0
fi

# In each case the app of that time and its Electron version with the new web and
# service.
tags="$(git tag --list "$system-v*")"
count=0
while IFS= read -r tag; do
  [[ "$tag" =~ ^(mac|windows)-v[0-9]+\.[0-9]+\.[0-9]+(\.[0-9]+)?(-beta\.[0-9]+)?$ ]] || continue
  echo "Checking $tag"
  target="$folder/$tag"
  mkdir "$target"
  git -C ../.. archive "$tag" apps/desktop apps/windows | tar -xf - -C "$target"
  (
    cd "$target/apps/desktop"
    npm ci --ignore-scripts
    node node_modules/electron/install.js
  )
  app="$target/apps/desktop"
  if [[ "$system" == windows ]]; then
    # Older release archives predate the switch to English filenames.
    icons="$target/apps/windows/icons.cjs"
    if [[ ! -f "$icons" ]]; then icons="$target/apps/windows/symbole.cjs"; fi
    NODE_PATH="$(node -p 'require("node:path").resolve("../../node_modules")')" node "$icons"
    app="$(cygpath -w "$app")"
    MITTE_TEST_APP="$app" node tests/passkey.cjs
  fi
  MITTE_TEST_APP="$app" npm run test:app
  count=$((count+1))
done <<< "$tags"
if [[ "$count" == 0 ]]; then echo "Missing earlier releases for $system. Fetch the release tags."; exit 1; fi
