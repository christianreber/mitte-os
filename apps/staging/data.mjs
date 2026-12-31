import { isDeepStrictEqual as equal } from 'node:util'
import { checkAccess } from './consent.mjs'
import { evaluate } from '../api/polls.mjs'
import { planDiscussion, planNotice } from './delivery-plan.mjs'
import { previousTimes, assignTime } from './time-labels.mjs'
import { purge } from './image-protection.mjs'
import { approve } from './virus-scan.mjs'
import { adjust, personalCommand, instantMail } from '../api/personal.mjs'
import messageRules from '../web/read-state.js'
import deletions from '../web/deleted.js'
import { randomUUID } from 'node:crypto'
import { missedCall } from '../api/messages.mjs'
import { profileMatches } from '../api/profile.mjs'
import { supplementContact } from '../api/contact.mjs'
import { formatMatches, mediaKind } from '../api/media.mjs'
import { notifications, subject } from '../api/notifications.mjs'
import { notBot, readBotSessions, triggerBots, triggerBotsInDiscussion } from './bots.mjs'
import { supplementKarma } from './karma.mjs'
import { areas, pkg, assertThat, validate } from './rules.mjs'

export async function transaction(pool,work) {
  const db=await pool.connect()
  try {
    await db.query('BEGIN')
    const result=await work(db)
    await db.query('COMMIT')
    return result
  } catch (error) {
    await db.query('ROLLBACK')
    throw error
  } finally { db.release() }
}

const visible='(empfang IS NULL OR autor=$1 OR empfang=$1 OR $1=ANY(weitere))'
// Both services share the database. The older version only accepts known fields
// in "inhalt". Posts can be added, but not reordered.
function split(e) {
  const {hilfe: help,vorstellung: introduction,umfrage: poll,anruf: call,antwortAuf: replyTo,bot,...content}=e
  const extra={}
  const votesAgainst={}
  if (e.beitraege) {
    if (e.bearbeitet) extra.startBearbeitet=true
    delete content.bearbeitet
    // Even an empty list would be an unknown field for the older version.
    if (e.ablehnung?.length) votesAgainst[0]=e.ablehnung
    delete content.ablehnung
  }
  if (help) extra.hilfe=help
  if (introduction) extra.vorstellung=true
  if (call) extra.anruf=call
  if (bot) extra.bot=bot
  const field=e.beitraege?'beitraege':'kommentare'
  if (e[field]?.some(k=>k.bearbeitet || k.antwortAuf || k.ablehnung || k.umfrage || k.geloescht)) {
    content[field]=e[field].map(({bearbeitet: edited,antwortAuf: replyTo,ablehnung: rejection,umfrage: poll,geloescht: deleted,...k},i)=>{
      if (edited) (extra.bearbeitet??=[]).push(i)
      if (replyTo) (extra.antworten??=[]).push([i,replyTo])
      if (rejection?.length) votesAgainst[i+1]=rejection
      return k
    })
  }
  return {inhalt: content,zusatz:Object.keys(extra).length?extra:null,
    gegenstimmen:Object.keys(votesAgainst).length?votesAgainst:null}
}

function supplement(content,extra,votesAgainst,deleted) {
  if (votesAgainst) for (const [nr,names] of Object.entries(votesAgainst)) {
    const post=nr==='0'?content:content.beitraege[Number(nr)-1]
    post.ablehnung=names
  }
  const posts=content.beitraege??content.kommentare
  if (extra?.hilfe) content.hilfe=extra.hilfe
  if (extra?.vorstellung) content.vorstellung=true
  if (extra?.anruf) content.anruf=extra.anruf
  if (extra?.bot) content.bot=extra.bot
  if (extra?.startBearbeitet) content.bearbeitet=true
  for (const i of extra?.bearbeitet??[]) posts[i].bearbeitet=true
  for (const [i,number] of extra?.antworten??[]) content.beitraege[i].antwortAuf=number
  // Whatever the previous version later changes on a deleted comment also stays hidden.
  for (const nr of deleted??[]) posts[nr-1]=deletions.leeren(posts[nr-1])
  return content
}

// The interface still receives names. Never replace free text, titles, or
// URLs.
export function resolveNames(e,references,names) {
  if (!references) return e
  const name=n=>Object.hasOwn(references,n)?names.get(references[n])??n:n
  for (const field of ['person','erstelltVon','von','an','mitglieder','gelesen','zustimmung','ablehnung']) {
    if (Array.isArray(e[field])) e[field]=e[field].map(name)
    else if (typeof e[field]==='string') e[field]=name(e[field])
  }
  if (e.hilfe) e.hilfe.kontakt=name(e.hilfe.kontakt)
  for (const field of ['beitraege','kommentare','fassungen','verlauf']) {
    for (const b of e[field]||[]) resolveNames(b,references,names)
  }
  return e
}

const withMessages=profile=>!profile.freigabe || profile.rechte.includes('mitte.nachrichten')

async function readData(db,profile,selection) {
  const {rows:people}=await db.query(`SELECT k.id AS konto,k.name,k.ort,k.verwaltung,k.beitragskonto,to_jsonb(k)->>'bot' AS bot,
    CASE WHEN k.aktiv THEN 'aktiv' END AS status,
    p.inhalt->>'foto' AS foto,p.inhalt->>'beitrag' AS beitrag,NULLIF(p.inhalt->'kontakt','{}') AS kontakt FROM mitte.konto k
    LEFT JOIN mitte.eintrag p ON k.aktiv AND p.bereich='profil' AND p.autor=k.id
    WHERE k.uid IS NOT NULL ORDER BY k.id`)
  // Former members may also have written posts. Their names only resolve
  // existing references. The member list contains only active accounts.
  const names=new Map(people.map(k=>[k.konto,k.name]))
  const accounts=people.filter(k=>k.status==='aktiv')
  assertThat(accounts.some(k=>k.konto===profile.id),401)
  for (const account of accounts) for (const field of ['kontakt','bot']) if (!account[field]) delete account[field]
  await supplementKarma(db,accounts)
  const data={fassung:1,konten: accounts}
  const revisions={}
  const ownProjects=[]
  for (const area of areas) data[area]=[]
  const {rows}=await db.query(`SELECT bereich,inhalt,zusatz,gegenstimmen,fassung,autor=$1 AS eigen,to_jsonb(e)->'bezuege' AS bezuege,
    to_jsonb(e)#>'{umfrage,vorgabe}' AS vorgabe,to_jsonb(e)#>'{umfrage,antworten}' AS antworten,
    to_jsonb(e)->'geloescht' AS geloescht,to_jsonb(e)->>'antwort_auf' AS antwort
    FROM mitte.eintrag e WHERE bereich<>'profil'
    AND ($2 OR bereich<>'nachrichten') AND ${visible}
    AND ($3::text[] IS NULL OR bereich=ANY($3)) AND ($4::uuid IS NULL OR id=$4)
    ORDER BY erstellt`,[profile.id,withMessages(profile),selection?.bereiche,selection?.id])
  for (const {bereich: area,inhalt: content,zusatz: extra,gegenstimmen: votesAgainst,fassung: revision,eigen: own,bezuege: references,vorgabe: preset,antworten: replies,geloescht: deleted,antwort: replyTo} of rows) {
    if (replyTo) content.antwortAuf=replyTo
    if (preset) content.umfrage=preset
    for (const [nr,u] of Object.entries(replies??{})) (content.beitraege??content.kommentare)[nr-1].umfrage=u
    if (area==='projekte' && own) ownProjects.push(content.id)
    data[area].push(resolveNames(supplement(content,extra,votesAgainst,deleted),references,names))
    revisions[area+'/'+content.id]=revision
  }
  data.aufgaben.reverse()
  data.projekte.reverse()
  return {daten: data,fassungen: revisions,eigeneProjekte: ownProjects,botnamen:people.filter(k=>k.bot).map(k=>k.name)}
}

// No full workspace for a hidden desktop window.
async function readInbox(db,profile,version) {
  const {rows:people}=await db.query(`SELECT id,name,aktiv FROM mitte.konto
    WHERE uid IS NOT NULL ORDER BY id`)
  const accounts=people.filter(k=>k.aktiv)
  const account=accounts.find(k=>k.id===profile.id)
  assertThat(account,401)
  const {rows:[{persoenlich: personal}]}=await db.query('SELECT persoenlich FROM mitte.konto WHERE id=$1',[profile.id])
  const {rows}=await db.query(`SELECT inhalt->>'id' AS id, inhalt->>'von' AS von,
    inhalt->'an' AS an, inhalt->'gelesen' AS gelesen,zusatz->>'bot' AS bot,to_jsonb(e)->'bezuege' AS bezuege FROM mitte.eintrag e
    WHERE bereich='nachrichten' AND $2 AND ${visible} ORDER BY erstellt`,[profile.id,withMessages(profile)])
  const names=new Map(people.map(k=>[k.id,k.name]))
  for (const m of rows) resolveNames(m,m.bezuege,names)
  const {rows:notices}=await db.query(`SELECT id,art,ziel FROM mitte.hinweis WHERE konto=$1
    AND art NOT IN ('direkt','tagesrueckblick','wochenrueckblick') ORDER BY id DESC LIMIT 100`,[profile.id])
  return messageRules.posteingang({...account,persoenlich:personal||{}},rows,accounts.map(k=>k.name),version,notices)
}

export async function load(pool,profile,since,delivery,onlyMail=false,live=false,selection) {
  // The session check already reads the version number along the
  // way.
  if (since!==null && String(profile.version)===since) return null
  return transaction(pool,async db=>{
    await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY')
    const {version}=(await db.query('SELECT version FROM mitte.stand')).rows[0]
    if (String(version)===since) return null
    if (onlyMail) return readInbox(db,profile,version)
    const {daten: data,fassungen: revisions,eigeneProjekte: ownProjects,botnamen: botNames}=await readData(db,profile,selection)
    // Direct messages appear in the last five notifications in the account.
    // They do not push any entry out of the inbox on the home page.
    const {rows}=await db.query(`
      (SELECT id,art,ziel,zeit FROM mitte.hinweis WHERE konto=$1
        AND art NOT IN ('direkt','tagesrueckblick','wochenrueckblick') ORDER BY id DESC LIMIT 100)
      UNION ALL
      (SELECT id,art,ziel,zeit FROM mitte.hinweis WHERE konto=$1 AND $2 AND art='direkt' ORDER BY id DESC LIMIT 5)
      ORDER BY id DESC`,[profile.id,withMessages(profile)])
    const notices=rows.map(({id,art: kind,ziel: target,zeit: time})=>({id,art: kind,ziel: target,zeit:time.getTime(),betreff:subject[kind]}))
    const {id,name,mail,verwaltung: administration}=profile
    const {rows:[account]}=await db.query(`SELECT mailvorschau,persoenlich,to_regclass('mitte.meldung') AS bereit,
      to_regclass('mitte.reaktion') IS NOT NULL AS chat FROM mitte.konto WHERE id=$1`,[id])
    const guard={}
    // Posts of a blocked bot also remain recognizable as such.
    if (botNames.length) guard.botnamen=botNames
    // Links to Devin stay in the interface. AI apps receive no additional rights for them.
    if (!profile.freigabe) guard.botsitzungen=await readBotSessions(db,id)
    if (account.bereit && !profile.freigabe) {
      // No report texts or other people's private targets in the
      // workspace.
      const {rows:cases}=await db.query(`SELECT m.bereich,m.eintrag,m.nr,m.verdeckt,m.gemeldet,m.von=$1 AS eigen,
          CASE WHEN $2 AND m.von IS DISTINCT FROM $1 AND m.autor IS DISTINCT FROM $1 THEN m.id END AS fall
        FROM mitte.meldung m JOIN mitte.eintrag e ON e.id=m.eintrag AND e.bereich=m.bereich
        WHERE m.stand='offen' AND (m.verdeckt OR $2) AND (e.empfang IS NULL OR e.autor=$1 OR e.empfang=$1 OR $1=ANY(e.weitere))`,[id,administration])
      const {rows:profiles}=await db.query(`SELECT p.autor,p.id,p.fassung FROM mitte.eintrag p
        JOIN mitte.konto k ON k.id=p.autor AND k.aktiv AND k.uid IS NOT NULL
        WHERE p.bereich='profil' AND p.autor<>$1`,[id])
      guard.meldeprofile=Object.fromEntries(profiles.map(p=>[p.autor,[p.id,p.fassung]]))
      const place=m=>m.bereich+'/'+m.eintrag+'/'+m.nr
      guard.meldeinfos=Object.fromEntries(cases.filter(m=>m.verdeckt).map(m=>[place(m),{zeit:m.gemeldet,eigen:m.eigen}]))
      guard.sperren=Object.keys(guard.meldeinfos)
      if (administration) {
        // No name or original in the normal data sync. Private conversations have no jump target.
        guard.pruefstellen=cases.filter(m=>m.fall && (['fragen','aufgaben','feedback'].includes(m.bereich) && m.nr>=0 ||
          m.bereich==='dokumente')).map(({fall: testCase,bereich: area,eintrag: entry,nr})=>({id:testCase,bereich: area,eintrag: entry,nr}))
        guard.offeneMeldungen=(await db.query(`SELECT count(*)::int AS zahl FROM mitte.meldung m
          WHERE stand='offen' AND (m.bereich NOT IN ('termine','aufnahmen') OR EXISTS (
            SELECT 1 FROM mitte.termin t WHERE coalesce((t.inhalt->>'live')::boolean,false)=$1 AND
              (t.id=m.eintrag OR EXISTS (SELECT 1 FROM mitte.aufnahme a WHERE a.termin=t.id AND a.id=m.eintrag))))`,[live])).rows[0].zahl
        guard.widerrufe=(await db.query(`SELECT id,name,teilnahme->>'offen' AS zeit FROM mitte.konto
          WHERE teilnahme ? 'offen' ORDER BY id`)).rows
      }
    }
    return {daten: data,fassungen: revisions,version,profil:{id,name,mail,verwaltung: administration,...guard,eigeneProjekte: ownProjects,staging:true,...account.chat && !profile.freigabe && {chat:true},persoenlich:account.persoenlich||{},mailvorschau:account.mailvorschau!==false,produktiverVersand:delivery.productive?.()||false,versand:delivery.erlaubt(mail),hinweise: notices}}
  })
}

// Remember only version numbers, never messages or profiles. The database determines
// the current visibility and order on every sync. After a restart or eviction from
// memory, the browser automatically receives the full state.
export function createSync() {
  const index=new Map()
  let count=0
  return (state,since)=>{
    const accessKey=version=>state.profil.id+'/'+version
    const base=index.get(accessKey(since))
    if (base) {
      state.basis=Number(since)
      for (const area of areas) {
        state.daten[area]=state.daten[area].map(e=>{
          const key=area+'/'+e.id
          return base[key]===state.fassungen[key]?e.id:e
        })
      }
    }
    const key=accessKey(state.version)
    if (index.has(key)) return
    index.set(key,state.fassungen)
    count+=Object.keys(state.fassungen).length
    while (index.size>128 || count>50000) {
      const [old,values]=index.entries().next().value
      count-=Object.keys(values).length
      index.delete(old)
    }
  }
}

async function checkImage(image,changes) {
  const {format,id,inhalt: content}=image
  const buffer=Buffer.from(content,'base64')
  assertThat(buffer.length<=10*1024*1024,413)
  const kind=mediaKind(format)
  assertThat(await formatMatches(format,buffer))
  const match=changes.filter(a=>JSON.stringify(a.wert).includes(kind+':'+id))
  assertThat(match.length===1)
  return {id,format,puffer:kind==='bild'?await purge(buffer,format):buffer,pfad:randomUUID(),bereich:match[0].bereich,eintrag:match[0].wert.id}
}

export async function readImage(pool,profile,id,storage,isPrivate=true) {
  // After a comment is deleted, its attachment is only reachable if a visible entry uses it.
  const {rows}=await pool.query(`SELECT b.format,b.pfad FROM mitte.bild b JOIN mitte.eintrag e
    ON e.bereich=b.bereich AND e.id=b.eintrag WHERE ${visible} AND b.id=$2 AND ($3 OR e.bereich<>'nachrichten')
      AND NOT EXISTS (SELECT 1 FROM mitte.meldung m WHERE m.bereich=b.bereich AND m.eintrag=b.eintrag
        AND b.id=ANY(m.anhaenge) AND (m.stand='entfernt' OR (m.stand='offen' AND m.verdeckt)))
      AND CASE WHEN e.bereich='profil' OR position(b.id in e.inhalt::text)>0 THEN true ELSE EXISTS (
        SELECT 1 FROM mitte.eintrag q WHERE position(b.id in q.inhalt::text)>0 AND ($3 OR q.bereich<>'nachrichten')
          AND (q.empfang IS NULL OR q.autor=$1 OR q.empfang=$1 OR $1=ANY(q.weitere))) END
      AND (e.bereich<>'profil' OR (b.id=e.inhalt->>'foto' AND
        EXISTS (SELECT 1 FROM mitte.konto k WHERE k.id=e.autor AND k.aktiv)))`,[profile.id,id,isPrivate])
  assertThat(rows.length,404)
  return {format:rows[0].format,inhalt:await storage.lesen(rows[0].pfad)}
}

async function register(db,profile,change,now,state,reply) {
  const {bereich: area,wert: value,fassung: revision}=change
  const key=area+'/'+value.id
  assertThat(!Object.hasOwn(reply.fassungen,key))
  assertThat(revision===(state[key]??0),409)
  const list=now[area]
  const i=list.findIndex(e=>e.id===value.id)
  const old=list[i]
  previousTimes(value,old)
  const e=validate(area,value,old,now,profile)
  if (area==='nachrichten' && !old) {
    const isBot=name=>now.konten.some(k=>k.bot && k.name===name)
    // Bots accept no direct messages. A connected AI app must not commission a bot,
    // not even with the right to write.
    assertThat(!isBot(e.an) && !(profile.freigabe && [].concat(e.an).some(isBot)),403)
  }
  if (old) {
    // Even an old window or an AI app must not overwrite a running check.
    const {rows}=await db.query("SELECT nr FROM mitte.meldung WHERE bereich=$1 AND eintrag=$2 AND stand='offen' AND verdeckt",[area,e.id])
    for (const {nr} of rows) {
      if (nr>0) assertThat(equal((old.beitraege??old.kommentare)[nr-1],(e.beitraege??e.kommentare)[nr-1]),409)
      if (nr<0 && area==='projekte') assertThat(equal(old.releases[-nr-1],e.releases?.[-nr-1]),409)
      if (nr===0) for (const field of ['titel','inhalt','ziel','name','grund','umfrage','hilfe']) assertThat(equal(old[field],e[field]),409)
    }
  }
  if (area==='fragen' && old && (old.titel!==e.titel || old.grund!==e.grund)) {
    // On a name change, only the original account remains authorized. Both services share the database. The question
    // of a ballot also stays unchanged in older interfaces.
    const author=await db.query(`SELECT 1 FROM mitte.eintrag e WHERE bereich='fragen' AND id=$1
      AND autor=$2 AND to_jsonb(e)->>'umfrage' IS NULL`,[e.id,profile.id])
    assertThat(author.rowCount===1,403)
  }
  const times=assignTime(e,old)
  if (times.length) (reply.zeiten??={})[key]=times
  if (area==='aufgaben' && !old) {
    e.nummer=(await db.query("SELECT nextval('mitte.aufgabennummer')::integer AS nr")).rows[0].nr
    reply.nummern[e.id]=e.nummer
  }
  if (area==='fragen' && e.verlauf.length>(old?.verlauf.length||0)) {
    await db.query('INSERT INTO mitte.protokoll(konto,aktion,ziel) VALUES($1,$2,$3)',
      [profile.id,e.verlauf.at(-1).ergebnis?'Entscheidung':'Fragenstatus',e.id])
  }
  const {inhalt: content,zusatz: extra,gegenstimmen: votesAgainst}=split(e)
  if (old) {
    list[i]=e
    // Only the status change counts for the recap. For old tasks, an unknown time
    // stays empty even if someone comments later.
    const completion=area==='aufgaben' && e.fertig!==old.fertig?e.fertig:null
    await db.query(`UPDATE mitte.eintrag SET inhalt=$3,zusatz=$5,gegenstimmen=$6,fassung=fassung+1,
      erledigt_am=CASE $4::boolean WHEN true THEN now() WHEN false THEN NULL ELSE erledigt_am END
      WHERE bereich=$1 AND id=$2`,[area,e.id,content,completion,extra,votesAgainst])
  } else {
    list.push(e)
    const addresses=area==='nachrichten'?[].concat(e.an).map(n=>now.konten.find(k=>k.name===n).konto):[]
    const [to,...further]=addresses
    const r=await db.query(`INSERT INTO mitte.eintrag(bereich,id,autor,empfang,inhalt,fassung,erledigt_am,weitere,zusatz)
      VALUES ($1,$2,$3,$4,$5,1,CASE WHEN $6 THEN now() END,$7,$8) ON CONFLICT DO NOTHING`,
      [area,e.id,profile.id,to,content,area==='aufgaben' && e.fertig,further.length?further:null,extra])
    assertThat(r.rowCount,409)
    // A separate column, so an older version does not remove the reference when it marks the message as read.
    if (area==='nachrichten' && e.antwortAuf) {
      await db.query("UPDATE mitte.eintrag SET antwort_auf=$2 WHERE bereich='nachrichten' AND id=$1",[e.id,e.antwortAuf])
    }
  }
  // Only add new defaults. Concurrent votes stay in their own fields.
  const fresh={}
  if (e.umfrage && !old?.umfrage) fresh.vorgabe=e.umfrage
  const field=area==='fragen'?'beitraege':'kommentare'
  const attachments=e[field]??[]
  if (attachments.slice(old?.[field]?.length??0).some(k=>k.umfrage)) {
    fresh.antworten={}
    attachments.forEach((k,i)=>{ if (k.umfrage) fresh.antworten[i+1]=k.umfrage })
  }
  if (Object.keys(fresh).length) await db.query(`UPDATE mitte.eintrag SET umfrage=coalesce(umfrage,'{}'::jsonb) || $3::jsonb
    WHERE bereich=$1 AND id=$2`,[area,e.id,fresh])
  for (const [i,k] of attachments.entries()) {
    const before=old?.[field]?.[i]
    if (!k.geloescht || !before || before.geloescht) continue
    const nr=String(i+1)
    await db.query('UPDATE mitte.eintrag SET geloescht=array_append(geloescht,$3::int) WHERE bereich=$1 AND id=$2',[area,e.id,nr])
    if (before.umfrage) await db.query(`UPDATE mitte.eintrag SET umfrage=CASE
      WHEN umfrage ? 'vorgabe' OR (umfrage->'antworten')-$3<>'{}'::jsonb
        THEN umfrage #- ARRAY['antworten',$3] #- ARRAY['antwortstimmen',$3] END
      WHERE bereich=$1 AND id=$2`,[area,e.id,nr])
    // Only the fact that the admins intervened remains traceable, not the content.
    if (before.person!==profile.name) await db.query('INSERT INTO mitte.protokoll(konto,aktion,ziel) VALUES($1,$2,$3)',
      [profile.id,'Kommentar gelöscht',area+'/'+e.id+'?kommentar='+nr])
  }
  if (area==='nachrichten' && !old && !profile.freigabe) await triggerBots(db,profile,e,now.konten)
  // An AI app starts no request. If it closes a discussion, reading along ends anyway.
  if (area==='fragen' && (!profile.freigabe || e.verlauf.length>(old?.verlauf.length??0))) await triggerBotsInDiscussion(db,profile,e,old,now.konten)
  reply.fassungen[key]=revision+1
}

async function writeAccess(db,profile) {
  // Read only after previous writes have completed.
  await db.query('SELECT version FROM mitte.stand FOR UPDATE')
  await checkSession(db,profile,true)
}

// Between receiving a request and writing, there can be a sign-out, a block,
// a revocation, or a change of admin rights. Device and connection management
// needs no approval for the workspace.
export async function checkSession(db,profile,workspace=profile.eingewilligt) {
  if (profile.mobil) {
    const {zugriff: access,ursprung: origin,testbetrieb: testMode}=profile.mobil
    const valid=await db.query(`SELECT 1 FROM mitte.mobil_geraet g
      JOIN mitte.sitzung s ON s.kennung=g.sitzung JOIN mitte.konto k ON k.id=s.konto
      WHERE k.id=$1 AND k.aktiv AND k.generation=$2 AND k.verwaltung=$3
        AND g.generation=k.generation AND g.ursprung=$4 AND g.zugriff=$5 AND s.testbetrieb=$6
        AND g.gueltig>clock_timestamp() AND s.bis>clock_timestamp() FOR SHARE OF s,g`,
      [profile.id,profile.generation,profile.verwaltung,origin,access,testMode])
    assertThat(valid.rowCount,401)
    return checkAccess(db,profile)
  }
  // Older app approvals additionally require a valid browser session.
  if (profile.freigabe) {
    const account=await db.query('SELECT 1 FROM mitte.konto WHERE id=$1 AND aktiv AND generation=$2 AND verwaltung=$3',
      [profile.id,profile.generation,profile.verwaltung])
    assertThat(account.rowCount,401)
    const r=await db.query(`SELECT 1 FROM mitte.mcp_verbindung v WHERE id=$1 AND konto=$2 AND generation=$3
      AND (v.sitzung IS NULL OR EXISTS (SELECT 1 FROM mitte.sitzung s
        WHERE s.kennung=v.sitzung AND s.konto=v.konto AND s.bis>clock_timestamp()))
      AND gueltig>clock_timestamp() AND bis>clock_timestamp() AND rechte @> $4::text[] FOR SHARE`,
      [profile.freigabe,profile.id,profile.generation,profile.rechte])
    assertThat(r.rowCount,403)
    return checkAccess(db,profile)
  }
  const valid=await db.query(`SELECT 1 FROM mitte.konto k JOIN mitte.sitzung s ON k.id=s.konto
    WHERE k.id=$1 AND k.aktiv AND k.generation=$2 AND s.kennung=$3 AND s.bis>clock_timestamp()
      AND k.verwaltung=$4 FOR SHARE OF s`,[profile.id,profile.generation,profile.kennung,profile.verwaltung])
  assertThat(valid.rowCount,401)
  // Even for long requests, the state immediately before writing counts.
  if (workspace) await checkAccess(db,profile)
}

// Ballots lock only the affected discussion and change neither the read state nor the post revision.
export function pollResult(pool,profile,id,command,area='fragen',nr=0) {
  if (profile.freigabe) {
    assertThat(command===undefined && profile.rechte?.includes('mitte.umfragen'),403)
    if (area==='nachrichten') assertThat(withMessages(profile),403)
  }
  assertThat(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id))
  return transaction(pool,async db=>{
    const write=command!==undefined
    const {rows:[entry]}=await db.query(`SELECT umfrage,inhalt->'verlauf' AS verlauf FROM mitte.eintrag
      WHERE bereich=$3 AND id=$2 AND ${visible} ${write?'FOR UPDATE':''}`,[profile.id,id,area])
    await checkSession(db,profile,true)
    const data=entry?.umfrage
    const preset=nr?data?.antworten?.[nr]:data?.vorgabe
    assertThat(preset,404)
    const votes=nr?((data.antwortstimmen??={})[nr]??={}):(data.stimmen??={})
    const names=new Map()
    if (!preset.ohneNamen) {
      const accounts=await db.query('SELECT id,name FROM mitte.konto WHERE aktiv AND id=ANY($1::int[])',
        [[...Object.keys(votes).map(Number),profile.id]])
      for (const k of accounts.rows) names.set(k.id,k.name)
    }
    const result=evaluate(preset,entry.verlauf??[],votes,profile.id,command,names)
    if (write) await db.query('UPDATE mitte.eintrag SET umfrage=$2 WHERE bereich=$3 AND id=$1',[id,data,area])
    return result
  })
}

export function savePersonal(pool,profile,value,beforeChange) {
  const command=personalCommand.parse(value)
  return transaction(pool,async db=>{
    const {rows:[account]}=await db.query('SELECT persoenlich FROM mitte.konto WHERE id=$1 FOR UPDATE',[profile.id])
    await checkSession(db,profile,true)
    await beforeChange?.(db)
    let question
    if (command.id) {
      assertThat(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(command.id))
      const {rows:[f]}=await db.query("SELECT inhalt FROM mitte.eintrag WHERE bereich='fragen' AND id=$1",[command.id])
      question=f?.inhalt
    }
    if (command.art==='gruppe') {
      const group=await db.query(`SELECT 1 FROM mitte.eintrag WHERE bereich='nachrichten'
        AND id=$2 AND weitere IS NOT NULL AND ${visible}`,[profile.id,command.start])
      assertThat(group.rowCount,404)
    }
    const p=adjust(account.persoenlich,command,question)
    if (p!==account.persoenlich) await db.query('UPDATE mitte.konto SET persoenlich=$2 WHERE id=$1',[profile.id,p])
    // Thanks to FOR UPDATE, only the first tab receives the
    // notice.
    if (command.art==='apphinweis') return {anzeigen:p!==account.persoenlich,stand:p.stand}
    return p||{}
  })
}

export function savePreview(pool,profile,active) {
  assertThat(typeof active==='boolean')
  return transaction(pool,async db=>{
    await writeAccess(db,profile)
    await db.query('UPDATE mitte.konto SET mailvorschau=$2 WHERE id=$1',[profile.id,active])
    await db.query('UPDATE mitte.stand SET version=version+1')
    return {aktiv: active}
  })
}

export async function saveProfile(pool,profile,change,storage) {
  const {ort: place,foto: photo,beitrag: post}=change
  if (photo) {
    photo.pfad=randomUUID()
    await storage.schreiben(photo)
  }
  let result
  try {
    result=await transaction(pool,async db=>{
      await writeAccess(db,profile)
      const {rows:[old]}=await db.query(`SELECT k.ort,p.inhalt->>'beitrag' AS beitrag,p.inhalt->>'foto' AS foto,
        p.inhalt->'kontakt' AS kontakt,b.pfad FROM mitte.konto k
        LEFT JOIN mitte.eintrag p ON p.bereich='profil' AND p.autor=k.id
        LEFT JOIN mitte.bild b ON b.bereich='profil' AND b.eintrag=p.id AND b.id=p.inhalt->>'foto'
        WHERE k.id=$1`,[profile.id])
      assertThat(profileMatches(old,change),409)
      assertThat(!(await db.query("SELECT 1 FROM mitte.meldung WHERE bereich='profil' AND autor=$1 AND stand='offen' AND verdeckt",[profile.id])).rowCount,409)
      if (place!==undefined) await db.query('UPDATE mitte.konto SET ort=$1 WHERE id=$2',[place,profile.id])
      const contact=supplementContact(old.kontakt,change.kontakt?.neu)
      if (photo || post!==undefined || change.kontakt) {
        // Older accounts may not have a profile entry yet.
        const {rows:[entry]}=await db.query(`INSERT INTO mitte.eintrag AS p(bereich,id,autor,inhalt,fassung)
          VALUES('profil',$1,$2,$3,1) ON CONFLICT (autor) WHERE bereich='profil'
          DO UPDATE SET inhalt=p.inhalt || EXCLUDED.inhalt,fassung=p.fassung+1 RETURNING id`,
          [randomUUID(),profile.id,{foto:photo?.id,beitrag: post,kontakt:change.kontakt && contact}])
        if (photo) await db.query(`INSERT INTO mitte.bild(id,bereich,eintrag,format,pfad)
          VALUES($1,'profil',$2,$3,$4)`,[photo.id,entry.id,photo.format,photo.pfad])
      }
      await db.query('UPDATE mitte.stand SET version=version+1')
      return {ort:place??old.ort,beitrag:post??old.beitrag??'',foto:photo?.id??old.foto,kontakt: contact,alterPfad:old.pfad}
    })
  } catch (error) {
    if (photo) await storage.entfernen(photo.pfad).catch(()=>console.warn('Neues Profilbild konnte nicht entfernt werden.'))
    throw error
  }
  // Clean up only after saving. Only the current photo is reachable through the image address.
  if (photo && result.alterPfad) await storage.entfernen(result.alterPfad).catch(()=>console.warn('Altes Profilbild konnte nicht entfernt werden.'))
  return {ort:result.ort,beitrag:result.beitrag,foto:result.foto,kontakt:result.kontakt}
}

// Appears in the chat like a message from the caller. Without an entry in
// mitte.hinweis, deliberately no email is ever sent for it, no matter what is
// configured.
export function noteDownCall(pool,from,to,time) {
  return transaction(pool,async db=>{
    await db.query('SELECT version FROM mitte.stand FOR UPDATE')
    const {rows}=await db.query('SELECT id,name FROM mitte.konto WHERE aktiv AND uid IS NOT NULL AND id=ANY($1::int[])',[[from,to]])
    const name=nr=>rows.find(k=>k.id===nr)?.name
    // One of the accounts may have been blocked while it was ringing.
    if (rows.length!==2) return
    const m=missedCall(randomUUID(),name(from),name(to),time)
    const {inhalt: content,zusatz: extra}=split(m)
    await db.query(`INSERT INTO mitte.eintrag(bereich,id,autor,empfang,inhalt,fassung,zusatz)
      VALUES('nachrichten',$1,$2,$3,$4,1,$5)`,[m.id,from,to,content,extra])
    await db.query('UPDATE mitte.stand SET version=version+1')
  })
}

export async function save(pool,profile,request,storage,delivery,beforeChange) {
  const {aenderungen: changes,ort: place,bilder: images}=pkg.parse(request)
  const uploaded=[]
  const inbox=images.reduce((sum,b)=>sum+Buffer.byteLength(b.inhalt,'base64'),0)
  assertThat(inbox<=25*1024*1024,413)
  const prepared=[]
  let size=0
  for (const image of images) {
    const b=await checkImage(image,changes)
    size+=b.puffer.length
    assertThat(size<=25*1024*1024,413)
    prepared.push(b)
  }
  if (images.length) await checkAccess(pool,profile)
  await approve(prepared,storage?.pruefen)
  try {
    // The database stays free for other members during an upload.
    for (const b of prepared) {
      await storage.schreiben(b)
      uploaded.push(b)
    }
    return await transaction(pool,async db=>{
      await writeAccess(db,profile)
      await beforeChange?.(db)
      const {daten: data,fassungen: revisions,eigeneProjekte: ownProjects}=await readData(db,profile)
      const now=structuredClone(data)
      const reply={fassungen:{},nummern:{}}
      const editor={...profile,eigeneProjekte: ownProjects}
      // Only within this transaction do the complete entries come from the
      // current mapping. Older services share the same database.
      if (changes.some(a=>a.fassung)) await db.query("SET LOCAL mitte.aktuelle_namen='ja'")
      for (const a of changes) await register(db,editor,a,now,revisions,reply)
      if (place!==undefined) await db.query('UPDATE mitte.konto SET ort=$1 WHERE id=$2',[place,profile.id])
      for (const b of uploaded) {
        await db.query('INSERT INTO mitte.bild(id,bereich,eintrag,format,pfad) VALUES($1,$2,$3,$4,$5)',
          [b.id,b.bereich,b.eintrag,b.format,b.pfad])
      }
      const {rows:receiver}=await db.query(`SELECT id,mail,persoenlich->'abos' AS abos,persoenlich->'stumm' AS stumm,COALESCE(persoenlich->'mail','{}'::jsonb) AS einstellungen
        FROM mitte.konto WHERE aktiv AND uid IS NOT NULL AND ${notBot()}`)
      const byId=new Map(receiver.map(k=>[k.id,k]))
      const members=data.konten.filter(k=>!k.bot).map(k=>({...k,abos:byId.get(k.konto)?.abos,stumm:byId.get(k.konto)?.stumm}))
      const notices=notifications(data,now,profile,members)
      if (notices.length) {
        const {rows:[{mitplan: withPlan}]}=await db.query("SELECT to_regclass('mitte.versand_pro_stunde') IS NOT NULL AS mitplan")
        const discussions=new Map()
        for (const notice of notices) {
          const {konto: account,art: kind,ziel: target,kontext: context}=notice
          const k=byId.get(account)
          const send=k && delivery.erlaubt(k.mail) && instantMail(kind,{mail:k.einstellungen})
          if (kind!=='diskussion') {
            await planNotice(db,notice,send,withPlan)
            continue
          }
          // All general notices about a question have the same excerpt. Personal
          // mentions are already covered as a separate event.
          if (!discussions.has(target)) discussions.set(target,{ziel: target,kontext: context,konten:[],versand:[]})
          const group=discussions.get(target)
          group.konten.push(account)
          group.versand.push(!!send && !context.vorstellung)
        }
        for (const group of discussions.values()) await planDiscussion(db,group,withPlan)
      }
      if (changes.length || place!==undefined) await db.query('UPDATE mitte.stand SET version=version+1')
      return reply
    })
  } catch (error) {
    await Promise.allSettled(uploaded.map(b=>storage.entfernen(b.pfad)))
    throw error
  }
}
