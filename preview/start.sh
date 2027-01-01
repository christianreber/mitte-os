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
mode=disposable
if [[ -v PREVIEW_DATA_DIR ]]; then
  mode="$(node preview/storage.mjs)"
elif [[ -n "${PREVIEW_SSO_PUBLIC_KEY:-}" ]]; then
  echo 'Shared sign-in requires persistent preview storage.' >&2
  exit 1
elif [[ -n "${RENDER_GIT_BRANCH:-}" ]] && grep -q ' /var/data ' /proc/self/mountinfo; then
  echo 'A preview disk is attached. Set PREVIEW_DATA_DIR before starting.' >&2
  exit 1
elif [[ -n "${PREVIEW_INITIALIZE:-}" ]]; then
  echo 'Initialization requires persistent preview storage.' >&2
  exit 1
fi
socket="$(mktemp -d /tmp/mitte-preview.XXXXXXXX)"
export PGDATA="${PREVIEW_DATA_DIR:-$socket}/db" LD_LIBRARY_PATH="$pg/lib"
started=false
stop() {
  if [[ "$started" == true ]]; then "$pg/bin/pg_ctl" -m fast stop; fi
  if [[ "$socket" == /tmp/mitte-preview.???????? ]]; then rm -rf -- "$socket"; fi
}
trap stop EXIT
if [[ "$mode" != existing ]]; then
  "$pg/bin/initdb" -L "$pg/share/postgresql" -D "$PGDATA" -U preview -A trust --encoding=UTF8 --locale=C >"$socket/init.log"
fi
"$pg/bin/pg_ctl" -l "$socket/server.log" -o "-h '' -k $socket -p 55892 -c shared_buffers=16MB -c max_connections=22" start
started=true
# No inherited database, mail, cloud, video or storage credentials.
env -i PATH="$PATH" USER=preview MITTE_TEST_SOCKET="$socket" MITTE_TEST_PORT=55892 \
  MITTE_WEBSITE="$PWD/sources/mitte.de/website" MITTE_WEB=expo PORT="$PORT" \
  PREVIEW_CODE_HASH="$PREVIEW_CODE_HASH" RENDER_EXTERNAL_HOSTNAME="${RENDER_EXTERNAL_HOSTNAME:-}" \
  PREVIEW_DATA_DIR="${PREVIEW_DATA_DIR:-}" PREVIEW_DB_MODE="$mode" PREVIEW_SSO_PUBLIC_KEY="${PREVIEW_SSO_PUBLIC_KEY:-}" \
  node preview/start.mjs 4328 &
pid=$!
trap 'kill -TERM "$pid" 2>/dev/null || true; wait "$pid" || true' TERM INT
wait "$pid"
