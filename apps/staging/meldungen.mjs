import {createHash,randomUUID} from 'node:crypto'
import {z} from 'zod'
import {auftraegeLoeschen} from './agenten.mjs'
import {sitzungPruefen,transaktion} from './daten.mjs'
import {bereiche,pruefe} from './regeln.mjs'

const hinweis='In Prüfung'
const entfernt='Inhalt entfernt'
const stelle=z.strictObject({
  aktion:z.literal('melden'),bereich:z.enum([...bereiche,'profil','termine','aufnahmen']),
  eintrag:z.uuid(),nr:z.int().min(-100000).max(100000),fassung:z.int().nonnegative(),
  grund:z.string().trim().min(5).max(500),bestaetigt:z.literal(true),
  privat:z.boolean().optional()
})
const entscheidung=z.strictObject({
  aktion:z.enum(['freigegeben','entfernt']),id:z.uuid(),
  begruendung:z.string().trim().min(5).max(500)
})
const antrag=z.discriminatedUnion('aktion',[stelle,entscheidung])
const hash=wert=>createHash('sha256').update(JSON.stringify(wert)).digest('hex')

// Negative Nummern bezeichnen eine Version, Entscheidung oder Projektetappe, positive je einen Kommentar.
// Nur die benannten Textfelder verändern. Lesestände, Folgebeiträge und fremde Stimmen bleiben bestehen.
function ausschnitt(e,nr) {
  const {bereich,inhalt:i}=e
  let teil=i,felder,autor=e.autor
  if (bereich==='aufnahmen') {
    pruefe(nr===0,404)
    return {autor,original:{inhalt:i},abdruck:hash(i),sperren(){},ersetzen(){}}
  }
  if (nr>0) {
    teil=(i.beitraege??i.kommentare)?.[nr-1]
    pruefe(teil && !e.geloescht?.includes(nr),404)
    felder=['inhalt']
    autor=e.bezuege?.[teil.person]??null
  } else if (nr<0) {
    const liste={dokumente:i.fassungen,fragen:i.verlauf,projekte:i.releases}[bereich]
    teil=liste?.[-nr-1]
    pruefe(teil && (bereich!=='fragen' || teil.ergebnis),404)
    felder=bereich==='fragen'?['ergebnis','grund']:bereich==='projekte'?['titel','ziel']:['titel','inhalt']
    if (teil.person) autor=e.bezuege?.[teil.person]??null
  } else {
    felder={fragen:['titel','grund'],aufgaben:['titel','inhalt'],feedback:['titel','inhalt'],
      teams:['name'],projekte:['titel','ziel'],nachrichten:['inhalt'],profil:['foto','beitrag','kontakt'],
      termine:['titel','ort']}[bereich]
    pruefe(felder && !e.zusatz?.anruf,404)
  }
  const inhalt=Object.fromEntries(felder.filter(k=>teil[k]!==undefined).map(k=>[k,teil[k]]))
  const vorgabe=nr<0?undefined:nr>0?e.umfrage?.antworten?.[nr]:e.umfrage?.vorgabe
  const stimmen=nr<0?undefined:nr>0?e.umfrage?.antwortstimmen?.[nr]:e.umfrage?.stimmen
  const hilfe=bereich==='aufgaben' && !nr?e.zusatz?.hilfe:undefined
  const original={inhalt,vorgabe,stimmen,hilfe}
  // Über die Freigabe entscheidet der Inhalt. Eine neue Stimme ändert ihn nicht.
  const abdruck=hash({inhalt,vorgabe,hilfe})
  function ersetzen(wert) {
    for (const k of felder) delete teil[k]
    Object.assign(teil,wert.inhalt)
    if (bereich==='aufgaben' && !nr) {
      if (e.zusatz) delete e.zusatz.hilfe
      if (wert.hilfe) (e.zusatz??={}).hilfe=wert.hilfe
    }
    if (nr<0) return
    const u=e.umfrage??{}
    if (nr>0) {
      delete u.antworten?.[nr]
      delete u.antwortstimmen?.[nr]
      if (wert.vorgabe) (u.antworten??={})[nr]=wert.vorgabe
      if (wert.stimmen) (u.antwortstimmen??={})[nr]=wert.stimmen
    } else {
      delete u.vorgabe
      delete u.stimmen
      if (wert.vorgabe) u.vorgabe=wert.vorgabe
      if (wert.stimmen) u.stimmen=wert.stimmen
    }
    e.umfrage=u.vorgabe || Object.keys(u.antworten??{}).length?u:null
  }
  function sperren(text) {
    const platz=Object.fromEntries(felder.map(k=>[k,k==='ort'?{art:'adresse',wert:text}:text]))
    if (bereich==='profil') { delete platz.foto; delete platz.kontakt }
    if (bereich==='teams') platz.name=text+' · '+e.id.slice(0,8)
    ersetzen({inhalt:platz})
  }
  return {original,abdruck,autor,ersetzen,sperren}
}

async function lesen(db,{bereich,eintrag},profil,live) {
  if (bereich==='aufnahmen') {
    const {rows:[a]}=await db.query(`SELECT a.id,a.von,a.beginn,t.inhalt FROM mitte.aufnahme a
      JOIN mitte.termin t ON t.id=a.termin WHERE a.id=$1 AND a.status='fertig' FOR UPDATE OF a`,[eintrag])
    pruefe(a && !!a.inhalt.live===live && (!profil || a.inhalt.kreis.includes(profil.id)),404)
    return {id:a.id,bereich,autor:a.von,fassung:0,inhalt:{titel:'Aufnahme vom '+a.beginn.toISOString()}}
  }
  if (bereich==='termine') {
    const {rows:[t]}=await db.query('SELECT id,inhalt FROM mitte.termin WHERE id=$1 FOR UPDATE',[eintrag])
    pruefe(t && !!t.inhalt.live===live && (!profil || t.inhalt.kreis.includes(profil.id)),404)
    return {...t,bereich,autor:t.inhalt.von,fassung:t.inhalt.version}
  }
  const {rows:[e]}=await db.query(`SELECT * FROM mitte.eintrag WHERE bereich=$1 AND id=$2
    AND ($3::int IS NULL OR empfang IS NULL OR $3=autor OR $3=empfang OR $3=ANY(weitere)) FOR UPDATE`,
    [bereich,eintrag,profil?.id??null])
  pruefe(e,404)
  return e
}

async function schreiben(db,e) {
  // Der Medienabruf prüft den offenen Fall direkt. Die Datei wird nicht dupliziert.
  if (e.bereich==='aufnahmen') return
  if (e.bereich==='termine') {
    e.inhalt.version++
    delete e.inhalt.statusAb
    delete e.inhalt.post
    return db.query('UPDATE mitte.termin SET inhalt=$2 WHERE id=$1',[e.id,e.inhalt])
  }
  await db.query(`UPDATE mitte.eintrag SET inhalt=$3,umfrage=$4,zusatz=$5,fassung=fassung+1
    WHERE bereich=$1 AND id=$2`,[e.bereich,e.id,e.inhalt,e.umfrage,e.zusatz])
  // Vorgemerkte Auszüge können noch den ursprünglichen Wortlaut enthalten.
  await db.query(`UPDATE mitte.hinweis SET status='gesperrt',kontext=NULL WHERE status='offen'
    AND (position($1 in ziel)>0 OR position($1 in kontext::text)>0)`,[e.id])
}

async function melden(db,profil,f,live) {
  const {bereich,eintrag,nr,fassung,grund}=f
  const e=await lesen(db,f,profil,live)
  if (['nachrichten','termine','aufnahmen'].includes(bereich)) pruefe(f.privat===true)
  pruefe(e.fassung===fassung,409)
  const {autor,original,abdruck,sperren}=ausschnitt(e,nr)
  pruefe(autor!==profil.id,403)
  // Eine erneute Prüfung einer bereits freigegebenen Fassung darf keine spätere Fassung blockieren.
  await db.query(`UPDATE mitte.meldung SET stand='freigegeben',entschieden=now(),
    begruendung='Prüfung der alten Fassung beendet, der Inhalt wurde zwischenzeitlich geändert.'
    WHERE bereich=$1 AND eintrag=$2 AND nr=$3 AND stand='offen' AND NOT verdeckt AND abdruck<>$4`,
    [bereich,eintrag,nr,abdruck])
  const {rows:frueher}=await db.query(`SELECT stand,von,abdruck FROM mitte.meldung WHERE bereich=$1
    AND eintrag=$2 AND nr=$3 AND (stand='offen' OR abdruck=$4)`,[bereich,eintrag,nr,abdruck])
  pruefe(!frueher.some(m=>m.stand==='offen' || m.von===profil.id),409)
  const {rows:[{frei}]}=await db.query(`SELECT count(*)<5 AS frei FROM mitte.meldung
    WHERE von=$1 AND gemeldet>now()-interval '1 hour'`,[profil.id])
  pruefe(frei,429)
  const verdeckt=!frueher.some(m=>m.stand==='freigegeben')
  const id=randomUUID()
  const anhaenge=(await dateien(db,f,original)).map(b=>b.id)
  await db.query(`INSERT INTO mitte.meldung(id,bereich,eintrag,nr,von,autor,grund,stand,verdeckt,abdruck,original,anhaenge)
    VALUES ($1,$2,$3,$4,$5,$6,$7,'offen',$8,$9,$10,$11)`,
    [id,bereich,eintrag,nr,profil.id,autor,grund,verdeckt,abdruck,verdeckt?original:null,anhaenge])
  if (verdeckt) {
    sperren(hinweis)
    await schreiben(db,e)
  }
  return {id,verdeckt}
}

async function entscheiden(db,profil,f,live) {
  pruefe(profil.verwaltung,403)
  const {rows:[m]}=await db.query("SELECT * FROM mitte.meldung WHERE id=$1 AND stand='offen' FOR UPDATE",[f.id])
  pruefe(m,409)
  pruefe(profil.id!==m.von && profil.id!==m.autor,403)
  const e=await lesen(db,m,null,live)
  const teil=!m.verdeckt && f.aktion==='freigegeben'?null:ausschnitt(e,m.nr)
  if (m.verdeckt) {
    // Eine zwischenzeitliche Änderung nie durch einen alten Schnappschuss überschreiben.
    const vorher=teil.abdruck
    teil.sperren(hinweis)
    pruefe(vorher===ausschnitt(e,m.nr).abdruck,409)
    if (f.aktion==='freigegeben') teil.ersetzen(m.original)
  } else if (f.aktion==='entfernt') pruefe(teil.abdruck===m.abdruck,409)
  if (f.aktion==='entfernt') {
    teil.sperren(entfernt)
    if (m.bereich==='aufgaben') await auftraegeLoeschen(db,m.eintrag,m.nr)
    if (m.nr>0) await db.query('UPDATE mitte.eintrag SET geloescht=array_append(geloescht,$3::int) WHERE bereich=$1 AND id=$2',[m.bereich,m.eintrag,m.nr])
    if (m.bereich==='aufnahmen') await db.query("UPDATE mitte.aufnahme SET status='geloescht' WHERE id=$1",[m.eintrag])
  }
  if (m.verdeckt || f.aktion==='entfernt') await schreiben(db,e)
  await db.query(`UPDATE mitte.meldung SET stand=$2,original=NULL,geprueft_von=$3,entschieden=now(),
    begruendung=$4 WHERE id=$1`,[f.id,f.aktion,profil.id,f.begruendung])
  return {id:f.id,stand:f.aktion}
}

export function meldungBearbeiten(pool,profil,eingabe,live=false) {
  return transaktion(pool,async db=>{
    pruefe(!profil.freigabe,403)
    const f=antrag.parse(eingabe)
    await db.query('SELECT version FROM mitte.stand FOR UPDATE')
    await sitzungPruefen(db,profil)
    const antwort=await (f.aktion==='melden'?melden(db,profil,f,live):entscheiden(db,profil,f,live))
    await db.query('UPDATE mitte.stand SET version=version+1')
    return antwort
  })
}

export function meldungenLesen(pool,profil,live=false,fall=null) {
  return transaktion(pool,async db=>{
    pruefe(!profil.freigabe,403)
    await sitzungPruefen(db,profil)
    if (fall!==null) pruefe(profil.verwaltung && z.uuid().safeParse(fall).success,403)
    // Den Namen erst beim Öffnen des einzelnen Falls und nur der unbeteiligten Verwaltung zeigen.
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
      ORDER BY (stand='offen') DESC,gemeldet DESC`,[profil.id,profil.verwaltung,live,fall])
    for (const m of rows) {
      if (profil.verwaltung && m.stand==='offen' && !m.eigen && !m.betroffen) {
        if (!m.verdeckt) {
          const e=await lesen(db,m,null,live)
          if (!e.geloescht?.includes(m.nr)) {
            const aktuell=ausschnitt(e,m.nr)
            const {rowCount}=await db.query('SELECT 1 FROM mitte.meldung WHERE id=$1 AND abdruck=$2',[m.id,aktuell.abdruck])
            if (rowCount) m.original=aktuell.original
          }
        }
        // Keine Teilnehmerlisten, Abstimmungsdaten oder weiteren privaten Nachrichten.
        if (m.original) {
          m.dateien=await dateien(db,m,m.original)
          const {inhalt,vorgabe,hilfe}=m.original
          m.text=[...Object.values(inhalt),vorgabe?.titel,...(vorgabe?.optionen??[]),hilfe?.faehigkeiten,hilfe?.aufwand]
            .filter(Boolean).map(x=>typeof x==='string'?x:JSON.stringify(x)).join('\n')
        }
      }
      delete m.original
    }
    return rows
  })
}

// Eine Kennung im Freitext allein gibt keinen fremden Anhang für die Prüfung frei.
async function dateien(db,m,original) {
  const {inhalt}=original
  const ids=m.bereich==='profil'?[inhalt.foto].filter(Boolean):
    [...(inhalt.inhalt??inhalt.grund??inhalt.ziel??'').matchAll(/(?:bild|video|md|pdf):([a-f0-9]{16})\b/g)].map(t=>t[1])
  if (!ids.length) return []
  return (await db.query(`SELECT id,format FROM mitte.bild WHERE bereich=$1 AND eintrag=$2 AND id=ANY($3::text[])`,
    [m.bereich,m.eintrag,ids])).rows
}

export function pruefdatei(pool,profil,fall,id,live) {
  return transaktion(pool,async db=>{
    pruefe(!profil.freigabe && profil.verwaltung,403)
    await sitzungPruefen(db,profil)
    const {rows:[m]}=await db.query("SELECT * FROM mitte.meldung WHERE id=$1 AND stand='offen' FOR SHARE",[fall])
    pruefe(m && profil.id!==m.von && profil.id!==m.autor,404)
    const e=await lesen(db,m,null,live)
    if (m.bereich==='aufnahmen') {
      pruefe(id==='aufnahme',404)
      return {aufnahme:m.eintrag}
    }
    const teil=ausschnitt(e,m.nr)
    pruefe(m.verdeckt || teil.abdruck===m.abdruck,404)
    const erlaubt=await dateien(db,m,m.original??teil.original)
    pruefe(erlaubt.some(b=>b.id===id),404)
    return (await db.query('SELECT pfad,format FROM mitte.bild WHERE id=$1',[id])).rows[0]
  })
}
