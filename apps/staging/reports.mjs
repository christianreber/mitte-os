import {createHash,randomUUID} from 'node:crypto'
import {z} from 'zod'
import {checkSession,transaction} from './data.mjs'
import {areas,assertThat} from './rules.mjs'

const notice='In Prüfung'
const removed='Inhalt entfernt'
const place=z.strictObject({
  aktion:z.literal('melden'),bereich:z.enum([...areas,'profil','termine','aufnahmen']),
  eintrag:z.uuid(),nr:z.int().min(-100000).max(100000),fassung:z.int().nonnegative(),
  grund:z.string().trim().min(5).max(500),bestaetigt:z.literal(true),
  privat:z.boolean().optional()
})
const decision=z.strictObject({
  aktion:z.enum(['freigegeben','entfernt']),id:z.uuid(),
  begruendung:z.string().trim().min(5).max(500)
})
const application=z.discriminatedUnion('aktion',[place,decision])
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')

// Negative numbers denote a revision, decision, or project milestone, positive ones a comment each.
// Change only the named text fields. Read states, follow-up posts, and other people's votes remain.
function excerpt(e,nr) {
  const {bereich: area,inhalt:i}=e
  let part=i,fields,author=e.autor
  if (area==='aufnahmen') {
    assertThat(nr===0,404)
    return {autor: author,original:{inhalt:i},abdruck:hash(i),sperren(){},ersetzen(){}}
  }
  if (nr>0) {
    part=(i.beitraege??i.kommentare)?.[nr-1]
    assertThat(part && !e.geloescht?.includes(nr),404)
    fields=['inhalt']
    author=e.bezuege?.[part.person]??null
  } else if (nr<0) {
    const list={dokumente:i.fassungen,fragen:i.verlauf,projekte:i.releases}[area]
    part=list?.[-nr-1]
    assertThat(part && (area!=='fragen' || part.ergebnis),404)
    fields=area==='fragen'?['ergebnis','grund']:area==='projekte'?['titel','ziel']:['titel','inhalt']
    if (part.person) author=e.bezuege?.[part.person]??null
  } else {
    fields={fragen:['titel','grund'],aufgaben:['titel','inhalt'],feedback:['titel','inhalt'],
      teams:['name'],projekte:['titel','ziel'],nachrichten:['inhalt'],profil:['foto','beitrag','kontakt'],
      termine:['titel','ort']}[area]
    assertThat(fields && !e.zusatz?.anruf,404)
  }
  const content=Object.fromEntries(fields.filter(k=>part[k]!==undefined).map(k=>[k,part[k]]))
  const preset=nr<0?undefined:nr>0?e.umfrage?.antworten?.[nr]:e.umfrage?.vorgabe
  const votes=nr<0?undefined:nr>0?e.umfrage?.antwortstimmen?.[nr]:e.umfrage?.stimmen
  const help=area==='aufgaben' && !nr?e.zusatz?.hilfe:undefined
  const original={inhalt: content,vorgabe: preset,stimmen: votes,hilfe: help}
  // The content decides about the approval. A new vote does not change it.
  const imprint=hash({inhalt: content,vorgabe: preset,hilfe: help})
  function replace(value) {
    for (const k of fields) delete part[k]
    Object.assign(part,value.inhalt)
    if (area==='aufgaben' && !nr) {
      if (e.zusatz) delete e.zusatz.hilfe
      if (value.hilfe) (e.zusatz??={}).hilfe=value.hilfe
    }
    if (nr<0) return
    const u=e.umfrage??{}
    if (nr>0) {
      delete u.antworten?.[nr]
      delete u.antwortstimmen?.[nr]
      if (value.vorgabe) (u.antworten??={})[nr]=value.vorgabe
      if (value.stimmen) (u.antwortstimmen??={})[nr]=value.stimmen
    } else {
      delete u.vorgabe
      delete u.stimmen
      if (value.vorgabe) u.vorgabe=value.vorgabe
      if (value.stimmen) u.stimmen=value.stimmen
    }
    e.umfrage=u.vorgabe || Object.keys(u.antworten??{}).length?u:null
  }
  function lock(text) {
    const space=Object.fromEntries(fields.map(k=>[k,k==='ort'?{art:'adresse',wert:text}:text]))
    if (area==='profil') { delete space.foto; delete space.kontakt }
    if (area==='teams') space.name=text+' · '+e.id.slice(0,8)
    replace({inhalt:space})
  }
  return {original,abdruck: imprint,autor: author,ersetzen: replace,sperren: lock}
}

async function read(db,{bereich: area,eintrag: entry},profile,live) {
  if (area==='aufnahmen') {
    const {rows:[a]}=await db.query(`SELECT a.id,a.von,a.beginn,t.inhalt FROM mitte.aufnahme a
      JOIN mitte.termin t ON t.id=a.termin WHERE a.id=$1 AND a.status='fertig' FOR UPDATE OF a`,[entry])
    assertThat(a && !!a.inhalt.live===live && (!profile || a.inhalt.kreis.includes(profile.id)),404)
    return {id:a.id,bereich: area,autor:a.von,fassung:0,inhalt:{titel:'Aufnahme vom '+a.beginn.toISOString()}}
  }
  if (area==='termine') {
    const {rows:[t]}=await db.query('SELECT id,inhalt FROM mitte.termin WHERE id=$1 FOR UPDATE',[entry])
    assertThat(t && !!t.inhalt.live===live && (!profile || t.inhalt.kreis.includes(profile.id)),404)
    return {...t,bereich: area,autor:t.inhalt.von,fassung:t.inhalt.version}
  }
  const {rows:[e]}=await db.query(`SELECT * FROM mitte.eintrag WHERE bereich=$1 AND id=$2
    AND ($3::int IS NULL OR empfang IS NULL OR $3=autor OR $3=empfang OR $3=ANY(weitere)) FOR UPDATE`,
    [area,entry,profile?.id??null])
  assertThat(e,404)
  return e
}

async function write(db,e) {
  // The media request checks the open case directly. The file is not duplicated.
  if (e.bereich==='aufnahmen') return
  if (e.bereich==='termine') {
    e.inhalt.version++
    delete e.inhalt.statusAb
    delete e.inhalt.post
    return db.query('UPDATE mitte.termin SET inhalt=$2 WHERE id=$1',[e.id,e.inhalt])
  }
  await db.query(`UPDATE mitte.eintrag SET inhalt=$3,umfrage=$4,zusatz=$5,fassung=fassung+1
    WHERE bereich=$1 AND id=$2`,[e.bereich,e.id,e.inhalt,e.umfrage,e.zusatz])
  // Queued excerpts may still contain the original wording.
  await db.query(`UPDATE mitte.hinweis SET status='gesperrt',kontext=NULL WHERE status='offen'
    AND (position($1 in ziel)>0 OR position($1 in kontext::text)>0)`,[e.id])
}

async function report(db,profile,f,live) {
  const {bereich: area,eintrag: entry,nr,fassung: revision,grund: reason}=f
  const e=await read(db,f,profile,live)
  if (['nachrichten','termine','aufnahmen'].includes(area)) assertThat(f.privat===true)
  assertThat(e.fassung===revision,409)
  const {autor: author,original,abdruck: imprint,sperren: lock}=excerpt(e,nr)
  assertThat(author!==profile.id,403)
  // A repeated check of an already approved revision must not block a later revision.
  await db.query(`UPDATE mitte.meldung SET stand='freigegeben',entschieden=now(),
    begruendung='Prüfung der alten Fassung beendet, der Inhalt wurde zwischenzeitlich geändert.'
    WHERE bereich=$1 AND eintrag=$2 AND nr=$3 AND stand='offen' AND NOT verdeckt AND abdruck<>$4`,
    [area,entry,nr,imprint])
  const {rows:earlier}=await db.query(`SELECT stand,von,abdruck FROM mitte.meldung WHERE bereich=$1
    AND eintrag=$2 AND nr=$3 AND (stand='offen' OR abdruck=$4)`,[area,entry,nr,imprint])
  assertThat(!earlier.some(m=>m.stand==='offen' || m.von===profile.id),409)
  const {rows:[{frei: free}]}=await db.query(`SELECT count(*)<5 AS frei FROM mitte.meldung
    WHERE von=$1 AND gemeldet>now()-interval '1 hour'`,[profile.id])
  assertThat(free,429)
  const covered=!earlier.some(m=>m.stand==='freigegeben')
  const id=randomUUID()
  const attachments=(await files(db,f,original)).map(b=>b.id)
  await db.query(`INSERT INTO mitte.meldung(id,bereich,eintrag,nr,von,autor,grund,stand,verdeckt,abdruck,original,anhaenge)
    VALUES ($1,$2,$3,$4,$5,$6,$7,'offen',$8,$9,$10,$11)`,
    [id,area,entry,nr,profile.id,author,reason,covered,imprint,covered?original:null,attachments])
  if (covered) {
    lock(notice)
    await write(db,e)
  }
  return {id,verdeckt: covered}
}

async function decide(db,profile,f,live) {
  assertThat(profile.verwaltung,403)
  const {rows:[m]}=await db.query("SELECT * FROM mitte.meldung WHERE id=$1 AND stand='offen' FOR UPDATE",[f.id])
  assertThat(m,409)
  assertThat(profile.id!==m.von && profile.id!==m.autor,403)
  const e=await read(db,m,null,live)
  const part=!m.verdeckt && f.aktion==='freigegeben'?null:excerpt(e,m.nr)
  if (m.verdeckt) {
    // Never overwrite an intermediate change with an old snapshot.
    const before=part.abdruck
    part.sperren(notice)
    assertThat(before===excerpt(e,m.nr).abdruck,409)
    if (f.aktion==='freigegeben') part.ersetzen(m.original)
  } else if (f.aktion==='entfernt') assertThat(part.abdruck===m.abdruck,409)
  if (f.aktion==='entfernt') {
    part.sperren(removed)
    if (m.nr>0) await db.query('UPDATE mitte.eintrag SET geloescht=array_append(geloescht,$3::int) WHERE bereich=$1 AND id=$2',[m.bereich,m.eintrag,m.nr])
    if (m.bereich==='aufnahmen') await db.query("UPDATE mitte.aufnahme SET status='geloescht' WHERE id=$1",[m.eintrag])
  }
  if (m.verdeckt || f.aktion==='entfernt') await write(db,e)
  await db.query(`UPDATE mitte.meldung SET stand=$2,original=NULL,geprueft_von=$3,entschieden=now(),
    begruendung=$4 WHERE id=$1`,[f.id,f.aktion,profile.id,f.begruendung])
  return {id:f.id,stand:f.aktion}
}

export function editStatusMessage(pool,profile,input,live=false) {
  return transaction(pool,async db=>{
    assertThat(!profile.freigabe,403)
    const f=application.parse(input)
    await db.query('SELECT version FROM mitte.stand FOR UPDATE')
    await checkSession(db,profile)
    const reply=await (f.aktion==='melden'?report(db,profile,f,live):decide(db,profile,f,live))
    await db.query('UPDATE mitte.stand SET version=version+1')
    return reply
  })
}

export function readReports(pool,profile,live=false,testCase=null) {
  return transaction(pool,async db=>{
    assertThat(!profile.freigabe,403)
    await checkSession(db,profile)
    if (testCase!==null) assertThat(profile.verwaltung && z.uuid().safeParse(testCase).success,403)
    // Show the name only when the individual case is opened and only to uninvolved admins.
    const {rows}=await db.query(`SELECT id,bereich,eintrag,nr,stand,verdeckt,gemeldet,entschieden,begruendung,
      von=$1 AS eigen,autor=$1 AS betroffen,
      CASE WHEN pruefen THEN grund END AS grund,
      CASE WHEN pruefen THEN original END AS original,
      CASE WHEN pruefen AND $4::uuid IS NOT NULL AND bereich IN ('fragen','aufgaben','feedback','dokumente')
        THEN (SELECT k.name FROM mitte.konto k WHERE k.id=m.von) END AS meldeperson
      FROM (SELECT *,($2 AND stand='offen' AND von IS DISTINCT FROM $1 AND autor IS DISTINCT FROM $1) AS pruefen
        FROM mitte.meldung) m WHERE ($2 OR von=$1 OR autor=$1) AND ($4::uuid IS NULL OR (id=$4 AND pruefen))
      AND (bereich<>'termine' OR EXISTS (SELECT 1 FROM mitte.termin t WHERE t.id=eintrag
        AND coalesce((t.inhalt->>'live')::boolean,false)=$3))
      AND (bereich<>'aufnahmen' OR EXISTS (SELECT 1 FROM mitte.aufnahme a JOIN mitte.termin t ON t.id=a.termin
        WHERE a.id=eintrag AND coalesce((t.inhalt->>'live')::boolean,false)=$3))
      ORDER BY (stand='offen') DESC,gemeldet DESC`,[profile.id,profile.verwaltung,live,testCase])
    for (const m of rows) {
      if (profile.verwaltung && m.stand==='offen' && !m.eigen && !m.betroffen) {
        if (!m.verdeckt) {
          const e=await read(db,m,null,live)
          if (!e.geloescht?.includes(m.nr)) {
            const current=excerpt(e,m.nr)
            const {rowCount}=await db.query('SELECT 1 FROM mitte.meldung WHERE id=$1 AND abdruck=$2',[m.id,current.abdruck])
            if (rowCount) m.original=current.original
          }
        }
        // No participant lists, ballot data, or other private messages.
        if (m.original) {
          m.dateien=await files(db,m,m.original)
          const {inhalt: content,vorgabe: preset,hilfe: help}=m.original
          m.text=[...Object.values(content),preset?.titel,...(preset?.optionen??[]),help?.faehigkeiten,help?.aufwand]
            .filter(Boolean).map(x=>typeof x==='string'?x:JSON.stringify(x)).join('\n')
        }
      }
      delete m.original
    }
    return rows
  })
}

// An ID in free text alone does not release another person's attachment for the
// check.
async function files(db,m,original) {
  const {inhalt: content}=original
  const ids=m.bereich==='profil'?[content.foto].filter(Boolean):
    [...(content.inhalt??content.grund??content.ziel??'').matchAll(/(?:bild|video|md|pdf):([a-f0-9]{16})\b/g)].map(t=>t[1])
  if (!ids.length) return []
  return (await db.query(`SELECT id,format FROM mitte.bild WHERE bereich=$1 AND eintrag=$2 AND id=ANY($3::text[])`,
    [m.bereich,m.eintrag,ids])).rows
}

export function checkFile(pool,profile,testCase,id,live) {
  return transaction(pool,async db=>{
    assertThat(!profile.freigabe && profile.verwaltung,403)
    await checkSession(db,profile)
    const {rows:[m]}=await db.query("SELECT * FROM mitte.meldung WHERE id=$1 AND stand='offen' FOR SHARE",[testCase])
    assertThat(m && profile.id!==m.von && profile.id!==m.autor,404)
    const e=await read(db,m,null,live)
    if (m.bereich==='aufnahmen') {
      assertThat(id==='aufnahme',404)
      return {aufnahme:m.eintrag}
    }
    const part=excerpt(e,m.nr)
    assertThat(m.verdeckt || part.abdruck===m.abdruck,404)
    const allowed=await files(db,m,m.original??part.original)
    assertThat(allowed.some(b=>b.id===id),404)
    return (await db.query('SELECT pfad,format FROM mitte.bild WHERE id=$1',[id])).rows[0]
  })
}
