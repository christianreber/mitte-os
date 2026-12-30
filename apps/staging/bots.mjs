import {randomUUID} from 'node:crypto'
import {devinAdapter} from '../api/devin.mjs'
import {erwaehnteKonten} from '../api/benachrichtigungen.mjs'
import {empfaenger} from '../api/nachrichten.mjs'
import {namenAufloesen} from './daten.mjs'
import {auftraggeberMerken,karmaKontoVerlassen} from './karma.mjs'

// Jeder Adapter bietet isConfigured(), onMention(), onThreadMessage(), abfragen(), wiederfinden() und archivieren().
// Ein weiterer Anbieter braucht nur einen Eintrag in dieser Liste.
export const botregister=(env,optionen)=>new Map([devinAdapter(env,optionen)].map(a=>[a.kennung,a]))
export const adapternamen={devin:'Devin'}

// Bots haben nie eine Adresse mit @. Die Bedingung gilt auch vor der Erweiterung 013.
export const keinBot=(tabelle='')=>`position('@' in ${tabelle}mail)>0`
export const botBereit=async db=>(await db.query("SELECT to_regclass('mitte.bot_sitzung') IS NOT NULL AS bereit")).rows[0].bereit

const neueSitzungenProStunde=10

export async function botEintragen(db,{name,adapter,beitrag=''}) {
  const {rows:[k]}=await db.query(`INSERT INTO mitte.konto(mail,name,uid,bot) VALUES('bot:'||lower($1),$1,$2,$3)
    ON CONFLICT DO NOTHING RETURNING id`,[name,randomUUID(),adapter])
  if (!k) return
  await db.query("INSERT INTO mitte.eintrag(bereich,id,autor,inhalt,fassung) VALUES('profil',$1,$2,$3,1)",[randomUUID(),k.id,{beitrag}])
  await db.query('UPDATE mitte.stand SET version=version+1')
  return k.id
}

// Läuft beim Start des Hauptdienstes. Einen gesperrten Bot legt der Dienst nicht erneut an.
export async function botsAnlegen(pool) {
  if (!await botBereit(pool)) return console.warn('Bots brauchen die Datenbankerweiterung 013.')
  const {rowCount}=await pool.query("SELECT 1 FROM mitte.konto WHERE bot='devin'")
  if (rowCount) return
  const id=await botEintragen(pool,{name:'mitgebaut',adapter:'devin',
    beitrag:'Ich setze Aufgaben mit Devin um. Erwähne mich in einem Gruppengespräch oder einer Diskussion. Der gesamte Verlauf und neue Beiträge gehen dann an Devin.'})
  if (!id) console.warn('Der Name „mitgebaut“ ist vergeben. Die Verwaltung kann den Bot unter einem anderen Namen anlegen.')
}

// Eine Antwort als Gast richtet sich an alle Beteiligten. Der Personenkreis des Gesprächs bleibt gleich.
async function botNachricht(db,bot,kreis,inhalt) {
  const {rows}=await db.query('SELECT id,name FROM mitte.konto WHERE id=ANY($1::int[])',[[bot,...kreis]])
  const name=id=>rows.find(k=>k.id===id).name
  const an=kreis.filter(k=>k!==bot), id=randomUUID()
  await db.query(`INSERT INTO mitte.eintrag(bereich,id,autor,empfang,weitere,inhalt,fassung,zusatz)
    VALUES('nachrichten',$1,$2,$3,$4,$5,1,$6)`,[id,bot,an[0],an.slice(1),
    {id,von:name(bot),an:an.map(name),zeit:Date.now(),inhalt,gelesen:[]},
    {bot:kreis.includes(bot)?'mitglied':'gast'}])
}

function istStopp(inhalt,bot) {
  const text=inhalt.replace(new RegExp(String.raw`\[@(?:\\.|[^\]\\])*\]\(/os/mitglieder/${bot.konto}\)`,'g'),'')
    .toLowerCase().replaceAll('@'+bot.name.toLowerCase(),'')
  return /^\s*stopp?\s*[.!]?\s*$/.test(text)
}

// Ein Beitrag zur Diskussion folgt immer auf den letzten. Nach dem Abschluss kommt keiner mehr dazu.
async function botKommentar(db,bot,diskussion,text) {
  const {rows:[e]}=await db.query("SELECT inhalt,gegenstimmen,bezuege FROM mitte.eintrag WHERE bereich='fragen' AND id=$1 FOR UPDATE",[diskussion])
  if (!e || abgeschlossen(e.inhalt)) return
  const {rows}=await db.query('SELECT id,name FROM mitte.konto WHERE uid IS NOT NULL')
  const namen=new Map(rows.map(k=>[k.id,k.name]))
  // Wie beim Speichern durch ein Mitglied stehen danach nur aktuelle Namen im Eintrag.
  const {gegenstimmen,bezuege}=e,inhalt=namenAufloesen(e.inhalt,bezuege,namen)
  for (const nr in gegenstimmen) gegenstimmen[nr]=namenAufloesen({ablehnung:gegenstimmen[nr]},bezuege,namen).ablehnung
  inhalt.zeit=Date.now()
  inhalt.beitraege.push({person:namen.get(bot),inhalt:text,zeit:inhalt.zeit,anzahl:0,zustimmung:[]})
  await db.query("SET LOCAL mitte.aktuelle_namen='ja'")
  await db.query("UPDATE mitte.eintrag SET inhalt=$2,gegenstimmen=$3,fassung=fassung+1 WHERE bereich='fragen' AND id=$1",[diskussion,inhalt,gegenstimmen])
}
export const abgeschlossen=f=>!!(f.verlauf.at(-1)?.abgeschlossen || f.verlauf.at(-1)?.ergebnis)

// Ein Gespräch braucht alle Beteiligten, eine Diskussion muss noch offen sein.
export async function ortErreichbar(db,{bot,kreis,diskussion}) {
  if (diskussion) {
    const {rows:[f]}=await db.query(`SELECT e.inhalt->'verlauf' AS verlauf FROM mitte.eintrag e JOIN mitte.konto k ON k.id=$2 AND k.aktiv
      WHERE e.bereich='fragen' AND e.id=$1`,[diskussion,bot])
    return !!f && !abgeschlossen(f)
  }
  const ids=[...new Set([bot,...kreis])]
  return (await db.query('SELECT 1 FROM mitte.konto WHERE id=ANY($1::int[]) AND aktiv',[ids])).rowCount===ids.length
}

// Der Ort ist ein Vorgang oder nennt wie dieser entweder „kreis“ oder „diskussion“.
export async function botAntwort(db,bot,ort,text) {
  // Die Datenbank nimmt weder Nullzeichen noch halbe Emojis an.
  const inhalt=text.slice(0,100000).replaceAll('\0','').toWellFormed()
  if (!inhalt.trim()) return
  await (ort.diskussion?botKommentar(db,bot,ort.diskussion,inhalt):botNachricht(db,bot,ort.kreis,inhalt))
}

// Läuft in derselben Transaktion wie die Nachricht. Netzzugriffe folgen erst danach im Botdienst.
export async function botsAnstossen(db,profil,m,konten) {
  if (!konten.some(k=>k.bot)) return
  const nummer=name=>konten.find(k=>k.name===name).konto
  const kreis=[profil.id,...empfaenger(m).map(nummer)].sort((a,b)=>a-b)
  // In Direktnachrichten bleibt eine Erwähnung gewöhnlicher Text.
  if (kreis.length<3) return
  await anstossen(db,profil,{kreis,diskussion:null},m.id,m.inhalt,konten)
}

// Nur neue Beiträge zählen. Eine Korrektur oder Stimme beauftragt niemanden.
export async function botsInDiskussion(db,profil,f,alt,konten) {
  if (!konten.some(k=>k.bot)) return
  if (abgeschlossen(f)) {
    if (!abgeschlossen(alt??{verlauf:[]})) await db.query(beendet+' WHERE diskussion=$1 AND aktiv',[f.id])
    return
  }
  const ort={kreis:null,diskussion:f.id}
  if (!alt) return anstossen(db,profil,ort,'0',f.titel+'\n\n'+f.grund,konten)
  for (let i=alt.beitraege.length;i<f.beitraege.length;i++) await anstossen(db,profil,ort,String(i+1),f.beitraege[i].inhalt,konten)
}

const beendet="UPDATE mitte.bot_sitzung SET aktiv=false,status='beendet',naechste=now(),versuche=0,geaendert=now()"

async function anstossen(db,profil,ort,ausloeser,inhalt,konten) {
  const {kreis,diskussion}=ort
  const erwaehnt=erwaehnteKonten(inhalt,konten)
  for (const bot of konten.filter(k=>k.bot)) {
    const {rows:[s]}=await db.query('SELECT id FROM mitte.bot_sitzung WHERE bot=$1 AND (kreis=$2::int[] OR diskussion=$3) AND aktiv FOR UPDATE',[bot.konto,kreis,diskussion])
    if (istStopp(inhalt,bot) && erwaehnt.has(bot.konto)) {
      if (s) await db.query(beendet+' WHERE id=$1',[s.id])
      await botAntwort(db,bot.konto,ort,s?
        'Ich lese hier nicht mehr mit und halte die Sitzung in Devin an. Mit einer neuen Erwähnung fange ich neu an.':
        'Ich lese hier gerade nicht mit.')
      continue
    }
    if (s) {
      await db.query(`UPDATE mitte.bot_sitzung SET anstoss=anstoss+1,ausgeloest=$2,ausloeser=$3,naechste=now(),versuche=0,
        status=CASE WHEN devin_session_id IS NULL THEN 'wartet' ELSE 'arbeitet' END,geaendert=now() WHERE id=$1`,[s.id,profil.id,ausloeser])
      continue
    }
    if (!erwaehnt.has(bot.konto)) continue
    const {rows:[{anzahl}]}=await db.query("SELECT count(*)::int AS anzahl FROM mitte.bot_sitzung WHERE ausgeloest=$1 AND angelegt>now()-interval '1 hour'",[profil.id])
    if (anzahl>=neueSitzungenProStunde) {
      await botAntwort(db,bot.konto,ort,'In der letzten Stunde hast du schon '+neueSitzungenProStunde+' Aufträge gestartet. Bitte versuche es später noch einmal. Es wurde nichts übertragen.')
      continue
    }
    const id=randomUUID()
    await db.query('INSERT INTO mitte.bot_sitzung(id,bot,kreis,diskussion,ausgeloest,ausloeser) VALUES($1,$2,$3,$4,$5,$6)',
      [id,bot.konto,kreis,diskussion,profil.id,ausloeser])
    await auftraggeberMerken(db,id,profil.id)
  }
}

// Private Gespräche nur für Beteiligte, Diskussionen für alle Mitglieder. Je Bot zählt der jüngste Vorgang.
export async function botsitzungenLesen(db,konto) {
  if (!await botBereit(db)) return []
  return (await db.query(`SELECT DISTINCT ON (bot,kreis,diskussion) bot,kreis,diskussion,aktiv,status,session_url AS adresse,links
    FROM mitte.bot_sitzung WHERE kreis @> ARRAY[$1::int] OR diskussion IS NOT NULL ORDER BY bot,kreis,diskussion,angelegt DESC`,[konto])).rows
}

export async function botsitzungenBeenden(db,bot) {
  await db.query(beendet+' WHERE bot=$1 AND aktiv',[bot])
}

// Nach dem Löschen eines Kontos nehmen seine Gespräche nichts mehr an. Zuordnung und Links zu Devin entfallen.
// Diskussionen bleiben für die anderen bestehen. Von dieser Person zuletzt angestoßene Sitzungen enden.
export async function botsKontoVerlassen(db,konto) {
  if (!await botBereit(db)) return
  await karmaKontoVerlassen(db,konto)
  await db.query('DELETE FROM mitte.bot_sitzung WHERE kreis @> ARRAY[$1::int]',[konto])
  await db.query(beendet+' WHERE diskussion IS NOT NULL AND ausgeloest=$1 AND aktiv',[konto])
}
