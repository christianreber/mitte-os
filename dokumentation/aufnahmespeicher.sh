#!/usr/bin/env bash
# Richtet den privaten S3-Speicher für Aufnahmen von MITTE OS ein und prüft die Rechte.
# In der AWS CloudShell im geklonten Repo ausführen, für jeden Dienst einmal:
#   bash dokumentation/aufnahmespeicher.sh staging
#   bash dokumentation/aufnahmespeicher.sh mitte
# Legt je Aufruf einen Speicher und zwei Zugänge an. Bestehende Speicher, Nutzer und Schlüssel bleiben unberührt.
# Die Schlüssel erscheinen nur am Ende in diesem Fenster. Nicht weitergeben und nicht in einen Chat kopieren.
set -euo pipefail
umask 077
export AWS_PAGER='' AWS_REGION=eu-central-1 AWS_DEFAULT_REGION=eu-central-1

case "${1:-}" in
  staging) dienst=mitte-os-testbetrieb-4ghk ;;
  mitte) dienst=mitte-os-produktion-4ghk ;;
  *) echo 'Aufruf: bash dokumentation/aufnahmespeicher.sh staging|mitte'; exit 1 ;;
esac
stack="mitte-aufnahmen-$1"
ordner=$(mktemp -d)
trap 'rm -rf "$ordner"' EXIT

echo "1/3 Speicher und Zugänge anlegen ($stack)"
aws cloudformation deploy --stack-name "$stack" --template-file "$(dirname "$0")/aufnahmespeicher.yaml" \
  --capabilities CAPABILITY_IAM --no-fail-on-empty-changeset
ausgabe() { aws cloudformation describe-stacks --stack-name "$stack" --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }
speicher=$(ausgabe Speicher)
webdienst=$(ausgabe Dienstzugang)
livekit=$(ausgabe Schreibzugang)
for wert in "$speicher" "$webdienst" "$livekit"; do
  if [ -z "$wert" ] || [ "$wert" = None ]; then echo "Der Stack $stack ist unvollständig. Bitte in CloudFormation prüfen."; exit 1; fi
done
for nutzer in "$webdienst" "$livekit"; do
  anzahl=$(aws iam list-access-keys --user-name "$nutzer" --query 'length(AccessKeyMetadata)' --output text)
  if [ "$anzahl" != 0 ]; then
    echo "Für $nutzer gibt es bereits einen Schlüssel. Es wurde kein neuer erstellt."
    echo 'Fehlt dir der Wert, lösche den alten Schlüssel in der IAM-Konsole und starte das Skript erneut.'
    exit 1
  fi
done

echo '2/3 Schlüssel erstellen'
read -r id schluessel < <(aws iam create-access-key --user-name "$webdienst" --query 'AccessKey.[AccessKeyId,SecretAccessKey]' --output text)
read -r schreib_id schreib_schluessel < <(aws iam create-access-key --user-name "$livekit" --query 'AccessKey.[AccessKeyId,SecretAccessKey]' --output text)

echo '3/3 Rechte prüfen (neue Schlüssel brauchen einige Sekunden)'
als_dienst() { env -u AWS_SESSION_TOKEN AWS_ACCESS_KEY_ID="$id" AWS_SECRET_ACCESS_KEY="$schluessel" aws s3api "$@" 2>&1; }
als_livekit() { env -u AWS_SESSION_TOKEN AWS_ACCESS_KEY_ID="$schreib_id" AWS_SECRET_ACCESS_KEY="$schreib_schluessel" aws s3api "$@" 2>&1; }
fehler=0
# Erwartet „ok“ oder den Fehlercode von S3. Neue Schlüssel gelten nicht sofort überall.
erwarte() {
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
    fehler=1
  fi
}
echo 'Probe' > "$ordner/probe"
probe="aufnahmen/probe-$(date +%s).mp4"
ort=(--bucket "$speicher" --key "$probe")
bereit=''
for _ in $(seq 24); do
  if als_livekit put-object "${ort[@]}" --body "$ordner/probe" >/dev/null && als_dienst get-object "${ort[@]}" "$ordner/leer" >/dev/null; then
    bereit=ja
    break
  fi
  sleep 5
done
if [ -z "$bereit" ]; then echo '  FEHLER: Die neuen Schlüssel sind nach zwei Minuten noch nicht nutzbar.'; fehler=1; fi
erwarte 'LiveKit darf nicht lesen' AccessDenied als_livekit get-object "${ort[@]}" "$ordner/leer"
erwarte 'LiveKit darf nicht löschen' AccessDenied als_livekit delete-object "${ort[@]}"
erwarte 'LiveKit darf nicht auflisten' AccessDenied als_livekit list-objects-v2 --bucket "$speicher"
erwarte 'LiveKit darf nur unter aufnahmen/ schreiben' AccessDenied als_livekit put-object --bucket "$speicher" --key probe --body "$ordner/probe"
erwarte 'Der Dienst darf nicht schreiben' AccessDenied als_dienst put-object "${ort[@]}" --body "$ordner/probe"
erwarte 'Der Dienst darf löschen' ok als_dienst delete-object "${ort[@]}"
erwarte 'Eine fehlende Datei meldet S3 als fehlend' NoSuchKey als_dienst get-object "${ort[@]}" "$ordner/leer"
versionen=$(aws s3api get-bucket-versioning --bucket "$speicher" --query Status --output text)
if [ "$versionen" = None ]; then echo '  in Ordnung: Versionierung ist ausgeschaltet'; else echo "  FEHLER: Versionierung ist $versionen"; fehler=1; fi
if [ "$fehler" = 1 ]; then
  echo 'Bitte die Werte unten noch nicht eintragen und die Fehlermeldungen klären.'
fi

cat <<WERTE

Diese fünf Zeilen erst nach Migration 009 bei Render im Dienst $dienst eintragen
(Environment, Add from .env). Danach dieses Fenster schließen.

MITTE_AUFNAHME_SPEICHER=$speicher
MITTE_AUFNAHME_ID=$id
MITTE_AUFNAHME_SCHLUESSEL=$schluessel
MITTE_AUFNAHME_SCHREIB_ID=$schreib_id
MITTE_AUFNAHME_SCHREIB_SCHLUESSEL=$schreib_schluessel
WERTE
exit "$fehler"
