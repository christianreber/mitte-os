import { randomUUID } from 'node:crypto'
import { changeEvent } from '../api/events.mjs'
import Markdown from '../web/markdown-it/markdown-it.umd.min.js'
import { resolveNames, checkSession, transaction } from './data.mjs'
import { assertThat } from './rules.mjs'
import { planEventMail } from './event-mail.mjs'
import { removeAccountFromBots } from './bots.mjs'
import { former, lock } from './access.mjs'

// The account number remains for posts and ballots. Instead of the address there is a marker
// without @, which can never be a valid address. "offen" applies until the profile photo and
// the Supabase login are also removed.
const isOpen=id=>'loeschung-offen:'+id
const done=id=>'geloescht:'+id

// A reference such as [@Kim](/os/mitglieder/1) contains the name at that time in addition to
// the ID.
function replaceReferences(value,pattern,replacement) {
  if (typeof value==='string') return value.replace(pattern,replacement)
  if (Array.isArray(value)) return value.map(w=>replaceReferences(w,pattern,replacement))
  if (value && typeof value==='object') {
    return Object.fromEntries(Object.entries(value).map(([k,w])=>[k,replaceReferences(w,pattern,replacement)]))
  }
  return value
}

const markdown=Markdown({html:false})

// quote.js links the opening post or an earlier comment of the same discussion. Replace
// only the automatically generated name line, never the wording or code examples.
function anonymizeQuotes(question,references,id,fresh) {
  const sources=new Map()
  function source({person},number) {
    if (references?.[person]!==id) return
    const target='/os/frage/'+question.id+(number?'?kommentar='+number:'')
    const name=person.replace(/[\[\]\\]/g,'\\$&')
    sources.set(`> [${name}](${target})`,`> [${fresh}](${target})`)
  }
  source(question,0)
  for (const [i,b] of question.beitraege.entries()) {
    if (sources.size && b.inhalt.includes('](/os/frage/')) {
      const lines=b.inhalt.split(/(\r\n?|\n)/)
      for (const block of markdown.parse(b.inhalt,{})) {
        if (block.type!=='blockquote_open' || block.level!==0) continue
        const n=2*block.map[0] // The line breaks are preserved between the lines.
        const replacement=sources.get(lines[n])
        if (replacement && lines[n+2]?.startsWith('> ')) lines[n]=replacement
      }
      b.inhalt=lines.join('')
    }
    source(b,i+1)
  }
}

async function anonymizePosts(db,id) {
  const {rows:accounts}=await db.query('SELECT id,name FROM mitte.konto WHERE uid IS NOT NULL')
  const names=new Map(accounts.map(k=>[k.id,k.name]))
  const fresh=names.get(id)
  const pattern=new RegExp(String.raw`\[@(?:\\.|[^\]\\])*\]\(/os/mitglieder/${id}\)`,'g')
  const {rows}=await db.query(`SELECT bereich,id,inhalt,zusatz,gegenstimmen,bezuege FROM mitte.eintrag
    WHERE bereich<>'profil' AND (EXISTS (SELECT 1 FROM jsonb_each(bezuege) b WHERE b.value=to_jsonb($1::int))
      OR position($2 in inhalt::text)>0)`,[id,'](/os/mitglieder/'+id+')'])
  // All names come from the current mapping right away. The database thereby also replaces earlier
  // references.
  await db.query("SET LOCAL mitte.aktuelle_namen='ja'")
  for (const e of rows) {
    if (e.bereich==='fragen') anonymizeQuotes(e.inhalt,e.bezuege,id,fresh)
    const content=replaceReferences(resolveNames(e.inhalt,e.bezuege,names),pattern,`[@${fresh}](/os/mitglieder/${id})`)
    const {zusatz: extra,gegenstimmen: votesAgainst}=e
    if (extra?.hilfe) resolveNames(extra,e.bezuege,names)
    for (const nr in votesAgainst) votesAgainst[nr]=resolveNames({ablehnung:votesAgainst[nr]},e.bezuege,names).ablehnung
    // A team needs at least one member. Only then does the place remain without a name.
    if (e.bereich==='teams' && content.mitglieder.length>1) content.mitglieder=content.mitglieder.filter(n=>n!==fresh)
    await db.query('UPDATE mitte.eintrag SET inhalt=$3,zusatz=$4,gegenstimmen=$5,fassung=fassung+1 WHERE bereich=$1 AND id=$2',
      [e.bereich,e.id,content,extra,votesAgainst])
  }
}

// Extension 009 is approved independently of account deletion. The account
// block prevents a new recording start during the same period.
async function checkRecordings(db,id,confirmed) {
  const {rows:[{vorhanden: existing}]}=await db.query("SELECT to_regclass('mitte.aufnahme') IS NOT NULL AS vorhanden")
  if (!existing) return
  // Another person can also hold the last delete permission, for
  // example after a block of the account that started the recording.
  const alone=`$1=ANY(a.beteiligte) AND NOT EXISTS (
    SELECT 1 FROM mitte.konto k WHERE k.id=ANY(a.beteiligte)
      AND k.id<>$1 AND k.aktiv AND k.uid IS NOT NULL)`
  const active=await db.query(`SELECT 1 FROM mitte.aufnahme a
    WHERE a.status IN ('startet','laeuft','stoppt') AND (a.von=$1 OR (${alone})) FOR UPDATE`,[id])
  assertThat(!active.rowCount,423)
  // The last member with delete permission decides themselves. Without
  // confirmation, the whole transaction including this flag is rolled back.
  const last=await db.query(`UPDATE mitte.aufnahme a SET status='geloescht'
    WHERE a.status='fertig' AND ${alone}`,[id])
  assertThat(!last.rowCount || confirmed===true,428)
}

// Past events remain unchanged. Own upcoming ones are canceled, the member leaves the others.
async function leaveEvents(db,id) {
  const changed=[]
  const now=Date.now()
  const {rows}=await db.query("SELECT id,inhalt FROM mitte.termin WHERE inhalt->'kreis' @> to_jsonb($1::int) FOR UPDATE",[id])
  for (const {id:nr,inhalt:t} of rows) {
    if (t.abgesagt || (t.zeit?t.zeit+t.dauer*60000:t.zeiten.at(-1))<=now) continue
    let fresh
    if (t.von===id) {
      fresh=changeEvent(t,{aktion:'absagen',version:t.version},id,now)
      // Only those who already received a calendar invitation by email also get the
      // cancellation.
      planEventMail(fresh,!!t.kalenderstand,t)
    } else {
      fresh={...t,version:t.version+1,kreis:t.kreis.filter(k=>k!==id)}
      for (const field of ['antworten','teilnahmen','einladungen']) {
        if (t[field]) fresh[field]=Object.fromEntries(Object.entries(t[field]).filter(([k])=>Number(k)!==id))
      }
    }
    await db.query('UPDATE mitte.termin SET inhalt=$2 WHERE id=$1',[nr,fresh])
    changed.push([t,fresh])
  }
  return changed
}

export function accountDeletion(pool,provider,storage) {
  // External services only after saving. After a disruption, production catches up on this part.
  async function cleanUp({id,uid}) {
    const {rows}=await pool.query(`SELECT b.pfad FROM mitte.bild b JOIN mitte.eintrag e ON e.bereich=b.bereich AND e.id=b.eintrag
      WHERE e.bereich='profil' AND e.autor=$1`,[id])
    for (const {pfad: path} of rows) await storage.entfernen(path)
    await provider.entfernen(uid)
    await pool.query('UPDATE mitte.konto SET mail=$2,uid=$3 WHERE id=$1 AND mail=$4',[id,done(id),randomUUID(),isOpen(id)])
  }
  async function remove(profile,deleteRecordings=false) {
    // Only production grants admin rights. Without the configured admins, the service does not start.
    assertThat(!profile.verwaltung && !profile.freigabe,403)
    const {id}=profile
    const {uid,termine: events}=await transaction(pool,async db=>{
      await db.query('SELECT version FROM mitte.stand FOR UPDATE')
      await checkSession(db,profile)
      const {rows:[k]}=await db.query('SELECT uid,mail FROM mitte.konto WHERE id=$1 FOR UPDATE',[id])
      await checkRecordings(db,id,deleteRecordings)
      await lock(db,id,false)
      if ((await db.query("SELECT to_regclass('mitte.mobil_vorgang') AS t")).rows[0].t) {
        await db.query('DELETE FROM mitte.mobil_vorgang WHERE konto=$1',[id])
      }
      await removeAccountFromBots(db,id)
      await db.query('DELETE FROM mitte.rueckweg WHERE konto=$1',[id])
      await db.query('DELETE FROM mitte.linkcode WHERE mail=$1',[k.mail])
      // The database also removes the history and reply channels of one's own
      // application.
      await db.query('DELETE FROM mitte.bewerbung WHERE konto=$1 OR mail=$2',[id,k.mail])
      await db.query('UPDATE mitte.hinweis SET kontext=NULL WHERE konto=$1',[id])
      await db.query("DELETE FROM mitte.meldung WHERE bereich='profil' AND autor=$1",[id])
      await db.query("UPDATE mitte.eintrag SET inhalt='{}',fassung=fassung+1 WHERE bereich='profil' AND autor=$1",[id])
      await db.query(`UPDATE mitte.konto SET name=$2,mail=$3,ort='',persoenlich='{}',beitragskonto=NULL,beigetreten=NULL,teilnahme=NULL WHERE id=$1`,
        [id,former+' '+id,isOpen(id)])
      await anonymizePosts(db,id)
      // Migration 013 is approved independently of the account deletion.
      const {rows:[{chat}]}=await db.query("SELECT to_regclass('mitte.reaktion') IS NOT NULL AS chat")
      if (chat) await db.query('DELETE FROM mitte.reaktion WHERE konto=$1',[id])
      const events=await leaveEvents(db,id)
      await db.query("INSERT INTO mitte.protokoll(konto,aktion,ziel) VALUES($1,'konto-geloescht',$2)",[id,String(id)])
      await db.query('UPDATE mitte.stand SET version=version+1')
      return {uid:k.uid,termine: events}
    })
    await cleanUp({id,uid}).catch(()=>console.warn('Löschung eines Kontos noch unvollständig. Der nächste Lauf holt den Rest nach.'))
    return events
  }
  async function catchUp() {
    const {rows}=await pool.query("SELECT id,uid FROM mitte.konto WHERE mail='loeschung-offen:'||id")
    for (const k of rows) {
      await cleanUp(k).catch(()=>console.error('Löschung eines Kontos weiterhin unvollständig.',k.id))
    }
  }
  return {loeschen: remove,catchUp}
}

export function deletionRun(pool,provider,storage) {
  const {catchUp}=accountDeletion(pool,provider,storage)
  const check=()=>catchUp().catch(()=>console.error('Offene Kontolöschungen konnten nicht geprüft werden.'))
  void check()
  const timer=setInterval(check,60*60*1000)
  timer.unref()
  return ()=>clearInterval(timer)
}
