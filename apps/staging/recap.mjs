import { publicUpdates, versionPosts } from '../web/release-notes.js'
import { recapMail } from '../api/recap-mail.mjs'
import { notBot } from './bots.mjs'
import { transaction } from './data.mjs'

// Both recaps are enabled by default. Only missing fields inherit the default. JSON
// null, strings, and malformed settings objects do not permit sending. $1 names the
// same selection for planning and delivery (tag or woche).
const recipient=`SELECT k.id,k.name,k.mail,k.verwaltung,
    COALESCE(k.persoenlich#>'{mail,morgen}'='true'::jsonb,false) AS erweitert
  FROM mitte.konto k WHERE k.aktiv AND k.uid IS NOT NULL AND ${notBot('k.')}
    AND jsonb_typeof(COALESCE(k.persoenlich,'{}'::jsonb))='object'
    AND jsonb_typeof(COALESCE(k.persoenlich->'mail','{}'::jsonb))='object'
    AND COALESCE(k.persoenlich->'mail'->$1::text,'true'::jsonb)='true'::jsonb`

// The boundaries are each midnight in Berlin, also on days with 23 or 25 hours.
async function period(pool,now) {
  const {rows:[times]}=await pool.query(`
    WITH ort AS (SELECT $1::timestamptz AT TIME ZONE 'Europe/Berlin' AS zeit)
    SELECT zeit::date::timestamp AT TIME ZONE 'Europe/Berlin' AS bis,zeit::time>=time '08:00' AS faellig,
      (zeit::date-1)::timestamp AT TIME ZONE 'Europe/Berlin' AS tag,
      CASE WHEN extract(isodow FROM zeit)=1 THEN (zeit::date-7)::timestamp AT TIME ZONE 'Europe/Berlin' END AS woche
    FROM ort`,[now])
  return times
}

// Use only headings of shared entries and display names. A conversation
// appears at most once. Corrections and likes do not count.
async function sections(pool,from,until,weeklyLetter,tomorrow=false) {
  const {rows}=await pool.query(`
    SELECT id,autor,bereich,angelegt,COALESCE(zusatz,inhalt)->'vorstellung' AS vorstellung,inhalt->>'titel' AS titel,COALESCE(zusatz,inhalt)#>>'{hilfe,zeit}' AS hilfe,
      CASE WHEN inhalt->>'status'='fertig' THEN erledigt_am END AS erledigt_am,
      inhalt#>>'{verlauf,-1,ergebnis}' AS ergebnis,inhalt#>>'{verlauf,-1,zeit}' AS entscheidung,
      inhalt#>'{verlauf,-1,abgeschlossen}' AS abgeschlossen,
      reaktion.antwort,reaktion.anzahl,coalesce(jsonb_array_length(inhalt->'beitraege'),0)=coalesce(jsonb_array_length(geloescht.nummern),0) AS unbeantwortet
    FROM mitte.eintrag e CROSS JOIN LATERAL (SELECT nullif(to_jsonb(e)->'geloescht','null') AS nummern) geloescht CROSS JOIN LATERAL (
      SELECT max((b->>'zeit')::bigint) AS antwort,count(*)::int AS anzahl
      FROM jsonb_array_elements(inhalt->'beitraege') WITH ORDINALITY AS a(b,nr)
      WHERE (b->>'zeit')::bigint >= $1 AND (b->>'zeit')::bigint < $2 AND (geloescht.nummern @> to_jsonb(nr)) IS NOT TRUE
    ) reaktion WHERE bereich='fragen'
      OR (bereich='projekte' AND angelegt >= $3 AND angelegt < $4)
      OR (bereich='aufgaben' AND inhalt->>'status'='fertig' AND erledigt_am >= $3 AND erledigt_am < $4)
      OR ($5 AND bereich='aufgaben' AND COALESCE(zusatz,inhalt) ? 'hilfe' AND inhalt->>'status' IN ('offen','arbeit'))`,
    [+from,+until,from,until,weeklyLetter])
  const questions=[],introductions=[],fresh=[],replies=[],decisions=[],projects=[],accomplished=[],help=[]
  for (const e of rows) {
    const captured=Number(e.angelegt)
    const entry=(time,path,title=e.titel)=>({zeit: time,ziel:path+'/'+e.id,titel: title})
    if (e.bereich==='projekte') projects.push(entry(captured,'projekt'))
    else if (e.bereich==='aufgaben' && e.erledigt_am) accomplished.push(entry(+e.erledigt_am,'aufgabe'))
    else if (e.bereich==='aufgaben') help.push(entry(Number(e.hilfe)||captured,'aufgabe'))
    else if (e.ergebnis) decisions.push(entry(Number(e.entscheidung),'entscheidung',e.ergebnis))
    else if (!e.abgeschlossen) {
      const active=entry(Math.max(captured,Number(e.antwort)),'frage')
      if (weeklyLetter && e.vorstellung) {
        if (captured>=from && captured<until) introductions.push({zeit:captured,konto:e.autor,
          ziel:'frage/'+e.id+'/vorstellungen',ohneAntwort:e.unbeantwortet})
        continue
      }
      questions.push({...active,anzahl:e.anzahl})
      if (captured>=from) (e.vorstellung?introductions:fresh).push(entry(captured,'frage'))
      else if (!e.vorstellung) replies.push(active)
    }
  }
  const general=[],week=[],extended=[]
  function record(group,category,list,more) {
    const byReplies=weeklyLetter && more==='fragen'
    const links=list.filter(e=>e.zeit>=from && e.zeit<until && e.titel)
      .sort((a,b)=>(byReplies && b.anzahl-a.anzahl) || b.zeit-a.zeit || a.ziel.localeCompare(b.ziel))
      .map(({ziel: target,titel: title,anzahl: count})=>({ziel: target,titel:title.replace(/[\p{Cc}\s]+/gu,' ').trim(),
        ...(byReplies?{antworten:count}:{})}))
    if (!links.length) return
    const first=links.slice(0,5)
    if (!weeklyLetter && more && links.length>5) first.push({ziel:more,titel:'Alle anzeigen ('+links.length+')'})
    group.push({rubrik: category,links:first,...(weeklyLetter?{anzahl:links.length,uebersicht:more}:{})})
  }
  record(general,weeklyLetter?'Diskussionen der Woche':'Aktuelle Diskussionen',questions,weeklyLetter && 'fragen')
  record(general,'Entscheidungen',decisions,weeklyLetter && 'entscheidungen')
  record(general,weeklyLetter?'Erledigte Aufgaben':'Das haben wir geschafft',accomplished,weeklyLetter && 'aufgaben/fertig')
  record(general,'Neue Projekte',projects,weeklyLetter && 'projekte')
  if (weeklyLetter) {
    const getToKnow=await community(pool,from,until,introductions)
    if (getToKnow) week.push(getToKnow)
    week.push(...general)
    record(week,'Hier kannst du mithelfen',help,'aufgaben/mithelfen')
    const points=improvements.filter(e=>e.zeit>=from && e.zeit<until).flatMap(e=>e.punkte)
    if (points.length) week.push({rubrik:'Neu in MITTE OS',punkte:points.slice(0,5),links:[]})
  }
  if (tomorrow) {
    const {rows:members}=await pool.query(`SELECT beigetreten AS zeit,name AS titel,'mitglieder/'||id AS ziel
      FROM mitte.konto WHERE aktiv AND uid IS NOT NULL AND ${notBot()} AND beigetreten >= $1 AND beigetreten < $2
      ORDER BY beigetreten DESC,id DESC`,[from,until])
    record(extended,'Neue Mitglieder',members,'mitglieder')
    record(extended,'Neue Vorstellungen',introductions,'fragen/vorstellungen')
    record(extended,'Neue Funktionen',releaseNotes,'neuigkeiten')
    record(extended,'Neue Diskussionen',fresh,'fragen')
    record(extended,'Neue Antworten',replies,'fragen')
    extended.push(...general.filter(a=>a.rubrik!=='Aktuelle Diskussionen'))
  }
  return {allgemein: general,woche: week,erweitert: extended}
}

// Joining and introduction can fall into different weeks. Per person we link
// only the most recent introduction, otherwise the new member profile.
async function community(pool,from,until,introductions) {
  const {rows}=await pool.query(`SELECT id,beigetreten >= $1 AND beigetreten < $2 AS neu,gesamt
    FROM (SELECT id,beigetreten,count(*) OVER ()::int AS gesamt FROM mitte.konto
      WHERE aktiv AND uid IS NOT NULL AND ${notBot()} AND (beigetreten < $2 OR beigetreten IS NULL)) k
    WHERE beigetreten >= $1 OR id=ANY($3::int[]) ORDER BY beigetreten DESC,id DESC`,
    [from,until,introductions.map(v=>v.konto)])
  if (!rows.length) return
  const current=new Map()
  for (const v of introductions.sort((a,b)=>a.zeit-b.zeit)) current.set(v.konto,v)
  const introduced=[],fresh=[]
  for (const k of rows) {
    const v=current.get(k.id)
    if (v) introduced.push({...v,neu:!!k.neu})
    else fresh.push({konto:k.id,ziel:'mitglieder/'+k.id,neu:true})
  }
  introduced.sort((a,b)=>b.ohneAntwort-a.ohneAntwort || b.zeit-a.zeit)
  const links=introduced.slice(0,12).map(({zeit: time,...v})=>v)
  if (introduced.length>12) links.push({ziel:'fragen/vorstellungen',titel:'Alle Vorstellungen'})
  links.push(...fresh.slice(0,12))
  if (fresh.length>12) links.push({ziel:'mitglieder',titel:'Alle Mitglieder'})
  return {rubrik:'Lernt euch kennen',links,gesamt:rows[0].gesamt,beitritte:rows.filter(k=>k.neu).length,
    vorgestellt:introduced.length}
}

const releaseNotes=versionPosts().filter(e=>e.tag && e.kurz)
  .map(({tag: day,kurz: short})=>({zeit:Date.parse(day+'T12:00:00Z'),titel:short,ziel:'neuigkeiten'}))

// The weekly letter uses the editorial selection of the updates page. A
// public preview is not a published version yet.
const improvements=publicUpdates().versionen.filter(v=>v.tag && !v.vorschau)
  .map(v=>({zeit:Date.parse(v.tag+'T12:00:00Z'),
    punkte:v.auswahl.map(icon=>v.eintraege.find(e=>e.symbol===icon)?.text).filter(Boolean)}))

export async function morningOverview(pool,now=new Date()) {
  const {tag: day,bis: until}=await period(pool,now)
  const {erweitert: extended}=await sections(pool,day,until,false,true)
  return {von:day,bis: until,zeitzone:'Europe/Berlin',abschnitte:extended}
}

// Before v0.2 was introduced there were no recaps. The first weekly letter
// should also contain only activity from the first supported day on.
const firstDay=new Date('2026-12-23T00:00:00+01:00')

export async function planRecap(pool,delivery,now=new Date(),from=firstDay) {
  if (!delivery.productive?.()) return 0
  const times=await period(pool,now)
  if (!times.faellig || times.bis<=from) return 0
  return transaction(pool,async db=>{
    // The unique index only protects per mail type. Parallel services must
    // therefore lock the selection and the insertion of both recaps together.
    await db.query('SELECT pg_advisory_xact_lock(8746555)')
    return registerRecaps(db,delivery,times,from)
  })
}

async function registerRecaps(db,delivery,times,from) {
  let count=0
  // On Mondays, plan the weekly letter first. It also includes Sunday and replaces
  // the daily recap, so that at most one overview arrives per morning.
  for (const [choice,kind] of [['woche','wochenrueckblick'],['tag','tagesrueckblick']]) {
    if (!times[choice]) continue
    const sender=times[choice]<from?from:times[choice]
    const {rows}=await db.query(`${recipient}
      AND NOT EXISTS (SELECT 1 FROM mitte.hinweis h WHERE h.konto=k.id
        AND h.art IN ('tagesrueckblick','wochenrueckblick') AND h.zeit=$2)`,
      [choice,times.bis])
    const receiver=rows.filter(k=>delivery.erlaubt(k.mail))
    if (!receiver.length) continue
    const {allgemein: general,woche: week,erweitert: extended}=await sections(db,sender,times.bis,choice==='woche',choice==='tag' && receiver.some(k=>k.erweitert))
    // The content of the weekly letter is independent of the daily recap setting.
    const variants=choice==='tag'
      ? [[general,k=>!k.erweitert],[extended,k=>k.erweitert]]
      : [[week,()=>true]]
    for (const [content,selection] of variants) {
      const ids=receiver.filter(selection).map(k=>k.id)
      if (!ids.length || !content.length) continue
      const {rowCount}=await db.query(`INSERT INTO mitte.hinweis(konto,art,ziel,zeit,status,kontext)
        SELECT id,$2,'',$3,'offen',$4 FROM unnest($1::int[]) AS id ON CONFLICT DO NOTHING`,
        [ids,kind,times.bis,{abschnitte:content,erweitert:content===extended}])
      count+=rowCount
    }
  }
  return count
}

// A single internal preview job includes only the week so far. It does not
// call bulk planning and has its own point in time.
async function weekPreview(pool,until) {
  const {rows:[{montag: monday}]}=await pool.query(`SELECT date_trunc('week',$1::timestamptz,'Europe/Berlin') AS montag`,[until])
  const {woche: week}=await sections(pool,monday<firstDay?firstDay:monday,until,true)
  return week
}

async function withProfiles(pool,sections,portrait) {
  const group=sections.find(a=>a.vorgestellt!==undefined)
  if (!group) return sections
  const ids=group.links.filter(l=>l.konto).map(l=>l.konto)
  const {rows}=await pool.query(`SELECT k.id,k.name,b.pfad FROM mitte.konto k
    LEFT JOIN mitte.eintrag p ON p.bereich='profil' AND p.autor=k.id
    LEFT JOIN mitte.bild b ON b.bereich=p.bereich AND b.eintrag=p.id AND b.id=p.inhalt->>'foto'
    WHERE k.aktiv AND k.uid IS NOT NULL AND k.id=ANY($1::int[])`,[ids])
  const people=new Map(rows.map(p=>[p.id,p]))
  const links=[]
  const state={...group,links}
  for (const link of group.links) {
    if (!link.konto) { links.push(link); continue }
    const person=people.get(link.konto)
    if (!person) {
      state.gesamt--
      if (link.neu) state.beitritte--
      if (link.ziel.startsWith('frage/')) state.vorgestellt--
      continue
    }
    const photo=link.ziel.startsWith('frage/') && person.pfad?await portrait?.(person.pfad):undefined
    links.push({...link,titel:person.name,foto: photo})
  }
  const other=sections.filter(a=>a!==group)
  if (!links.length) return other
  return [state,...other]
}

export async function deliverRecap(pool,delivery,origin,h,portrait) {
  const weeklyLetter=h.art==='wochenrueckblick'
  const {rows:[account]}=await pool.query(`${recipient} AND k.id=$2 AND k.mail=$3`,
    [weeklyLetter?'woche':'tag',h.konto,h.mail])
  if (!account || !h.kontext || !delivery.productive?.()) return 'gesperrt'
  if (h.kontext.erweitert && !account.erweitert) return 'gesperrt'
  const preview=h.kontext.wochenvorschau===true
  if (preview && (!weeklyLetter || !account.verwaltung || h.versuche!==1)) return 'gesperrt'
  let content=preview?await weekPreview(pool,h.zeit):h.kontext.abschnitte
  if (!content?.length) return 'gesperrt'
  if (weeklyLetter) content=await withProfiles(pool,content,portrait)
  if (!content.length) return 'gesperrt'
  const letter=recapMail(origin,weeklyLetter,account.name,content)
  await delivery.senden(h.mail,(preview?'[Vorschau] ':'')+letter.titel,letter.text,letter.html,{hinweis:true,fotos:letter.fotos})
  return 'versandt'
}

export function startRecap(pool,delivery,outbox) {
  let run
  function check() {
    run??=planRecap(pool,delivery).then(fresh=>{if (fresh) return outbox()})
      .catch(()=>console.error('Rückblicke konnten nicht erstellt werden.'))
      .finally(()=>{run=null})
  }
  check()
  // Check on the hour and half hour. Even after a restart at 07:59,
  // planning begins at 08:00 Berlin time.
  const interval=30*60*1000
  let timer
  function plan() {
    timer=setTimeout(()=>{check(); plan()},interval-Date.now()%interval)
    timer.unref()
  }
  plan()
  return async()=>{clearTimeout(timer); await run}
}
