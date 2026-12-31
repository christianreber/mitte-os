import {randomUUID} from 'node:crypto'
import {accessDenied,BotError,requestDenied,textLimit,unreachable} from '../api/devin.mjs'
import {bundle,continuation,discussionContinuation,introduction} from '../api/bot-history.mjs'
import {botReply,completed} from './bots.mjs'
import {transaction} from './data.mjs'

const minute=60*1000
const maxAttempts=10
const columns=new Set(['aktiv','status','devin_session_id','session_url','links','last_event_id','lesezeichen',
  'gesendet','gesendet_teil','gesendet_am','bearbeitet','versuche','leerlauf'])

// Check often right after a message, less often during long work.
export function pollInterval(quiet) {
  return quiet<2*minute?5:quiet<15*minute?15:60
}
export const retryDelay=(attempt,requested)=>Math.max(requested??0,Math.min(300,5*2**(attempt-1)))

const notices={
  setup:'Ich bin noch nicht eingerichtet. Es wurde nichts an Devin übertragen. Die Verwaltung kann den Zugang hinterlegen.',
  accessMissing:'Mein Zugang zu Devin fehlt gerade. Neue Beiträge werden nicht übertragen.',
  access:'Devin hat meinen Zugang abgelehnt. Bitte die Verwaltung, den Schlüssel und seine Rechte zu prüfen.',
  denied:'Devin hat die Anfrage abgelehnt. Erwähne mich noch einmal, um neu zu beginnen.',
  network:'Devin ist seit mehreren Versuchen nicht erreichbar. Erwähne mich später noch einmal.',
  quota:'Das Kontingent bei Devin ist aufgebraucht. Bitte die Verwaltung, es zu prüfen.',
  error:'Devin hat die Sitzung mit einem Fehler beendet. Erwähne mich noch einmal, um neu zu beginnen.'
}
const started=(name,url,discussion)=>`Ich arbeite daran. Bis zum Stopp gehen alle ${discussion?'neuen Beiträge in dieser Diskussion':'Nachrichten in diesem Gespräch'} an Devin. `+
  `Mit „@${name} stopp“ beendest du das.`+(url?`\n\n[Sitzung in Devin öffnen](${url})`:'')

export function botService(pool,adapters,{links='https://mitte.de',tick=3000,interval=pollInterval,limit=textLimit,gracePeriod=minute}={}) {
  let replied=()=>{}

  async function due() {
    const lock=randomUUID()
    // Several instances never take over the same session.
    const {rows}=await pool.query(`WITH f AS (SELECT id FROM mitte.bot_sitzung
        WHERE naechste<=now() AND (gesperrt_bis IS NULL OR gesperrt_bis<now())
        ORDER BY naechste LIMIT 5 FOR UPDATE SKIP LOCKED)
      UPDATE mitte.bot_sitzung s SET sperre=$1,gesperrt_bis=now()+interval '3 minutes'
      FROM f,mitte.konto k WHERE s.id=f.id AND k.id=s.bot
      RETURNING s.*,k.name AS botname,k.bot AS adapter`,[lock])
    return rows
  }

  // A conversation needs everyone involved, a discussion must still be open.
  async function reachable(db,s) {
    if (s.diskussion) {
      const {rows:[f]}=await db.query(`SELECT e.inhalt->'verlauf' AS verlauf FROM mitte.eintrag e JOIN mitte.konto k ON k.id=$2 AND k.aktiv
        WHERE e.bereich='fragen' AND e.id=$1`,[s.diskussion,s.bot])
      return !!f && !completed(f)
    }
    const ids=[...new Set([s.bot,...s.kreis])]
    return (await db.query('SELECT 1 FROM mitte.konto WHERE id=ANY($1::int[]) AND aktiv',[ids])).rowCount===ids.length
  }

  // Posts, bookmark and status belong together. After a crash, nothing appears twice.
  async function record(s,values,{seconds=null,posts=[],more=false}={}) {
    let fresh=0
    const active=await transaction(pool,async db=>{
      await db.query('SELECT version FROM mitte.stand FOR UPDATE')
      const {rows:[now]}=await db.query('SELECT * FROM mitte.bot_sitzung WHERE id=$1 AND sperre=$2 FOR UPDATE',[s.id,s.sperre])
      if (!now) return false
      if (!now.aktiv) {
        // After a stop, keep only the link. The next run halts the session.
        await db.query(`UPDATE mitte.bot_sitzung SET sperre=NULL,gesperrt_bis=NULL,naechste=now(),
          devin_session_id=coalesce(devin_session_id,$2),session_url=coalesce(session_url,$3) WHERE id=$1`,
          [s.id,values.devin_session_id??null,values.session_url??null])
        if (values.session_url) await db.query('UPDATE mitte.stand SET version=version+1')
        return false
      }
      const blocked=!await reachable(db,s)
      if (blocked) {
        values={aktiv:false,status:'beendet'}
        posts=[]
      }
      for (const {id,text} of posts) {
        const r=await db.query('INSERT INTO mitte.bot_ereignis(sitzung,ereignis) VALUES($1,$2) ON CONFLICT DO NOTHING',[s.id,id])
        if (!r.rowCount) continue
        await botReply(db,s.bot,s,text)
        fresh++
      }
      const open=now.anstoss>(values.bearbeitet??now.bearbeitet)
      // A new message may have arrived during the request. Its status takes precedence.
      if (open && values.aktiv!==false && !values.versuche) { delete values.status; seconds=0 }
      const visible=['status','session_url','aktiv'].some(k=>k in values && values[k]!==now[k]) ||
        ('links' in values && JSON.stringify(values.links)!==JSON.stringify(now.links))
      const fields=Object.keys(values)
      if (fields.some(k=>!columns.has(k))) throw new Error('Unbekannte Spalte.')
      const content=fields.map(k=>k==='links'?JSON.stringify(values[k]):values[k])
      await db.query(`UPDATE mitte.bot_sitzung SET ${fields.map((k,i)=>k+'=$'+(i+3)+',').join('')}
        naechste=now()+$2*interval '1 second'${visible || fresh?',geaendert=now()':''},
        ${more?"gesperrt_bis=now()+interval '3 minutes'":'sperre=NULL,gesperrt_bis=NULL'} WHERE id=$1`,
        [s.id,blocked?0:values.aktiv===false?null:seconds,...content])
      if (visible || fresh) await db.query('UPDATE mitte.stand SET version=version+1')
      return values.aktiv!==false
    })
    // Only after saving. An open chat then loads the reply at once.
    if (fresh && s.kreis) replied(s.kreis)
    return active
  }
  const finish=(s,reason,status='fehler')=>record(s,{aktiv:false,status},{posts:reason?[{id:'hinweis:'+reason,text:notices[reason]}]:[]})

  // The circle determines the conversation. Replies as a guest belong to it, other conversations never do.
  async function conversation(s) {
    const {rows}=await pool.query(`SELECT e.id,e.erstellt AS created,e.inhalt->>'inhalt' AS content,(e.inhalt->>'zeit')::bigint AS time,
        e.umfrage->'vorgabe' AS poll,e.autor=$1 AS bot,k.name
      FROM mitte.eintrag e JOIN mitte.konto k ON k.id=e.autor
      WHERE e.bereich='nachrichten' AND e.erstellt>$3 AND (e.autor=$1 OR e.autor=ANY($2::int[]))
        AND (SELECT array_agg(DISTINCT x ORDER BY x) FROM unnest(CASE WHEN e.zusatz->>'bot'='gast'
          THEN ARRAY[e.empfang] ELSE ARRAY[e.autor,e.empfang] END || coalesce(e.weitere,'{}'::int[])) x)=$2::int[]
        AND NOT EXISTS (SELECT 1 FROM mitte.meldung m WHERE m.bereich='nachrichten' AND m.eintrag=e.id
          AND (m.stand='entfernt' OR (m.stand='offen' AND m.verdeckt)))
      ORDER BY e.erstellt`,[s.bot,s.kreis,s.gesendet])
    return rows.map(m=>({...m,created:Number(m.created),time:Number(m.time)}))
  }

  // Only this one entry. Deleted and provisionally blocked posts stay in MITTE OS.
  async function discussion(s) {
    const {rows:[e]}=await pool.query(`SELECT inhalt,bezuege,umfrage,geloescht,ARRAY(SELECT nr FROM mitte.meldung m WHERE m.bereich='fragen'
        AND m.eintrag=e.id AND (m.stand='entfernt' OR (m.stand='offen' AND m.verdeckt))) AS gesperrt
      FROM mitte.eintrag e WHERE bereich='fragen' AND id=$1`,[s.diskussion])
    const {rows}=await pool.query('SELECT id,name FROM mitte.konto WHERE uid IS NOT NULL')
    const names=new Map(rows.map(k=>[k.id,k.name]))
    const {titel: title,grund: reason,person,zeit: time,beitraege: posts}=e.inhalt
    const removed=new Set([...e.geloescht??[],...e.gesperrt])
    return [{person,zeit: time,inhalt:'Titel: '+title+(reason.trim()?'\n\n'+reason:'')},...posts].map((b,nr)=>{
      const account=e.bezuege?.[b.person]
      return {id:String(nr),created:nr+1,time:b.zeit,content:b.inhalt,name:names.get(account)??b.person,bot:account===s.bot,
        poll:nr?e.umfrage?.antworten?.[nr]:e.umfrage?.vorgabe}
    }).filter((b,nr)=>!removed.has(nr) && b.created>Number(s.gesendet))
  }
  // Earlier replies only belong to the history of a new session. Devin never gets its own texts back.
  const history=async s=>(await (s.diskussion?discussion(s):conversation(s))).filter(m=>!m.bot || !s.devin_session_id)

  async function transmit(s,a) {
    for (;;) {
      if (!await reachable(pool,s)) return finish(s,null,'beendet')
      const messages=await history(s)
      const isNew=!s.devin_session_id
      const request=messages.find(m=>m.id===s.ausloeser)
      if (isNew && !request) return finish(s,null,'beendet')
      if (!messages.length) return record(s,{bearbeitet:s.anstoss,versuche:0},{seconds:interval(0)})
      const head=isNew?introduction({discussion:!!s.diskussion,bot:s.botname,request,origin:links,
        participants:[...new Set(messages.filter(m=>!m.bot).map(m=>m.name))]}):s.diskussion?discussionContinuation:continuation
      const p=bundle({head,messages,part:Number(s.gesendet_teil),origin:links,limit})
      const values={gesendet:p.until || s.gesendet,gesendet_teil:p.part,gesendet_am:new Date(),versuche:0,leerlauf:0,status:'arbeitet',
        ...p.complete && {bearbeitet:s.anstoss}}
      const posts=[]
      if (isNew) {
        let session=s.versucht===null?null:await a.findAgain(s.id)
        if (session) {
          // Messages may have been added since the first attempt. They follow in the next pass.
          Object.assign(values,{gesendet:s.versucht,gesendet_teil:s.versucht_teil})
          delete values.bearbeitet
          p.complete=false
        } else {
          await pool.query('UPDATE mitte.bot_sitzung SET versucht=$3,versucht_teil=$4 WHERE id=$1 AND sperre=$2',[s.id,s.sperre,p.until,p.part])
          session=await a.onMention({identifier:s.id,title:'MITTE OS · '+s.botname,text:p.text})
        }
        const {id,url}=session
        Object.assign(values,{devin_session_id:id,session_url:url})
        posts.push({id:'hinweis:beginn',text:started(s.botname,url,!!s.diskussion)})
      } else await a.onThreadMessage({session:s.devin_session_id,text:p.text})
      Object.assign(s,values)
      if (!await record(s,{...values},{posts,seconds:interval(0),more:!p.complete}) || p.complete) return
    }
  }

  async function lookUp(s,a) {
    const r=await a.poll({session:s.devin_session_id,bookmark:s.lesezeichen})
    const {rows}=await pool.query('SELECT ereignis FROM mitte.bot_ereignis WHERE sitzung=$1',[s.id])
    const known=new Set(rows.map(e=>e.ereignis))
    const posts=r.replies.filter(m=>!known.has(m.id))
    const values={status:r.status,links:r.links,versuche:0,lesezeichen:r.bookmark,leerlauf:0}
    if (r.url) values.session_url=r.url
    if (posts.length) values.last_event_id=posts.at(-1).id
    if (r.ended) {
      if (r.status==='fehler') {
        const reason=r.reason??'error'
        posts.push({id:'hinweis:'+reason,text:notices[reason]})
      }
      return record(s,{...values,aktiv:false},{posts})
    }
    const now=Date.now()
    if (r.idle) {
      // Shortly after a message, Devin may still report the old idle state.
      const recent=!posts.length && !s.leerlauf && now-s.gesendet_am<gracePeriod
      if (recent) return record(s,{...values,status:'arbeitet'},{posts,seconds:interval(0)})
      // A second look catches a reply that only appears after the status.
      const idleRuns=s.leerlauf+1
      return record(s,{...values,leerlauf: idleRuns},{posts,seconds:idleRuns<2 || posts.length?interval(0):null})
    }
    const quiet=now-Math.max(s.gesendet_am,s.geaendert)
    if (quiet>24*60*minute && !posts.length) return record(s,{...values,status:'pausiert'})
    return record(s,values,{posts,seconds:interval(quiet)})
  }

  // An ended session accepts nothing more. The complete history then goes into a new one.
  function startOver(s) {
    return transaction(pool,async db=>{
      const r=await db.query("UPDATE mitte.bot_sitzung SET aktiv=false,status='beendet',naechste=NULL,sperre=NULL,gesperrt_bis=NULL WHERE id=$1 AND sperre=$2 AND aktiv RETURNING ausgeloest,ausloeser",[s.id,s.sperre])
      if (r.rowCount) await db.query('INSERT INTO mitte.bot_sitzung(id,bot,kreis,diskussion,ausgeloest,ausloeser) VALUES($1,$2,$3,$4,$5,$6)',
        [randomUUID(),s.bot,s.kreis,s.diskussion,r.rows[0].ausgeloest,r.rows[0].ausloeser])
    })
  }

  // After "stopp" or blocking the bot, Devin should not keep working unnoticed.
  async function halt(s,a) {
    let seconds=null
    if (s.devin_session_id && a?.isConfigured()) {
      try { await a.archive(s.devin_session_id) }
      catch (e) {
        if (!(e instanceof BotError)) throw e
        console.warn('Botdienst: Sitzung nicht angehalten.',e.message,e.status)
        if (e.kind===unreachable && s.versuche+1<maxAttempts) seconds=retryDelay(s.versuche+1,e.wait)
      }
    }
    await pool.query(`UPDATE mitte.bot_sitzung SET versuche=versuche+1,sperre=NULL,gesperrt_bis=NULL,
      naechste=now()+$3*interval '1 second' WHERE id=$1 AND sperre=$2`,[s.id,s.sperre,seconds])
  }

  async function handle(s) {
    const a=adapters.get(s.adapter)
    if (!s.aktiv) return halt(s,a)
    if (!a?.isConfigured()) return finish(s,s.devin_session_id?'accessMissing':'setup')
    const open=s.anstoss>s.bearbeitet
    try { await (open?transmit(s,a):lookUp(s,a)) }
    catch (e) {
      if (!(e instanceof BotError)) throw e
      console.warn('Botdienst:',e.message,e.status)
      if (e.kind===accessDenied) return finish(s,'access')
      if (e.kind===requestDenied) return open && s.devin_session_id?startOver(s):finish(s,'denied')
      const attempts=s.versuche+1
      if (attempts>=maxAttempts) return finish(s,'network')
      return record(s,{versuche: attempts},{seconds:retryDelay(attempts,e.wait)})
    }
  }

  let run,clock,pause=0
  async function round() {
    const list=await due()
    await Promise.all(list.map(s=>handle(s).catch(e=>console.error('Botdienst: Vorgang unterbrochen.',e.name,e.code??''))))
    return list.length
  }
  function check() {
    run??=round().catch(e=>{
      // The tables are missing before migration 014. That is not a fault of the service.
      pause=Date.now()+minute
      if (e.code!=='42P01') console.error('Botdienst: Datenbank nicht erreichbar.',e.code??e.name)
      return 0
    }).finally(()=>{run=null})
    return run
  }
  const trigger=()=>{ if (clock && Date.now()>=pause) void check() }
  return {check,trigger,
    isReady:name=>!!adapters.get(name)?.isConfigured(),
    // Receives the accounts of a private conversation in which a reply was just saved.
    onReply(listener) { replied=listener },
    start() { clock??=setInterval(trigger,tick).unref() },
    async stop() { clearInterval(clock); clock=null; await run }}
}
