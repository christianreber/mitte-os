import { readFileSync } from 'node:fs'
import { agentenmedien } from './agentenmedien.mjs'

// Nach dem Agentenlauf startet MITTE den alten und den neuen Stand mit erfundenen Daten.
// Die Skripte kommen vom Dienst. Die VM bleibt dabei ohne ausgehendes Netz.
export const vorschauzeit=60*60
export const tor=47300
const nachher=47314,vorher=47315
const skript=name=>`echo ${readFileSync(new URL('./vorschau/'+name,import.meta.url)).toString('base64')} | base64 -d > "$HOME/mitte-dienst/${name}"`

export function vorschauStarten(basis) {
  if (!/^[a-f0-9]{40}$/.test(basis)) throw new Error()
  return `set -eu
rm -f .claude/.credentials.json .pi/agent/auth.json .codex/auth.json
rm -rf mitte-dienst mitte-vorher
mkdir mitte-dienst
${skript('tor.mjs')}
${skript('aufnahme.mjs')}
git -C mitte-os -c core.hooksPath=/dev/null worktree prune
git -C mitte-os -c core.hooksPath=/dev/null worktree add -q --detach --force "$HOME/mitte-vorher" ${basis} >&2
ln -s "$HOME/mitte-os/node_modules" mitte-vorher/node_modules
los() { (cd "$HOME/$1"; shift; exec setsid nohup env -i HOME=/tmp PATH="$PATH" MITTE_WEBSITE="$HOME/mitte-os/quellen/mitte.de/website" node "$@") </dev/null & }
los mitte-vorher tests/roadmap-vorschau.mjs ${vorher} --termine >mitte-dienst/vorher.log 2>&1
los mitte-os tests/roadmap-vorschau.mjs ${nachher} --termine >mitte-dienst/nachher.log 2>&1
los mitte-dienst tor.mjs ${tor} ${nachher} >mitte-dienst/tor.log 2>&1
for i in $(seq 80); do
  if grep -q /os/frage/ mitte-dienst/nachher.log && grep -q /os/frage/ mitte-dienst/vorher.log; then exit 0; fi
  sleep .5
done
exit 1`
}
export const aufnehmen=`env -i HOME="$HOME" PATH="$PATH" timeout 140 node mitte-dienst/aufnahme.mjs "$HOME/mitte-os" "$HOME/mitte-vorschau/ablauf.mjs" "$HOME/mitte-aufnahme" ${vorher} ${nachher}`

const staende=['vollstaendig','unvollstaendig','fehler']
// Alle Angaben aus der VM sind ungeprüft. Übernommen werden nur bekannte Werte und ein Pfad innerhalb von MITTE OS.
export async function vorschau({basis,befehl,veroeffentlichen}) {
  await befehl(vorschauStarten(basis),60)
  const ergebnis={}
  let start='/os/'
  try {
    const stand=JSON.parse(await befehl(aufnehmen,150))
    if (typeof stand.start==='string' && /^\/os(\/[\w-]{1,80}){0,6}\/?$/.test(stand.start)) start=stand.start
    ergebnis.aufnahme=staende.includes(stand.nachher)?{nachher:stand.nachher,vorher:staende.includes(stand.vorher)?stand.vorher:'fehler'}:'ohne'
    Object.assign(ergebnis,await agentenmedien(befehl))
  } catch { ergebnis.medienfehler=true }
  try {
    const {url,isProtected}=await veroeffentlichen({port:tor,title:'MITTE Vorschau'})
    const link=new URL(url)
    if (isProtected!==true || link.protocol!=='https:' || link.port || !link.searchParams.get('_token') ||
        !new RegExp(`^[a-z0-9-]{1,80}-${tor}\\.on\\.boat\\.dev$`).test(link.hostname)) throw new Error()
    link.pathname=start
    return {ergebnis,link:link.href}
  } catch { return {ergebnis:{...ergebnis,vorschaufehler:true}} }
}
