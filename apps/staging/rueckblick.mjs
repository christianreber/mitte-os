import { oeffentlicheUpdates, versionsbeitraege } from '../web/neuerungen.js'
import { rueckblickmail } from '../api/rueckblickmail.mjs'
import { keinBot } from './bots.mjs'
import { transaktion } from './daten.mjs'

// Beide Rückblicke sind voreingestellt. Nur fehlende Felder erben den Standard.
// JSON-null, Zeichenketten und fehlerhafte Einstellungsobjekte erlauben keinen Versand.
// $1 benennt bei Planung und Zustellung dieselbe Auswahl (tag oder woche).
const empfaenger=`SELECT k.id,k.name,k.mail,k.verwaltung,
    COALESCE(k.persoenlich#>'{mail,morgen}'='true'::jsonb,false) AS erweitert
  FROM mitte.konto k WHERE k.aktiv AND k.uid IS NOT NULL AND ${keinBot('k.')}
    AND jsonb_typeof(COALESCE(k.persoenlich,'{}'::jsonb))='object'
    AND jsonb_typeof(COALESCE(k.persoenlich->'mail','{}'::jsonb))='object'
    AND COALESCE(k.persoenlich->'mail'->$1::text,'true'::jsonb)='true'::jsonb`

// Die Grenzen sind jeweils Mitternacht in Berlin, auch an Tagen mit 23 oder 25 Stunden.
async function zeitraum(pool,jetzt) {
  const {rows:[zeiten]}=await pool.query(`
    WITH ort AS (SELECT $1::timestamptz AT TIME ZONE 'Europe/Berlin' AS zeit)
    SELECT zeit::date::timestamp AT TIME ZONE 'Europe/Berlin' AS bis,zeit::time>=time '08:00' AS faellig,
      (zeit::date-1)::timestamp AT TIME ZONE 'Europe/Berlin' AS tag,
      CASE WHEN extract(isodow FROM zeit)=1 THEN (zeit::date-7)::timestamp AT TIME ZONE 'Europe/Berlin' END AS woche
    FROM ort`,[jetzt])
  return zeiten
}

// Nur Überschriften gemeinsamer Einträge und Anzeigenamen verwenden.
// Ein Gespräch erscheint höchstens einmal. Korrekturen und Likes zählen nicht.
async function abschnitte(pool,von,bis,wochenbrief,morgen=false) {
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
    [+von,+bis,von,bis,wochenbrief])
  const fragen=[],vorstellungen=[],neu=[],antworten=[],entscheidungen=[],projekte=[],geschafft=[],hilfe=[]
  for (const e of rows) {
    const erfasst=Number(e.angelegt)
    const eintrag=(zeit,pfad,titel=e.titel)=>({zeit,ziel:pfad+'/'+e.id,titel})
    if (e.bereich==='projekte') projekte.push(eintrag(erfasst,'projekt'))
    else if (e.bereich==='aufgaben' && e.erledigt_am) geschafft.push(eintrag(+e.erledigt_am,'aufgabe'))
    else if (e.bereich==='aufgaben') hilfe.push(eintrag(Number(e.hilfe)||erfasst,'aufgabe'))
    else if (e.ergebnis) entscheidungen.push(eintrag(Number(e.entscheidung),'entscheidung',e.ergebnis))
    else if (!e.abgeschlossen) {
      const aktiv=eintrag(Math.max(erfasst,Number(e.antwort)),'frage')
      if (wochenbrief && e.vorstellung) {
        if (erfasst>=von && erfasst<bis) vorstellungen.push({zeit:erfasst,konto:e.autor,
          ziel:'frage/'+e.id+'/vorstellungen',ohneAntwort:e.unbeantwortet})
        continue
      }
      fragen.push({...aktiv,anzahl:e.anzahl})
      if (erfasst>=von) (e.vorstellung?vorstellungen:neu).push(eintrag(erfasst,'frage'))
      else if (!e.vorstellung) antworten.push(aktiv)
    }
  }
  const allgemein=[],woche=[],erweitert=[]
  function aufnehmen(gruppe,rubrik,liste,mehr) {
    const nachAntworten=wochenbrief && mehr==='fragen'
    const links=liste.filter(e=>e.zeit>=von && e.zeit<bis && e.titel)
      .sort((a,b)=>(nachAntworten && b.anzahl-a.anzahl) || b.zeit-a.zeit || a.ziel.localeCompare(b.ziel))
      .map(({ziel,titel,anzahl})=>({ziel,titel:titel.replace(/[\p{Cc}\s]+/gu,' ').trim(),
        ...(nachAntworten?{antworten:anzahl}:{})}))
    if (!links.length) return
    const erste=links.slice(0,5)
    if (!wochenbrief && mehr && links.length>5) erste.push({ziel:mehr,titel:'Alle anzeigen ('+links.length+')'})
    gruppe.push({rubrik,links:erste,...(wochenbrief?{anzahl:links.length,uebersicht:mehr}:{})})
  }
  aufnehmen(allgemein,wochenbrief?'Diskussionen der Woche':'Aktuelle Diskussionen',fragen,wochenbrief && 'fragen')
  aufnehmen(allgemein,'Entscheidungen',entscheidungen,wochenbrief && 'entscheidungen')
  aufnehmen(allgemein,wochenbrief?'Erledigte Aufgaben':'Das haben wir geschafft',geschafft,wochenbrief && 'aufgaben/fertig')
  aufnehmen(allgemein,'Neue Projekte',projekte,wochenbrief && 'projekte')
  if (wochenbrief) {
    const kennenlernen=await gemeinschaft(pool,von,bis,vorstellungen)
    if (kennenlernen) woche.push(kennenlernen)
    woche.push(...allgemein)
    aufnehmen(woche,'Hier kannst du mithelfen',hilfe,'aufgaben/mithelfen')
    const punkte=verbesserungen.filter(e=>e.zeit>=von && e.zeit<bis).flatMap(e=>e.punkte)
    if (punkte.length) woche.push({rubrik:'Neu in MITTE OS',punkte:punkte.slice(0,5),links:[]})
  }
  if (morgen) {
    const {rows:mitglieder}=await pool.query(`SELECT beigetreten AS zeit,name AS titel,'mitglieder/'||id AS ziel
      FROM mitte.konto WHERE aktiv AND uid IS NOT NULL AND ${keinBot()} AND beigetreten >= $1 AND beigetreten < $2
      ORDER BY beigetreten DESC,id DESC`,[von,bis])
    aufnehmen(erweitert,'Neue Mitglieder',mitglieder,'mitglieder')
    aufnehmen(erweitert,'Neue Vorstellungen',vorstellungen,'fragen/vorstellungen')
    aufnehmen(erweitert,'Neue Funktionen',neuerungen,'neuigkeiten')
    aufnehmen(erweitert,'Neue Diskussionen',neu,'fragen')
    aufnehmen(erweitert,'Neue Antworten',antworten,'fragen')
    erweitert.push(...allgemein.filter(a=>a.rubrik!=='Aktuelle Diskussionen'))
  }
  return {allgemein,woche,erweitert}
}

// Beitritt und Vorstellung können in verschiedene Wochen fallen. Pro Person
// verlinken wir nur die jüngste Vorstellung, sonst das neue Mitgliedsprofil.
async function gemeinschaft(pool,von,bis,vorstellungen) {
  const {rows}=await pool.query(`SELECT id,beigetreten >= $1 AND beigetreten < $2 AS neu,gesamt
    FROM (SELECT id,beigetreten,count(*) OVER ()::int AS gesamt FROM mitte.konto
      WHERE aktiv AND uid IS NOT NULL AND ${keinBot()} AND (beigetreten < $2 OR beigetreten IS NULL)) k
    WHERE beigetreten >= $1 OR id=ANY($3::int[]) ORDER BY beigetreten DESC,id DESC`,
    [von,bis,vorstellungen.map(v=>v.konto)])
  if (!rows.length) return
  const aktuell=new Map()
  for (const v of vorstellungen.sort((a,b)=>a.zeit-b.zeit)) aktuell.set(v.konto,v)
  const vorgestellt=[],neu=[]
  for (const k of rows) {
    const v=aktuell.get(k.id)
    if (v) vorgestellt.push({...v,neu:!!k.neu})
    else neu.push({konto:k.id,ziel:'mitglieder/'+k.id,neu:true})
  }
  vorgestellt.sort((a,b)=>b.ohneAntwort-a.ohneAntwort || b.zeit-a.zeit)
  const links=vorgestellt.slice(0,12).map(({zeit,...v})=>v)
  if (vorgestellt.length>12) links.push({ziel:'fragen/vorstellungen',titel:'Alle Vorstellungen'})
  links.push(...neu.slice(0,12))
  if (neu.length>12) links.push({ziel:'mitglieder',titel:'Alle Mitglieder'})
  return {rubrik:'Lernt euch kennen',links,gesamt:rows[0].gesamt,beitritte:rows.filter(k=>k.neu).length,
    vorgestellt:vorgestellt.length}
}

const neuerungen=versionsbeitraege().filter(e=>e.tag && e.kurz)
  .map(({tag,kurz})=>({zeit:Date.parse(tag+'T12:00:00Z'),titel:kurz,ziel:'neuigkeiten'}))

// Für den Wochenbrief gilt die redaktionelle Auswahl der Updates-Seite.
// Eine öffentliche Vorschau ist noch keine veröffentlichte Version.
const verbesserungen=oeffentlicheUpdates().versionen.filter(v=>v.tag && !v.vorschau)
  .map(v=>({zeit:Date.parse(v.tag+'T12:00:00Z'),
    punkte:v.auswahl.map(symbol=>v.eintraege.find(e=>e.symbol===symbol)?.text).filter(Boolean)}))

export async function morgenueberblick(pool,jetzt=new Date()) {
  const {tag,bis}=await zeitraum(pool,jetzt)
  const {erweitert}=await abschnitte(pool,tag,bis,false,true)
  return {von:tag,bis,zeitzone:'Europe/Berlin',abschnitte:erweitert}
}

// Vor der Einführung von v0.2 gab es keine Rückblicke. Auch der erste
// Wochenbrief soll nur Aktivitäten ab dem ersten unterstützten Tag enthalten.
const ersterTag=new Date('2026-12-23T00:00:00+01:00')

export async function rueckblickPlanen(pool,versand,jetzt=new Date(),ab=ersterTag) {
  if (!versand.produktiv?.()) return 0
  const zeiten=await zeitraum(pool,jetzt)
  if (!zeiten.faellig || zeiten.bis<=ab) return 0
  return transaktion(pool,async db=>{
    // Der eindeutige Index schützt nur je Mailart. Parallele Dienste müssen
    // deshalb die Auswahl und das Eintragen beider Rückblicke gemeinsam sperren.
    await db.query('SELECT pg_advisory_xact_lock(8746555)')
    return rueckblickeEintragen(db,versand,zeiten,ab)
  })
}

async function rueckblickeEintragen(db,versand,zeiten,ab) {
  let anzahl=0
  // Montags zuerst den Wochenbrief planen. Er enthält auch den Sonntag und ersetzt
  // den Tagesrückblick, damit pro Morgen höchstens eine Übersicht ankommt.
  for (const [wahl,art] of [['woche','wochenrueckblick'],['tag','tagesrueckblick']]) {
    if (!zeiten[wahl]) continue
    const von=zeiten[wahl]<ab?ab:zeiten[wahl]
    const {rows}=await db.query(`${empfaenger}
      AND NOT EXISTS (SELECT 1 FROM mitte.hinweis h WHERE h.konto=k.id
        AND h.art IN ('tagesrueckblick','wochenrueckblick') AND h.zeit=$2)`,
      [wahl,zeiten.bis])
    const empfang=rows.filter(k=>versand.erlaubt(k.mail))
    if (!empfang.length) continue
    const {allgemein,woche,erweitert}=await abschnitte(db,von,zeiten.bis,wahl==='woche',wahl==='tag' && empfang.some(k=>k.erweitert))
    // Der Inhalt des Wochenbriefs ist unabhängig von der Wahl des Tagesrückblicks.
    const varianten=wahl==='tag'
      ? [[allgemein,k=>!k.erweitert],[erweitert,k=>k.erweitert]]
      : [[woche,()=>true]]
    for (const [inhalt,auswahl] of varianten) {
      const ids=empfang.filter(auswahl).map(k=>k.id)
      if (!ids.length || !inhalt.length) continue
      const {rowCount}=await db.query(`INSERT INTO mitte.hinweis(konto,art,ziel,zeit,status,kontext)
        SELECT id,$2,'',$3,'offen',$4 FROM unnest($1::int[]) AS id ON CONFLICT DO NOTHING`,
        [ids,art,zeiten.bis,{abschnitte:inhalt,erweitert:inhalt===erweitert}])
      anzahl+=rowCount
    }
  }
  return anzahl
}

// Ein einzelner interner Vorschauauftrag nimmt nur die bisherige Woche auf.
// Er ruft keine Sammelplanung auf und hat einen eigenen Zeitpunkt.
async function wochenvorschau(pool,bis) {
  const {rows:[{montag}]}=await pool.query(`SELECT date_trunc('week',$1::timestamptz,'Europe/Berlin') AS montag`,[bis])
  const {woche}=await abschnitte(pool,montag<ersterTag?ersterTag:montag,bis,true)
  return woche
}

async function mitProfilen(pool,abschnitte,portraet) {
  const gruppe=abschnitte.find(a=>a.vorgestellt!==undefined)
  if (!gruppe) return abschnitte
  const ids=gruppe.links.filter(l=>l.konto).map(l=>l.konto)
  const {rows}=await pool.query(`SELECT k.id,k.name,b.pfad FROM mitte.konto k
    LEFT JOIN mitte.eintrag p ON p.bereich='profil' AND p.autor=k.id
    LEFT JOIN mitte.bild b ON b.bereich=p.bereich AND b.eintrag=p.id AND b.id=p.inhalt->>'foto'
    WHERE k.aktiv AND k.uid IS NOT NULL AND k.id=ANY($1::int[])`,[ids])
  const personen=new Map(rows.map(p=>[p.id,p]))
  const links=[]
  const stand={...gruppe,links}
  for (const link of gruppe.links) {
    if (!link.konto) { links.push(link); continue }
    const person=personen.get(link.konto)
    if (!person) {
      stand.gesamt--
      if (link.neu) stand.beitritte--
      if (link.ziel.startsWith('frage/')) stand.vorgestellt--
      continue
    }
    const foto=link.ziel.startsWith('frage/') && person.pfad?await portraet?.(person.pfad):undefined
    links.push({...link,titel:person.name,foto})
  }
  const andere=abschnitte.filter(a=>a!==gruppe)
  if (!links.length) return andere
  return [stand,...andere]
}

export async function rueckblickZustellen(pool,versand,ursprung,h,portraet) {
  const wochenbrief=h.art==='wochenrueckblick'
  const {rows:[konto]}=await pool.query(`${empfaenger} AND k.id=$2 AND k.mail=$3`,
    [wochenbrief?'woche':'tag',h.konto,h.mail])
  if (!konto || !h.kontext || !versand.produktiv?.()) return 'gesperrt'
  if (h.kontext.erweitert && !konto.erweitert) return 'gesperrt'
  const vorschau=h.kontext.wochenvorschau===true
  if (vorschau && (!wochenbrief || !konto.verwaltung || h.versuche!==1)) return 'gesperrt'
  let inhalt=vorschau?await wochenvorschau(pool,h.zeit):h.kontext.abschnitte
  if (!inhalt?.length) return 'gesperrt'
  if (wochenbrief) inhalt=await mitProfilen(pool,inhalt,portraet)
  if (!inhalt.length) return 'gesperrt'
  const brief=rueckblickmail(ursprung,wochenbrief,konto.name,inhalt)
  await versand.senden(h.mail,(vorschau?'[Vorschau] ':'')+brief.titel,brief.text,brief.html,{hinweis:true,fotos:brief.fotos})
  return 'versandt'
}

export function rueckblickStarten(pool,versand,postausgang) {
  let lauf
  function pruefen() {
    lauf??=rueckblickPlanen(pool,versand).then(neu=>{if (neu) return postausgang()})
      .catch(()=>console.error('Rückblicke konnten nicht erstellt werden.'))
      .finally(()=>{lauf=null})
  }
  pruefen()
  // Zur vollen und halben Stunde prüfen. Auch nach einem Neustart um 07:59
  // beginnt die Planung um 08:00 Uhr Berliner Zeit.
  const takt=30*60*1000
  let timer
  function planen() {
    timer=setTimeout(()=>{pruefen(); planen()},takt-Date.now()%takt)
    timer.unref()
  }
  planen()
  return async()=>{clearTimeout(timer); await lauf}
}
