#!/usr/bin/env bash
set -euo pipefail
umask 077
: "${PREVIEW_CODE_HASH:?Zugangscode fehlt}"
: "${PORT:?Port fehlt}"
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
