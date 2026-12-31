import {randomUUID} from 'node:crypto'
import {devinAdapter} from '../api/devin.mjs'
import {mentionedAccounts} from '../api/notifications.mjs'
import {recipient} from '../api/messages.mjs'
import {resolveNames} from './data.mjs'
import {recordRequester,removeAccountFromKarma} from './karma.mjs'

// Every adapter offers isConfigured(), onMention(), onThreadMessage(), poll(), findAgain() and archive().
// Another provider only needs an entry in this list.
export const botRegistry=(env,options)=>new Map([devinAdapter(env,options)].map(a=>[a.id,a]))
export const adapterNames={devin:'Devin'}

// Bots never have an address with @. The condition also applies before migration 014.
export const notBot=(table='')=>`position('@' in ${table}mail)>0`
export const botsReady=async db=>(await db.query("SELECT to_regclass('mitte.bot_sitzung') IS NOT NULL AS bereit")).rows[0].bereit

const newSessionsPerHour=10

export async function registerBot(db,{name,adapter,description=''}) {
  const {rows:[k]}=await db.query(`INSERT INTO mitte.konto(mail,name,uid,bot) VALUES('bot:'||lower($1),$1,$2,$3)
    ON CONFLICT DO NOTHING RETURNING id`,[name,randomUUID(),adapter])
  if (!k) return
  await db.query("INSERT INTO mitte.eintrag(bereich,id,autor,inhalt,fassung) VALUES('profil',$1,$2,$3,1)",[randomUUID(),k.id,{beitrag: description}])
  await db.query('UPDATE mitte.stand SET version=version+1')
  return k.id
}

// Runs when the main service starts. The service does not create a blocked bot again.
export async function createBots(pool) {
  if (!await botsReady(pool)) return console.warn('Bots brauchen die Datenbankerweiterung 014.')
  const {rowCount}=await pool.query("SELECT 1 FROM mitte.konto WHERE bot='devin'")
  if (rowCount) return
  const id=await registerBot(pool,{name:'mitgebaut',adapter:'devin',
    description:'Ich setze Aufgaben mit Devin um. Erwähne mich in einem Gruppengespräch oder einer Diskussion. Der gesamte Verlauf und neue Beiträge gehen dann an Devin.'})
  if (!id) console.warn('Der Name „mitgebaut“ ist vergeben. Die Verwaltung kann den Bot unter einem anderen Namen anlegen.')
}

// A reply as a guest is addressed to everyone involved. The people in the conversation stay the same.
async function botMessage(db,bot,circle,content) {
  const {rows}=await db.query('SELECT id,name FROM mitte.konto WHERE id=ANY($1::int[])',[[bot,...circle]])
  const name=id=>rows.find(k=>k.id===id).name
  const to=circle.filter(k=>k!==bot), id=randomUUID()
  await db.query(`INSERT INTO mitte.eintrag(bereich,id,autor,empfang,weitere,inhalt,fassung,zusatz)
    VALUES('nachrichten',$1,$2,$3,$4,$5,1,$6)`,[id,bot,to[0],to.slice(1),
    {id,von:name(bot),an:to.map(name),zeit:Date.now(),inhalt: content,gelesen:[]},
    {bot:circle.includes(bot)?'mitglied':'gast'}])
}

function isStop(content,bot) {
  const text=content.replace(new RegExp(String.raw`\[@(?:\\.|[^\]\\])*\]\(/os/mitglieder/${bot.konto}\)`,'g'),'')
    .toLowerCase().replaceAll('@'+bot.name.toLowerCase(),'')
  return /^\s*stopp?\s*[.!]?\s*$/.test(text)
}

export const completed=f=>!!(f.verlauf.at(-1)?.abgeschlossen || f.verlauf.at(-1)?.ergebnis)

// A conversation needs everyone involved, a discussion must still be open.
export async function placeReachable(db,{bot,kreis: circle,diskussion: discussion}) {
  if (discussion) {
    const {rows:[f]}=await db.query(`SELECT e.inhalt->'verlauf' AS verlauf FROM mitte.eintrag e JOIN mitte.konto k ON k.id=$2 AND k.aktiv
      WHERE e.bereich='fragen' AND e.id=$1`,[discussion,bot])
    return !!f && !completed(f)
  }
  const ids=[...new Set([bot,...circle])]
  return (await db.query('SELECT 1 FROM mitte.konto WHERE id=ANY($1::int[]) AND aktiv',[ids])).rowCount===ids.length
}

// A discussion post always follows the last one. After closing, none is added.
async function botPost(db,bot,discussion,text) {
  const {rows:[e]}=await db.query("SELECT inhalt,gegenstimmen,bezuege FROM mitte.eintrag WHERE bereich='fragen' AND id=$1 FOR UPDATE",[discussion])
  if (!e || completed(e.inhalt)) return
  const {rows}=await db.query('SELECT id,name FROM mitte.konto WHERE uid IS NOT NULL')
  const names=new Map(rows.map(k=>[k.id,k.name]))
  // As when a member saves, the entry afterwards contains only current names.
  const {gegenstimmen: votesAgainst,bezuege: references}=e,content=resolveNames(e.inhalt,references,names)
  for (const nr in votesAgainst) votesAgainst[nr]=resolveNames({ablehnung:votesAgainst[nr]},references,names).ablehnung
  content.zeit=Date.now()
  content.beitraege.push({person:names.get(bot),inhalt: text,zeit:content.zeit,anzahl:0,zustimmung:[]})
  await db.query("SET LOCAL mitte.aktuelle_namen='ja'")
  await db.query("UPDATE mitte.eintrag SET inhalt=$2,gegenstimmen=$3,fassung=fassung+1 WHERE bereich='fragen' AND id=$1",[discussion,content,votesAgainst])
}

// The place is a session or, like one, names either "kreis" or "diskussion".
export async function botReply(db,bot,place,text) {
  // The database accepts neither null characters nor half emojis.
  const content=text.slice(0,100000).replaceAll('\0','').toWellFormed()
  if (!content.trim()) return
  await (place.diskussion?botPost(db,bot,place.diskussion,content):botMessage(db,bot,place.kreis,content))
}

const ended="UPDATE mitte.bot_sitzung SET aktiv=false,status='beendet',naechste=now(),versuche=0,geaendert=now()"

// Runs in the same transaction as the message. Network access only follows later in the bot service.
export async function triggerBots(db,profile,m,accounts) {
  if (!accounts.some(k=>k.bot)) return
  const number=name=>accounts.find(k=>k.name===name).konto
  const circle=[profile.id,...recipient(m).map(number)].sort((a,b)=>a-b)
  // In direct messages, a mention remains ordinary text.
  if (circle.length<3) return
  await trigger(db,profile,{kreis: circle,diskussion:null},m.id,m.inhalt,accounts)
}

// Only new posts count. A correction or vote does not commission anyone.
export async function triggerBotsInDiscussion(db,profile,f,old,accounts) {
  if (!accounts.some(k=>k.bot)) return
  if (completed(f)) {
    if (!completed(old??{verlauf:[]})) await db.query(ended+' WHERE diskussion=$1 AND aktiv',[f.id])
    return
  }
  const place={kreis:null,diskussion:f.id}
  if (!old) return trigger(db,profile,place,'0',f.titel+'\n\n'+f.grund,accounts)
  for (let i=old.beitraege.length;i<f.beitraege.length;i++) await trigger(db,profile,place,String(i+1),f.beitraege[i].inhalt,accounts)
}

async function trigger(db,profile,place,source,content,accounts) {
  const {kreis: circle,diskussion: discussion}=place
  const mentioned=mentionedAccounts(content,accounts)
  for (const bot of accounts.filter(k=>k.bot)) {
    const {rows:[s]}=await db.query('SELECT id FROM mitte.bot_sitzung WHERE bot=$1 AND (kreis=$2::int[] OR diskussion=$3) AND aktiv FOR UPDATE',[bot.konto,circle,discussion])
    if (isStop(content,bot) && mentioned.has(bot.konto)) {
      if (s) await db.query(ended+' WHERE id=$1',[s.id])
      await botReply(db,bot.konto,place,s?
        'Ich lese hier nicht mehr mit und halte die Sitzung in Devin an. Mit einer neuen Erwähnung fange ich neu an.':
        'Ich lese hier gerade nicht mit.')
      continue
    }
    if (s) {
      await db.query(`UPDATE mitte.bot_sitzung SET anstoss=anstoss+1,ausgeloest=$2,ausloeser=$3,naechste=now(),versuche=0,
        status=CASE WHEN devin_session_id IS NULL THEN 'wartet' ELSE 'arbeitet' END,geaendert=now() WHERE id=$1`,[s.id,profile.id,source])
      continue
    }
    if (!mentioned.has(bot.konto)) continue
    const {rows:[{anzahl: count}]}=await db.query("SELECT count(*)::int AS anzahl FROM mitte.bot_sitzung WHERE ausgeloest=$1 AND angelegt>now()-interval '1 hour'",[profile.id])
    if (count>=newSessionsPerHour) {
      await botReply(db,bot.konto,place,'In der letzten Stunde hast du schon '+newSessionsPerHour+' Aufträge gestartet. Bitte versuche es später noch einmal. Es wurde nichts übertragen.')
      continue
    }
    const id=randomUUID()
    await db.query('INSERT INTO mitte.bot_sitzung(id,bot,kreis,diskussion,ausgeloest,ausloeser) VALUES($1,$2,$3,$4,$5,$6)',
      [id,bot.konto,circle,discussion,profile.id,source])
    await recordRequester(db,id,profile.id)
  }
}

// Private conversations only for those involved, discussions for all members. The latest session per bot counts.
export async function readBotSessions(db,account) {
  if (!await botsReady(db)) return []
  return (await db.query(`SELECT DISTINCT ON (bot,kreis,diskussion) bot,kreis,diskussion,aktiv,status,session_url AS adresse,links
    FROM mitte.bot_sitzung WHERE kreis @> ARRAY[$1::int] OR diskussion IS NOT NULL ORDER BY bot,kreis,diskussion,angelegt DESC`,[account])).rows
}

export async function endBotSessions(db,bot) {
  await db.query(ended+' WHERE bot=$1 AND aktiv',[bot])
}

// After an account is deleted, its conversations accept nothing more. The mapping and links to Devin are removed.
// Discussions remain for the others. Sessions last triggered by this person end.
export async function removeAccountFromBots(db,account) {
  if (!await botsReady(db)) return
  await removeAccountFromKarma(db,account)
  await db.query('DELETE FROM mitte.bot_sitzung WHERE kreis @> ARRAY[$1::int]',[account])
  await db.query(ended+' WHERE diskussion IS NOT NULL AND ausgeloest=$1 AND aktiv',[account])
}
