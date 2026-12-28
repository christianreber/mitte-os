#!/bin/bash
set -euo pipefail

# Alle Prüfungen treffen einen eigenen lokalen Dienst mit flüchtigen Testkonten.
cd "$(dirname "$0")/.."
ordner="$(mktemp -d /tmp/mitte-desktop.XXXXXX)"
export MITTE_TEST_PORT=55892 MITTE_TEST_SOCKET="$ordner" PGDATA="$ordner/datenbank"
system=mac
aufraeumen() {
  if [[ -f "$ordner/datenbank/postmaster.pid" ]]; then pg_ctl -m fast stop; fi
  rm -rf "$ordner"
}
trap aufraeumen EXIT
if [[ "$(node -p 'process.platform')" == win32 ]]; then
  system=windows
  export PGDATA="$(cygpath -w "$PGDATA")" MITTE_TEST_SOCKET=127.0.0.1
  MITTE_TEST_PASSWORT="$(node -p 'crypto.randomUUID()')"
  export MITTE_TEST_PASSWORT
  printf '%s\n' "$MITTE_TEST_PASSWORT" > "$ordner/passwort"
  initdb -U mitte_test -A scram-sha-256 --pwfile "$ordner/passwort" --encoding=UTF8 --locale=C >"$ordner/einrichtung"
  rm "$ordner/passwort"
  pg_ctl -l "$ordner/datenbank.log" -o "-h 127.0.0.1 -p $MITTE_TEST_PORT" start
  # Windows-Dateipfade, Zugriffslisten und das Schließen von SQLite auf beiden Prozessoren prüfen.
  (
    cd ../..
    export MITTE_WEBSITE="$(cygpath -w "$PWD/quellen/mitte.de/website")"
    node --test tests/speicher.test.mjs tests/mcp.test.mjs tests/mcp.staging.mjs tests/mcp-zugang.staging.mjs
  )
  npm run symbole:windows
  node windows-weblinks.cjs
else
  initdb -A trust --encoding=UTF8 --locale=C >"$ordner/einrichtung"
  pg_ctl -l "$ordner/datenbank.log" -o "-h '' -k $MITTE_TEST_SOCKET -p $MITTE_TEST_PORT" start
fi
npm test
npm run test:app
node tests/videotermine.cjs
npm run test:anrufe
node tests/passkey.cjs

# Im Standardlauf genügt die aktuelle App. Frühere Fassungen brauchen den vollständigen Lauf.
if [[ "${MITTE_PRUEFUMFANG:-voll}" == standard ]]; then
  echo "Aktuelle App und Passkeys geprüft. Ältere Fassungen folgen im Nachtlauf."
  exit 0
fi

# Jeweils die damalige App und deren Electron-Version mit dem neuen Web und Dienst.
marken="$(git tag --list "$system-v*")"
anzahl=0
while IFS= read -r marke; do
  [[ "$marke" =~ ^(mac|windows)-v[0-9]+\.[0-9]+\.[0-9]+(\.[0-9]+)?(-beta\.[0-9]+)?$ ]] || continue
  echo "Prüfe $marke"
  ziel="$ordner/$marke"
  mkdir "$ziel"
  git -C ../.. archive "$marke" apps/desktop apps/windows | tar -xf - -C "$ziel"
  (
    cd "$ziel/apps/desktop"
    npm ci --ignore-scripts
    node node_modules/electron/install.js
  )
  app="$ziel/apps/desktop"
  if [[ "$system" == windows ]]; then
    NODE_PATH="$(node -p 'require("node:path").resolve("../../node_modules")')" node "$ziel/apps/windows/symbole.cjs"
    app="$(cygpath -w "$app")"
    MITTE_TEST_APP="$app" node tests/passkey.cjs
  fi
  MITTE_TEST_APP="$app" npm run test:app
  anzahl=$((anzahl+1))
done <<< "$marken"
if [[ "$anzahl" == 0 ]]; then echo "Frühere Versionen für $system fehlen. Bitte Git-Markierungen abrufen."; exit 1; fi
