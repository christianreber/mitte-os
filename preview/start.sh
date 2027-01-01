#!/usr/bin/env bash
set -euo pipefail
umask 077
if [[ -n "${RENDER_GIT_BRANCH:-}" && "$RENDER_GIT_BRANCH" != dev ]]; then
  echo 'The hosted preview runs only on dev.' >&2
  exit 1
fi
if compgen -e | grep -E '^(MITTE_(SES|STAGING|SUPABASE|SICHERUNG|TESTVERSAND)|DATABASE_URL|PGHOST)' >/dev/null; then
  echo 'Remove external data and delivery settings from the preview.' >&2
  exit 1
fi
: "${PREVIEW_CODE_HASH:?Missing access code hash}"
: "${PORT:?Missing port}"
pg="$PWD/preview/node_modules/@embedded-postgres/linux-x64/native"
socket="$(mktemp -d /tmp/mitte-preview.XXXXXXXX)"
export PGDATA="$socket/db" LD_LIBRARY_PATH="$pg/lib"
"$pg/bin/initdb" -L "$pg/share/postgresql" -D "$PGDATA" -U preview -A trust --encoding=UTF8 --locale=C >"$socket/init.log"
"$pg/bin/pg_ctl" -l "$socket/server.log" -o "-h '' -k $socket -p 55892 -c shared_buffers=16MB -c max_connections=22" start
stop() {
  "$pg/bin/pg_ctl" -m fast stop
  if [[ "$socket" == /tmp/mitte-preview.???????? ]]; then rm -rf -- "$socket"; fi
}
trap stop EXIT
# No inherited database, mail, cloud, video or storage credentials.
env -i PATH="$PATH" USER=preview MITTE_TEST_SOCKET="$socket" MITTE_TEST_PORT=55892 \
  MITTE_WEBSITE="$PWD/sources/mitte.de/website" MITTE_WEB=expo PORT="$PORT" \
  PREVIEW_CODE_HASH="$PREVIEW_CODE_HASH" RENDER_EXTERNAL_HOSTNAME="${RENDER_EXTERNAL_HOSTNAME:-}" \
  node preview/start.mjs 4328 &
pid=$!
trap 'kill -TERM "$pid" 2>/dev/null || true; wait "$pid" || true' TERM INT
wait "$pid"
