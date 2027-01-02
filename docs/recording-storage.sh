#!/usr/bin/env bash
# Sets up the private S3 storage for MITTE OS recordings and checks the permissions. Run in AWS CloudShell in the
# cloned repo, once per service: bash docs/recording-storage.sh staging bash
# docs/recording-storage.sh mitte Each run creates one storage and two access credentials. Existing
# storages, users and keys stay untouched. The keys only appear at the end in this window. Do not share them and
# do not copy them into a chat.
set -euo pipefail
umask 077
export AWS_PAGER='' AWS_REGION=eu-central-1 AWS_DEFAULT_REGION=eu-central-1

case "${1:-}" in
  staging) service=mitte-os-testbetrieb-4ghk ;;
  mitte) service=mitte-os-produktion-4ghk ;;
  *) echo 'Aufruf: bash docs/recording-storage.sh staging|mitte'; exit 1 ;;
esac
stack="mitte-aufnahmen-$1"
folder=$(mktemp -d)
trap 'rm -rf "$folder"' EXIT

echo "1/3 Speicher und Zugänge anlegen ($stack)"
aws cloudformation deploy --stack-name "$stack" --template-file "$(dirname "$0")/recording-storage.yaml" \
  --capabilities CAPABILITY_IAM --no-fail-on-empty-changeset
output() { aws cloudformation describe-stacks --stack-name "$stack" --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }
bucket=$(output Speicher)
web_service=$(output Dienstzugang)
livekit=$(output Schreibzugang)
for value in "$bucket" "$web_service" "$livekit"; do
  if [ -z "$value" ] || [ "$value" = None ]; then echo "Der Stack $stack ist unvollständig. Bitte in CloudFormation prüfen."; exit 1; fi
done
for user in "$web_service" "$livekit"; do
  count=$(aws iam list-access-keys --user-name "$user" --query 'length(AccessKeyMetadata)' --output text)
  if [ "$count" != 0 ]; then
    echo "Für $user gibt es bereits einen Schlüssel. Es wurde kein neuer erstellt."
    echo 'Fehlt dir der Wert, lösche den alten Schlüssel in der IAM-Konsole und starte das Skript erneut.'
    exit 1
  fi
done

echo '2/3 Schlüssel erstellen'
read -r id secret < <(aws iam create-access-key --user-name "$web_service" --query 'AccessKey.[AccessKeyId,SecretAccessKey]' --output text)
read -r write_id write_secret < <(aws iam create-access-key --user-name "$livekit" --query 'AccessKey.[AccessKeyId,SecretAccessKey]' --output text)

echo '3/3 Rechte prüfen (neue Schlüssel brauchen einige Sekunden)'
as_service() { env -u AWS_SESSION_TOKEN AWS_ACCESS_KEY_ID="$id" AWS_SECRET_ACCESS_KEY="$secret" aws s3api "$@" 2>&1; }
as_livekit() { env -u AWS_SESSION_TOKEN AWS_ACCESS_KEY_ID="$write_id" AWS_SECRET_ACCESS_KEY="$write_secret" aws s3api "$@" 2>&1; }
error=0
# Expects "ok" or the S3 error code. New keys do not take effect everywhere
# immediately.
expect() {
  local was=$1 soll=$2 ist
  shift 2
  for _ in $(seq 6); do
    if ist=$("$@"); then ist='(ok)'; fi
    if ! grep -q InvalidAccessKeyId <<<"$ist"; then break; fi
    sleep 5
  done
  if grep -qF "($soll)" <<<"$ist"; then
    echo "  in Ordnung: $was"
  else
    echo "  FEHLER: $was. Erwartet: $soll. Antwort: $ist"
    error=1
  fi
}
echo 'Probe' > "$folder/probe"
sample="aufnahmen/probe-$(date +%s).mp4"
object=(--bucket "$bucket" --key "$sample")
ready=''
for _ in $(seq 24); do
  if as_livekit put-object "${object[@]}" --body "$folder/probe" >/dev/null && as_service get-object "${object[@]}" "$folder/leer" >/dev/null; then
    ready=ja
    break
  fi
  sleep 5
done
if [ -z "$ready" ]; then echo '  FEHLER: Die neuen Schlüssel sind nach zwei Minuten noch nicht nutzbar.'; error=1; fi
expect 'LiveKit darf nicht lesen' AccessDenied as_livekit get-object "${object[@]}" "$folder/leer"
expect 'LiveKit darf nicht löschen' AccessDenied as_livekit delete-object "${object[@]}"
expect 'LiveKit darf nicht auflisten' AccessDenied as_livekit list-objects-v2 --bucket "$bucket"
expect 'LiveKit darf nur unter aufnahmen/ schreiben' AccessDenied as_livekit put-object --bucket "$bucket" --key probe --body "$folder/probe"
expect 'Der Dienst darf nicht schreiben' AccessDenied as_service put-object "${object[@]}" --body "$folder/probe"
expect 'Der Dienst darf löschen' ok as_service delete-object "${object[@]}"
expect 'Eine fehlende Datei meldet S3 als fehlend' NoSuchKey as_service get-object "${object[@]}" "$folder/leer"
versions=$(aws s3api get-bucket-versioning --bucket "$bucket" --query Status --output text)
if [ "$versions" = None ]; then echo '  in Ordnung: Versionierung ist ausgeschaltet'; else echo "  FEHLER: Versionierung ist $versions"; error=1; fi
if [ "$error" = 1 ]; then
  echo 'Bitte die Werte unten noch nicht eintragen und die Fehlermeldungen klären.'
fi

cat <<WERTE

Diese fünf Zeilen erst nach Migration 009 bei Render im Dienst $service eintragen
(Environment, Add from .env). Danach dieses Fenster schließen.

MITTE_AUFNAHME_SPEICHER=$bucket
MITTE_AUFNAHME_ID=$id
MITTE_AUFNAHME_SCHLUESSEL=$secret
MITTE_AUFNAHME_SCHREIB_ID=$write_id
MITTE_AUFNAHME_SCHREIB_SCHLUESSEL=$write_secret
WERTE
exit "$error"
