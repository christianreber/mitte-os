import {randomUUID} from 'node:crypto'
import {devinAdapter} from '../api/devin.mjs'
import {erwaehnteKonten} from '../api/benachrichtigungen.mjs'
import {empfaenger} from '../api/nachrichten.mjs'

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
    beitrag:'Ich setze Aufgaben mit Devin um. Erwähne mich in einem Gespräch. Der gesamte Verlauf und neue Nachrichten gehen dann an Devin.'})
  if (!id) console.warn('Der Name „mitgebaut“ ist vergeben. Die Verwaltung kann den Bot unter einem anderen Namen anlegen.')
}

// Eine Antwort als Gast richtet sich an alle Beteiligten. Der Personenkreis des Gesprächs bleibt gleich.
export async function botNachricht(db,bot,kreis,inhalt) {
  const {rows}=await db.query('SELECT id,name FROM mitte.konto WHERE id=ANY($1::int[])',[[bot,...kreis]])
  const name=id=>rows.find(k=>k.id===id).name
  const an=kreis.filter(k=>k!==bot), id=randomUUID()
  const [empfang,...weitere]=an
  await db.query(`INSERT INTO mitte.eintrag(bereich,id,autor,empfang,weitere,inhalt,fassung,zusatz)
    VALUES('nachrichten',$1,$2,$3,$4,$5,1,$6)`,[id,bot,empfang,weitere.length?weitere:null,
    {id,von:name(bot),an:an.length===1?name(an[0]):an.map(name),zeit:Date.now(),inhalt:inhalt.slice(0,100000),gelesen:[]},
    {bot:kreis.includes(bot)?'mitglied':'gast'}])
}

function istStopp(inhalt,bot) {
  const text=inhalt.replace(new RegExp(String.raw`\[@(?:\\.|[^\]\\])*\]\(/os/mitglieder/${bot.konto}\)`,'g'),'')
    .toLowerCase().replaceAll('@'+bot.name.toLowerCase(),'')
  return /^\s*stopp?\s*[.!]?\s*$/.test(text)
}

// Läuft in derselben Transaktion wie die Nachricht. Netzzugriffe folgen erst danach im Botdienst.
export async function botsAnstossen(db,profil,m,konten) {
  const bots=konten.filter(k=>k.bot)
  if (!bots.length) return
  const nummer=name=>konten.find(k=>k.name===name).konto
  const kreis=[profil.id,...empfaenger(m).map(nummer)].sort((a,b)=>a-b)
  const erwaehnt=erwaehnteKonten(m.inhalt,konten)
  for (const bot of bots) {
    const direkt=kreis.length===2 && kreis.includes(bot.konto)
    const {rows:[s]}=await db.query('SELECT id FROM mitte.bot_sitzung WHERE bot=$1 AND kreis=$2::int[] AND aktiv FOR UPDATE',[bot.konto,kreis])
    if (istStopp(m.inhalt,bot) && (direkt || erwaehnt.has(bot.konto))) {
      if (s) await db.query("UPDATE mitte.bot_sitzung SET aktiv=false,status='beendet',naechste=now(),versuche=0,geaendert=now() WHERE id=$1",[s.id])
      await botNachricht(db,bot.konto,kreis,s?
        'Ich lese hier nicht mehr mit und halte die Sitzung in Devin an. Mit einer neuen Erwähnung fange ich neu an.':
        'Ich lese in diesem Gespräch gerade nicht mit.')
      continue
    }
    if (s) {
      await db.query(`UPDATE mitte.bot_sitzung SET anstoss=anstoss+1,ausgeloest=$2,ausloeser=$3,naechste=now(),versuche=0,
        status=CASE WHEN devin_session_id IS NULL THEN 'wartet' ELSE 'arbeitet' END,geaendert=now() WHERE id=$1`,[s.id,profil.id,m.id])
      continue
    }
    if (!direkt && !erwaehnt.has(bot.konto)) continue
    const {rows:[{anzahl}]}=await db.query("SELECT count(*)::int AS anzahl FROM mitte.bot_sitzung WHERE ausgeloest=$1 AND angelegt>now()-interval '1 hour'",[profil.id])
    if (anzahl>=neueSitzungenProStunde) {
      await botNachricht(db,bot.konto,kreis,'In der letzten Stunde hast du schon '+neueSitzungenProStunde+' Aufträge gestartet. Bitte versuche es später noch einmal. Es wurde nichts übertragen.')
      continue
    }
    await db.query('INSERT INTO mitte.bot_sitzung(id,bot,kreis,ausgeloest,ausloeser) VALUES($1,$2,$3,$4,$5)',
      [randomUUID(),bot.konto,kreis,profil.id,m.id])
  }
}

// Nur Gespräche der angemeldeten Person, je Bot der jüngste Vorgang.
export async function botsitzungenLesen(db,konto) {
  if (!await botBereit(db)) return []
  return (await db.query(`SELECT DISTINCT ON (bot,kreis) bot,kreis,aktiv,status,session_url AS adresse,links
    FROM mitte.bot_sitzung WHERE kreis @> ARRAY[$1::int] ORDER BY bot,kreis,angelegt DESC`,[konto])).rows
}

export async function botsitzungenBeenden(db,bot) {
  await db.query("UPDATE mitte.bot_sitzung SET aktiv=false,status='beendet',naechste=now(),versuche=0,geaendert=now() WHERE bot=$1 AND aktiv",[bot])
}
