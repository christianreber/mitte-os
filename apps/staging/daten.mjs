import { isDeepStrictEqual as gleich } from 'node:util'
import { zugangPruefen } from './einwilligung.mjs'
import { auswerten } from '../api/umfragen.mjs'
import { diskussionPlanen, hinweisPlanen } from './versandplan.mjs'
import { bisherigeZeiten, zeitVergeben } from './zeitangaben.mjs'
import { bereinigen } from './bildschutz.mjs'
import { freigeben } from './virenpruefung.mjs'
import { anpassen, persoenlicherBefehl, sofortmail } from '../api/persoenlich.mjs'
import nachrichtenregeln from '../web/lesestand.js'
import loeschungen from '../web/geloescht.js'
import { randomUUID } from 'node:crypto'
import { verpassterAnruf } from '../api/nachrichten.mjs'
import { profilPasst } from '../api/profil.mjs'
import { kontaktErgaenzen } from '../api/kontakt.mjs'
import { formatPasst, medienart } from '../api/medien.mjs'
import { benachrichtigungen, betreff } from '../api/benachrichtigungen.mjs'
import { botsAnstossen, botsInDiskussion, botsitzungenLesen, keinBot } from './bots.mjs'
import { karmaErgaenzen } from './karma.mjs'
import { bereiche, paket, pruefe, validieren } from './regeln.mjs'

export async function transaktion(pool,arbeit) {
  const db=await pool.connect()
  try {
    await db.query('BEGIN')
    const ergebnis=await arbeit(db)
    await db.query('COMMIT')
    return ergebnis
  } catch (fehler) {
    await db.query('ROLLBACK')
    throw fehler
  } finally { db.release() }
}

const sichtbar='(empfang IS NULL OR autor=$1 OR empfang=$1 OR $1=ANY(weitere))'
// Beide Dienste teilen die Datenbank. Die ältere Version akzeptiert in „inhalt“
// nur bekannte Felder. Beiträge können ergänzt, aber nicht umsortiert werden.
function aufteilen(e) {
  const {hilfe,vorstellung,umfrage,anruf,bot,...inhalt}=e
  const zusatz={}
  const gegenstimmen={}
  if (e.beitraege) {
    if (e.bearbeitet) zusatz.startBearbeitet=true
    delete inhalt.bearbeitet
    // Auch eine leere Liste wäre für die ältere Version ein unbekanntes Feld.
    if (e.ablehnung?.length) gegenstimmen[0]=e.ablehnung
    delete inhalt.ablehnung
  }
  if (hilfe) zusatz.hilfe=hilfe
  if (vorstellung) zusatz.vorstellung=true
  if (anruf) zusatz.anruf=anruf
  if (bot) zusatz.bot=bot
  const feld=e.beitraege?'beitraege':'kommentare'
  if (e[feld]?.some(k=>k.bearbeitet || k.antwortAuf || k.ablehnung || k.umfrage || k.geloescht)) {
    inhalt[feld]=e[feld].map(({bearbeitet,antwortAuf,ablehnung,umfrage,geloescht,...k},i)=>{
      if (bearbeitet) (zusatz.bearbeitet??=[]).push(i)
      if (antwortAuf) (zusatz.antworten??=[]).push([i,antwortAuf])
      if (ablehnung?.length) gegenstimmen[i+1]=ablehnung
      return k
    })
  }
  return {inhalt,zusatz:Object.keys(zusatz).length?zusatz:null,
    gegenstimmen:Object.keys(gegenstimmen).length?gegenstimmen:null}
}

function ergaenzen(inhalt,zusatz,gegenstimmen,geloescht) {
  if (gegenstimmen) for (const [nr,namen] of Object.entries(gegenstimmen)) {
    const beitrag=nr==='0'?inhalt:inhalt.beitraege[Number(nr)-1]
    beitrag.ablehnung=namen
  }
  const beitraege=inhalt.beitraege??inhalt.kommentare
  if (zusatz?.hilfe) inhalt.hilfe=zusatz.hilfe
  if (zusatz?.vorstellung) inhalt.vorstellung=true
  if (zusatz?.anruf) inhalt.anruf=zusatz.anruf
  if (zusatz?.bot) inhalt.bot=zusatz.bot
  if (zusatz?.startBearbeitet) inhalt.bearbeitet=true
  for (const i of zusatz?.bearbeitet??[]) beitraege[i].bearbeitet=true
  for (const [i,nummer] of zusatz?.antworten??[]) inhalt.beitraege[i].antwortAuf=nummer
  // Auch was die bisherige Version danach an einem gelöschten Kommentar ändert, bleibt ausgeblendet.
  for (const nr of geloescht??[]) beitraege[nr-1]=loeschungen.leeren(beitraege[nr-1])
  return inhalt
}

// Die Oberfläche erhält weiter Namen. Freitext, Titel und URLs nie ersetzen.
export function namenAufloesen(e,bezuege,namen) {
  if (!bezuege) return e
  const name=n=>Object.hasOwn(bezuege,n)?namen.get(bezuege[n])??n:n
  for (const feld of ['person','erstelltVon','von','an','mitglieder','gelesen','zustimmung','ablehnung']) {
    if (Array.isArray(e[feld])) e[feld]=e[feld].map(name)
    else if (typeof e[feld]==='string') e[feld]=name(e[feld])
  }
  if (e.hilfe) e.hilfe.kontakt=name(e.hilfe.kontakt)
  for (const feld of ['beitraege','kommentare','fassungen','verlauf']) {
    for (const b of e[feld]||[]) namenAufloesen(b,bezuege,namen)
  }
  return e
}

const mitNachrichten=profil=>!profil.freigabe || profil.rechte.includes('mitte.nachrichten')

async function datenLesen(db,profil,auswahl) {
  const {rows:personen}=await db.query(`SELECT k.id AS konto,k.name,k.ort,k.verwaltung,k.beitragskonto,to_jsonb(k)->>'bot' AS bot,
    CASE WHEN k.aktiv THEN 'aktiv' END AS status,
    p.inhalt->>'foto' AS foto,p.inhalt->>'beitrag' AS beitrag,NULLIF(p.inhalt->'kontakt','{}') AS kontakt FROM mitte.konto k
    LEFT JOIN mitte.eintrag p ON k.aktiv AND p.bereich='profil' AND p.autor=k.id
    WHERE k.uid IS NOT NULL ORDER BY k.id`)
  // Auch frühere Mitglieder können Beiträge verfasst haben. Ihre Namen lösen
  // nur bestehende Bezüge auf. Die Mitgliederliste enthält nur aktive Konten.
  const namen=new Map(personen.map(k=>[k.konto,k.name]))
  const konten=personen.filter(k=>k.status==='aktiv')
  pruefe(konten.some(k=>k.konto===profil.id),401)
  for (const konto of konten) for (const feld of ['kontakt','bot']) if (!konto[feld]) delete konto[feld]
  await karmaErgaenzen(db,konten)
  const daten={fassung:1,konten}
  const fassungen={}
  const eigeneProjekte=[]
  for (const bereich of bereiche) daten[bereich]=[]
  const {rows}=await db.query(`SELECT bereich,inhalt,zusatz,gegenstimmen,fassung,autor=$1 AS eigen,to_jsonb(e)->'bezuege' AS bezuege,
    to_jsonb(e)#>'{umfrage,vorgabe}' AS vorgabe,to_jsonb(e)#>'{umfrage,antworten}' AS antworten,
    to_jsonb(e)->'geloescht' AS geloescht
    FROM mitte.eintrag e WHERE bereich<>'profil'
    AND ($2 OR bereich<>'nachrichten') AND ${sichtbar}
    AND ($3::text[] IS NULL OR bereich=ANY($3)) AND ($4::uuid IS NULL OR id=$4)
    ORDER BY erstellt`,[profil.id,mitNachrichten(profil),auswahl?.bereiche,auswahl?.id])
  for (const {bereich,inhalt,zusatz,gegenstimmen,fassung,eigen,bezuege,vorgabe,antworten,geloescht} of rows) {
    if (vorgabe) inhalt.umfrage=vorgabe
    for (const [nr,u] of Object.entries(antworten??{})) (inhalt.beitraege??inhalt.kommentare)[nr-1].umfrage=u
    if (bereich==='projekte' && eigen) eigeneProjekte.push(inhalt.id)
    daten[bereich].push(namenAufloesen(ergaenzen(inhalt,zusatz,gegenstimmen,geloescht),bezuege,namen))
    fassungen[bereich+'/'+inhalt.id]=fassung
  }
  daten.aufgaben.reverse()
  daten.projekte.reverse()
  return {daten,fassungen,eigeneProjekte,botnamen:personen.filter(k=>k.bot).map(k=>k.name)}
}

// Kein kompletter Arbeitsbereich für ein ausgeblendetes Desktop-Fenster.
async function posteingangLesen(db,profil,version) {
  const {rows:personen}=await db.query(`SELECT id,name,aktiv FROM mitte.konto
    WHERE uid IS NOT NULL ORDER BY id`)
  const konten=personen.filter(k=>k.aktiv)
  const konto=konten.find(k=>k.id===profil.id)
  pruefe(konto,401)
  const {rows:[{persoenlich}]}=await db.query('SELECT persoenlich FROM mitte.konto WHERE id=$1',[profil.id])
  const {rows}=await db.query(`SELECT inhalt->>'id' AS id, inhalt->>'von' AS von,
    inhalt->'an' AS an, inhalt->'gelesen' AS gelesen,zusatz->>'bot' AS bot,to_jsonb(e)->'bezuege' AS bezuege FROM mitte.eintrag e
    WHERE bereich='nachrichten' AND $2 AND ${sichtbar} ORDER BY erstellt`,[profil.id,mitNachrichten(profil)])
  const namen=new Map(personen.map(k=>[k.id,k.name]))
  for (const m of rows) namenAufloesen(m,m.bezuege,namen)
  const {rows:hinweise}=await db.query(`SELECT id,art,ziel FROM mitte.hinweis WHERE konto=$1
    AND art NOT IN ('direkt','tagesrueckblick','wochenrueckblick') ORDER BY id DESC LIMIT 100`,[profil.id])
  return nachrichtenregeln.posteingang({...konto,persoenlich:persoenlich||{}},rows,konten.map(k=>k.name),version,hinweise)
}

export async function laden(pool,profil,seit,versand,nurPost=false,live=false,auswahl) {
  // Die Sitzungsprüfung liest die Versionsnummer bereits mit.
  if (seit!==null && String(profil.version)===seit) return null
  return transaktion(pool,async db=>{
    await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY')
    const {version}=(await db.query('SELECT version FROM mitte.stand')).rows[0]
    if (String(version)===seit) return null
    if (nurPost) return posteingangLesen(db,profil,version)
    const {daten,fassungen,eigeneProjekte,botnamen}=await datenLesen(db,profil,auswahl)
    // Direktnachrichten erscheinen in den fünf letzten Meldungen im Konto.
    // Sie verdrängen keinen Eintrag aus dem Posteingang auf der Startseite.
    const {rows}=await db.query(`
      (SELECT id,art,ziel,zeit FROM mitte.hinweis WHERE konto=$1
        AND art NOT IN ('direkt','tagesrueckblick','wochenrueckblick') ORDER BY id DESC LIMIT 100)
      UNION ALL
      (SELECT id,art,ziel,zeit FROM mitte.hinweis WHERE konto=$1 AND $2 AND art='direkt' ORDER BY id DESC LIMIT 5)
      ORDER BY id DESC`,[profil.id,mitNachrichten(profil)])
    const hinweise=rows.map(({id,art,ziel,zeit})=>({id,art,ziel,zeit:zeit.getTime(),betreff:betreff[art]}))
    const {id,name,mail,verwaltung}=profil
    const {rows:[konto]}=await db.query("SELECT mailvorschau,persoenlich,to_regclass('mitte.meldung') AS bereit FROM mitte.konto WHERE id=$1",[id])
    const schutz={}
    // Auch Beiträge eines gesperrten Bots bleiben als solche erkennbar.
    if (botnamen.length) schutz.botnamen=botnamen
    // Links zu Devin bleiben in der Oberfläche. KI-Apps erhalten dafür keine zusätzlichen Rechte.
    if (!profil.freigabe) schutz.botsitzungen=await botsitzungenLesen(db,id)
    if (konto.bereit && !profil.freigabe) {
      // Keine Meldetexte oder fremden privaten Ziele im Arbeitsbereich.
      const {rows:faelle}=await db.query(`SELECT m.bereich,m.eintrag,m.nr,m.verdeckt,m.gemeldet,m.von=$1 AS eigen,
          CASE WHEN $2 AND m.von IS DISTINCT FROM $1 AND m.autor IS DISTINCT FROM $1 THEN m.id END AS fall
        FROM mitte.meldung m JOIN mitte.eintrag e ON e.id=m.eintrag AND e.bereich=m.bereich
        WHERE m.stand='offen' AND (m.verdeckt OR $2) AND (e.empfang IS NULL OR e.autor=$1 OR e.empfang=$1 OR $1=ANY(e.weitere))`,[id,verwaltung])
      const {rows:profile}=await db.query(`SELECT p.autor,p.id,p.fassung FROM mitte.eintrag p
        JOIN mitte.konto k ON k.id=p.autor AND k.aktiv AND k.uid IS NOT NULL
        WHERE p.bereich='profil' AND p.autor<>$1`,[id])
      schutz.meldeprofile=Object.fromEntries(profile.map(p=>[p.autor,[p.id,p.fassung]]))
      const stelle=m=>m.bereich+'/'+m.eintrag+'/'+m.nr
      schutz.meldeinfos=Object.fromEntries(faelle.filter(m=>m.verdeckt).map(m=>[stelle(m),{zeit:m.gemeldet,eigen:m.eigen}]))
      schutz.sperren=Object.keys(schutz.meldeinfos)
      if (verwaltung) {
        // Kein Name oder Original im normalen Datenabgleich. Private Gespräche haben kein Sprungziel.
        schutz.pruefstellen=faelle.filter(m=>m.fall && (['fragen','aufgaben','feedback'].includes(m.bereich) && m.nr>=0 ||
          m.bereich==='dokumente')).map(({fall,bereich,eintrag,nr})=>({id:fall,bereich,eintrag,nr}))
        schutz.offeneMeldungen=(await db.query(`SELECT count(*)::int AS zahl FROM mitte.meldung m
          WHERE stand='offen' AND (m.bereich NOT IN ('termine','aufnahmen') OR EXISTS (
            SELECT 1 FROM mitte.termin t WHERE coalesce((t.inhalt->>'live')::boolean,false)=$1 AND
              (t.id=m.eintrag OR EXISTS (SELECT 1 FROM mitte.aufnahme a WHERE a.termin=t.id AND a.id=m.eintrag))))`,[live])).rows[0].zahl
        schutz.widerrufe=(await db.query(`SELECT id,name,teilnahme->>'offen' AS zeit FROM mitte.konto
          WHERE teilnahme ? 'offen' ORDER BY id`)).rows
      }
    }
    return {daten,fassungen,version,profil:{id,name,mail,verwaltung,...schutz,eigeneProjekte,staging:true,persoenlich:konto.persoenlich||{},mailvorschau:konto.mailvorschau!==false,produktiverVersand:versand.produktiv?.()||false,versand:versand.erlaubt(mail),hinweise}}
  })
}

// Nur Versionsnummern merken, nie Nachrichten oder Profile. Die aktuelle Sichtbarkeit
// und Reihenfolge bestimmt bei jedem Abgleich die Datenbank. Nach Neustart oder
// Verdrängung aus dem Speicher erhält der Browser automatisch den vollständigen Stand.
export function abgleichErstellen() {
  const index=new Map()
  let anzahl=0
  return (stand,seit)=>{
    const schluessel=version=>stand.profil.id+'/'+version
    const basis=index.get(schluessel(seit))
    if (basis) {
      stand.basis=Number(seit)
      for (const bereich of bereiche) {
        stand.daten[bereich]=stand.daten[bereich].map(e=>{
          const key=bereich+'/'+e.id
          return basis[key]===stand.fassungen[key]?e.id:e
        })
      }
    }
    const key=schluessel(stand.version)
    if (index.has(key)) return
    index.set(key,stand.fassungen)
    anzahl+=Object.keys(stand.fassungen).length
    while (index.size>128 || anzahl>50000) {
      const [alt,werte]=index.entries().next().value
      anzahl-=Object.keys(werte).length
      index.delete(alt)
    }
  }
}

async function bildPruefen(bild,aenderungen) {
  const {format,id,inhalt}=bild
  const puffer=Buffer.from(inhalt,'base64')
  pruefe(puffer.length<=10*1024*1024,413)
  const art=medienart(format)
  pruefe(await formatPasst(format,puffer))
  const treffer=aenderungen.filter(a=>JSON.stringify(a.wert).includes(art+':'+id))
  pruefe(treffer.length===1)
  return {id,format,puffer:art==='bild'?await bereinigen(puffer,format):puffer,pfad:randomUUID(),bereich:treffer[0].bereich,eintrag:treffer[0].wert.id}
}

export async function bildLesen(pool,profil,id,speicher,privat=true) {
  // Nach dem Löschen eines Kommentars ist sein Anhang nur noch erreichbar, wenn ihn ein sichtbarer Eintrag verwendet.
  const {rows}=await pool.query(`SELECT b.format,b.pfad FROM mitte.bild b JOIN mitte.eintrag e
    ON e.bereich=b.bereich AND e.id=b.eintrag WHERE ${sichtbar} AND b.id=$2 AND ($3 OR e.bereich<>'nachrichten')
      AND NOT EXISTS (SELECT 1 FROM mitte.meldung m WHERE m.bereich=b.bereich AND m.eintrag=b.eintrag
        AND b.id=ANY(m.anhaenge) AND (m.stand='entfernt' OR (m.stand='offen' AND m.verdeckt)))
      AND CASE WHEN e.bereich='profil' OR position(b.id in e.inhalt::text)>0 THEN true ELSE EXISTS (
        SELECT 1 FROM mitte.eintrag q WHERE position(b.id in q.inhalt::text)>0 AND ($3 OR q.bereich<>'nachrichten')
          AND (q.empfang IS NULL OR q.autor=$1 OR q.empfang=$1 OR $1=ANY(q.weitere))) END
      AND (e.bereich<>'profil' OR (b.id=e.inhalt->>'foto' AND
        EXISTS (SELECT 1 FROM mitte.konto k WHERE k.id=e.autor AND k.aktiv)))`,[profil.id,id,privat])
  pruefe(rows.length,404)
  return {format:rows[0].format,inhalt:await speicher.lesen(rows[0].pfad)}
}

async function eintragen(db,profil,aenderung,jetzt,stand,antwort) {
  const {bereich,wert,fassung}=aenderung
  const key=bereich+'/'+wert.id
  pruefe(!Object.hasOwn(antwort.fassungen,key))
  pruefe(fassung===(stand[key]??0),409)
  const liste=jetzt[bereich]
  const i=liste.findIndex(e=>e.id===wert.id)
  const alt=liste[i]
  bisherigeZeiten(wert,alt)
  const e=validieren(bereich,wert,alt,jetzt,profil)
  // Bots nehmen keine Direktnachrichten an.
  if (bereich==='nachrichten' && !alt) pruefe(!jetzt.konten.some(k=>k.bot && k.name===e.an),403)
  // Eine verbundene KI-App darf keinen Bot beauftragen, auch nicht mit dem Recht zum Schreiben.
  if (bereich==='nachrichten' && !alt && profil.freigabe) {
    pruefe(![].concat(e.an).some(n=>jetzt.konten.some(k=>k.name===n && k.bot)),403)
  }
  if (alt) {
    // Auch ein altes Fenster oder eine KI-App darf eine laufende Prüfung nicht überschreiben.
    const {rows}=await db.query("SELECT nr FROM mitte.meldung WHERE bereich=$1 AND eintrag=$2 AND stand='offen' AND verdeckt",[bereich,e.id])
    for (const {nr} of rows) {
      if (nr>0) pruefe(gleich((alt.beitraege??alt.kommentare)[nr-1],(e.beitraege??e.kommentare)[nr-1]),409)
      if (nr<0 && bereich==='projekte') pruefe(gleich(alt.releases[-nr-1],e.releases?.[-nr-1]),409)
      if (nr===0) for (const feld of ['titel','inhalt','ziel','name','grund','umfrage','hilfe']) pruefe(gleich(alt[feld],e[feld]),409)
    }
  }
  if (bereich==='fragen' && alt && (alt.titel!==e.titel || alt.grund!==e.grund)) {
    // Bei einer Namensänderung bleibt ausschließlich das ursprüngliche Konto berechtigt.
    // Beide Dienste teilen die Datenbank. Die Frage einer Abstimmung bleibt auch in älteren Oberflächen unverändert.
    const autor=await db.query(`SELECT 1 FROM mitte.eintrag e WHERE bereich='fragen' AND id=$1
      AND autor=$2 AND to_jsonb(e)->>'umfrage' IS NULL`,[e.id,profil.id])
    pruefe(autor.rowCount===1,403)
  }
  const zeiten=zeitVergeben(e,alt)
  if (zeiten.length) (antwort.zeiten??={})[key]=zeiten
  if (bereich==='aufgaben' && !alt) {
    e.nummer=(await db.query("SELECT nextval('mitte.aufgabennummer')::integer AS nr")).rows[0].nr
    antwort.nummern[e.id]=e.nummer
  }
  if (bereich==='fragen' && e.verlauf.length>(alt?.verlauf.length||0)) {
    await db.query('INSERT INTO mitte.protokoll(konto,aktion,ziel) VALUES($1,$2,$3)',
      [profil.id,e.verlauf.at(-1).ergebnis?'Entscheidung':'Fragenstatus',e.id])
  }
  const {inhalt,zusatz,gegenstimmen}=aufteilen(e)
  if (alt) {
    liste[i]=e
    // Nur der Statuswechsel zählt für den Rückblick. Bei alten Aufgaben bleibt ein
    // unbekannter Zeitpunkt auch dann leer, wenn jemand später kommentiert.
    const abschluss=bereich==='aufgaben' && e.fertig!==alt.fertig?e.fertig:null
    await db.query(`UPDATE mitte.eintrag SET inhalt=$3,zusatz=$5,gegenstimmen=$6,fassung=fassung+1,
      erledigt_am=CASE $4::boolean WHEN true THEN now() WHEN false THEN NULL ELSE erledigt_am END
      WHERE bereich=$1 AND id=$2`,[bereich,e.id,inhalt,abschluss,zusatz,gegenstimmen])
  } else {
    liste.push(e)
    const adressen=bereich==='nachrichten'?[].concat(e.an).map(n=>jetzt.konten.find(k=>k.name===n).konto):[]
    const [an,...weitere]=adressen
    const r=await db.query(`INSERT INTO mitte.eintrag(bereich,id,autor,empfang,inhalt,fassung,erledigt_am,weitere,zusatz)
      VALUES ($1,$2,$3,$4,$5,1,CASE WHEN $6 THEN now() END,$7,$8) ON CONFLICT DO NOTHING`,
      [bereich,e.id,profil.id,an,inhalt,bereich==='aufgaben' && e.fertig,weitere.length?weitere:null,zusatz])
    pruefe(r.rowCount,409)
  }
  // Nur neue Vorgaben ergänzen. Gleichzeitige Stimmen bleiben in ihren eigenen Feldern.
  const neu={}
  if (e.umfrage && !alt?.umfrage) neu.vorgabe=e.umfrage
  const feld=bereich==='fragen'?'beitraege':'kommentare'
  const anhaenge=e[feld]??[]
  if (anhaenge.slice(alt?.[feld]?.length??0).some(k=>k.umfrage)) {
    neu.antworten={}
    anhaenge.forEach((k,i)=>{ if (k.umfrage) neu.antworten[i+1]=k.umfrage })
  }
  if (Object.keys(neu).length) await db.query(`UPDATE mitte.eintrag SET umfrage=coalesce(umfrage,'{}'::jsonb) || $3::jsonb
    WHERE bereich=$1 AND id=$2`,[bereich,e.id,neu])
  for (const [i,k] of anhaenge.entries()) {
    const vorher=alt?.[feld]?.[i]
    if (!k.geloescht || !vorher || vorher.geloescht) continue
    const nr=String(i+1)
    await db.query('UPDATE mitte.eintrag SET geloescht=array_append(geloescht,$3::int) WHERE bereich=$1 AND id=$2',[bereich,e.id,nr])
    if (vorher.umfrage) await db.query(`UPDATE mitte.eintrag SET umfrage=CASE
      WHEN umfrage ? 'vorgabe' OR (umfrage->'antworten')-$3<>'{}'::jsonb
        THEN umfrage #- ARRAY['antworten',$3] #- ARRAY['antwortstimmen',$3] END
      WHERE bereich=$1 AND id=$2`,[bereich,e.id,nr])
    // Nachvollziehbar bleibt nur, dass die Verwaltung eingegriffen hat, nicht der Inhalt.
    if (vorher.person!==profil.name) await db.query('INSERT INTO mitte.protokoll(konto,aktion,ziel) VALUES($1,$2,$3)',
      [profil.id,'Kommentar gelöscht',bereich+'/'+e.id+'?kommentar='+nr])
  }
  if (bereich==='nachrichten' && !alt && !profil.freigabe) await botsAnstossen(db,profil,e,jetzt.konten)
  // Über eine KI-App startet kein Auftrag. Schließt sie eine Diskussion ab, endet das Mitlesen trotzdem.
  if (bereich==='fragen' && (!profil.freigabe || e.verlauf.length>(alt?.verlauf.length??0))) await botsInDiskussion(db,profil,e,alt,jetzt.konten)
  antwort.fassungen[key]=fassung+1
}

async function schreibzugriff(db,profil) {
  // Erst lesen, wenn vorherige Schreibvorgänge abgeschlossen sind.
  await db.query('SELECT version FROM mitte.stand FOR UPDATE')
  await sitzungPruefen(db,profil,true)
}

// Zwischen dem Eingang einer Anfrage und dem Schreiben können Abmeldung,
// Sperre, Widerruf oder ein Wechsel der Verwaltungsrechte liegen. Die Geräte-
// und Verbindungsverwaltung braucht keine Freigabe für den Arbeitsbereich.
export async function sitzungPruefen(db,profil,arbeitsbereich=profil.eingewilligt) {
  if (profil.mobil) {
    const {zugriff,ursprung,testbetrieb}=profil.mobil
    const gueltig=await db.query(`SELECT 1 FROM mitte.mobil_geraet g
      JOIN mitte.sitzung s ON s.kennung=g.sitzung JOIN mitte.konto k ON k.id=s.konto
      WHERE k.id=$1 AND k.aktiv AND k.generation=$2 AND k.verwaltung=$3
        AND g.generation=k.generation AND g.ursprung=$4 AND g.zugriff=$5 AND s.testbetrieb=$6
        AND g.gueltig>clock_timestamp() AND s.bis>clock_timestamp() FOR SHARE OF s,g`,
      [profil.id,profil.generation,profil.verwaltung,ursprung,zugriff,testbetrieb])
    pruefe(gueltig.rowCount,401)
    return zugangPruefen(db,profil)
  }
  // Ältere App-Freigaben setzen zusätzlich eine gültige Browsersitzung voraus.
  if (profil.freigabe) {
    const konto=await db.query('SELECT 1 FROM mitte.konto WHERE id=$1 AND aktiv AND generation=$2 AND verwaltung=$3',
      [profil.id,profil.generation,profil.verwaltung])
    pruefe(konto.rowCount,401)
    const r=await db.query(`SELECT 1 FROM mitte.mcp_verbindung v WHERE id=$1 AND konto=$2 AND generation=$3
      AND (v.sitzung IS NULL OR EXISTS (SELECT 1 FROM mitte.sitzung s
        WHERE s.kennung=v.sitzung AND s.konto=v.konto AND s.bis>clock_timestamp()))
      AND gueltig>clock_timestamp() AND bis>clock_timestamp() AND rechte @> $4::text[] FOR SHARE`,
      [profil.freigabe,profil.id,profil.generation,profil.rechte])
    pruefe(r.rowCount,403)
    return zugangPruefen(db,profil)
  }
  const gueltig=await db.query(`SELECT 1 FROM mitte.konto k JOIN mitte.sitzung s ON k.id=s.konto
    WHERE k.id=$1 AND k.aktiv AND k.generation=$2 AND s.kennung=$3 AND s.bis>clock_timestamp()
      AND k.verwaltung=$4 FOR SHARE OF s`,[profil.id,profil.generation,profil.kennung,profil.verwaltung])
  pruefe(gueltig.rowCount,401)
  // Auch bei langen Anfragen zählt der Stand unmittelbar vor dem Schreiben.
  if (arbeitsbereich) await zugangPruefen(db,profil)
}

// Abstimmungen sperren nur die betroffene Diskussion und verändern weder Lesestand noch Beitragsfassung.
export function umfrageErgebnis(pool,profil,id,befehl,bereich='fragen',nr=0) {
  if (profil.freigabe) {
    pruefe(befehl===undefined && profil.rechte?.includes('mitte.umfragen'),403)
    if (bereich==='nachrichten') pruefe(mitNachrichten(profil),403)
  }
  pruefe(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id))
  return transaktion(pool,async db=>{
    const schreiben=befehl!==undefined
    const {rows:[eintrag]}=await db.query(`SELECT umfrage,inhalt->'verlauf' AS verlauf FROM mitte.eintrag
      WHERE bereich=$3 AND id=$2 AND ${sichtbar} ${schreiben?'FOR UPDATE':''}`,[profil.id,id,bereich])
    await sitzungPruefen(db,profil,true)
    const daten=eintrag?.umfrage
    const vorgabe=nr?daten?.antworten?.[nr]:daten?.vorgabe
    pruefe(vorgabe,404)
    const stimmen=nr?((daten.antwortstimmen??={})[nr]??={}):(daten.stimmen??={})
    const namen=new Map()
    if (!vorgabe.ohneNamen) {
      const konten=await db.query('SELECT id,name FROM mitte.konto WHERE aktiv AND id=ANY($1::int[])',
        [[...Object.keys(stimmen).map(Number),profil.id]])
      for (const k of konten.rows) namen.set(k.id,k.name)
    }
    const ergebnis=auswerten(vorgabe,eintrag.verlauf??[],stimmen,profil.id,befehl,namen)
    if (schreiben) await db.query('UPDATE mitte.eintrag SET umfrage=$2 WHERE bereich=$3 AND id=$1',[id,daten,bereich])
    return ergebnis
  })
}

export function persoenlichSpeichern(pool,profil,wert,vorAenderung) {
  const befehl=persoenlicherBefehl.parse(wert)
  return transaktion(pool,async db=>{
    const {rows:[konto]}=await db.query('SELECT persoenlich FROM mitte.konto WHERE id=$1 FOR UPDATE',[profil.id])
    await sitzungPruefen(db,profil,true)
    await vorAenderung?.(db)
    let frage
    if (befehl.id) {
      pruefe(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(befehl.id))
      const {rows:[f]}=await db.query("SELECT inhalt FROM mitte.eintrag WHERE bereich='fragen' AND id=$1",[befehl.id])
      frage=f?.inhalt
    }
    if (befehl.art==='gruppe') {
      const gruppe=await db.query(`SELECT 1 FROM mitte.eintrag WHERE bereich='nachrichten'
        AND id=$2 AND weitere IS NOT NULL AND ${sichtbar}`,[profil.id,befehl.start])
      pruefe(gruppe.rowCount,404)
    }
    const p=anpassen(konto.persoenlich,befehl,frage)
    if (p!==konto.persoenlich) await db.query('UPDATE mitte.konto SET persoenlich=$2 WHERE id=$1',[profil.id,p])
    // Durch FOR UPDATE erhält nur der erste Tab den Hinweis.
    if (befehl.art==='apphinweis') return {anzeigen:p!==konto.persoenlich,stand:p.stand}
    return p||{}
  })
}

export function vorschauSpeichern(pool,profil,aktiv) {
  pruefe(typeof aktiv==='boolean')
  return transaktion(pool,async db=>{
    await schreibzugriff(db,profil)
    await db.query('UPDATE mitte.konto SET mailvorschau=$2 WHERE id=$1',[profil.id,aktiv])
    await db.query('UPDATE mitte.stand SET version=version+1')
    return {aktiv}
  })
}

export async function profilSpeichern(pool,profil,aenderung,speicher) {
  const {ort,foto,beitrag}=aenderung
  if (foto) {
    foto.pfad=randomUUID()
    await speicher.schreiben(foto)
  }
  let ergebnis
  try {
    ergebnis=await transaktion(pool,async db=>{
      await schreibzugriff(db,profil)
      const {rows:[alt]}=await db.query(`SELECT k.ort,p.inhalt->>'beitrag' AS beitrag,p.inhalt->>'foto' AS foto,
        p.inhalt->'kontakt' AS kontakt,b.pfad FROM mitte.konto k
        LEFT JOIN mitte.eintrag p ON p.bereich='profil' AND p.autor=k.id
        LEFT JOIN mitte.bild b ON b.bereich='profil' AND b.eintrag=p.id AND b.id=p.inhalt->>'foto'
        WHERE k.id=$1`,[profil.id])
      pruefe(profilPasst(alt,aenderung),409)
      pruefe(!(await db.query("SELECT 1 FROM mitte.meldung WHERE bereich='profil' AND autor=$1 AND stand='offen' AND verdeckt",[profil.id])).rowCount,409)
      if (ort!==undefined) await db.query('UPDATE mitte.konto SET ort=$1 WHERE id=$2',[ort,profil.id])
      const kontakt=kontaktErgaenzen(alt.kontakt,aenderung.kontakt?.neu)
      if (foto || beitrag!==undefined || aenderung.kontakt) {
        // Ältere Konten haben unter Umständen noch keinen Profileintrag.
        const {rows:[eintrag]}=await db.query(`INSERT INTO mitte.eintrag AS p(bereich,id,autor,inhalt,fassung)
          VALUES('profil',$1,$2,$3,1) ON CONFLICT (autor) WHERE bereich='profil'
          DO UPDATE SET inhalt=p.inhalt || EXCLUDED.inhalt,fassung=p.fassung+1 RETURNING id`,
          [randomUUID(),profil.id,{foto:foto?.id,beitrag,kontakt:aenderung.kontakt && kontakt}])
        if (foto) await db.query(`INSERT INTO mitte.bild(id,bereich,eintrag,format,pfad)
          VALUES($1,'profil',$2,$3,$4)`,[foto.id,eintrag.id,foto.format,foto.pfad])
      }
      await db.query('UPDATE mitte.stand SET version=version+1')
      return {ort:ort??alt.ort,beitrag:beitrag??alt.beitrag??'',foto:foto?.id??alt.foto,kontakt,alterPfad:alt.pfad}
    })
  } catch (fehler) {
    if (foto) await speicher.entfernen(foto.pfad).catch(()=>console.warn('Neues Profilbild konnte nicht entfernt werden.'))
    throw fehler
  }
  // Erst nach dem Speichern aufräumen. Über die Bildadresse ist nur das aktuelle Foto erreichbar.
  if (foto && ergebnis.alterPfad) await speicher.entfernen(ergebnis.alterPfad).catch(()=>console.warn('Altes Profilbild konnte nicht entfernt werden.'))
  return {ort:ergebnis.ort,beitrag:ergebnis.beitrag,foto:ergebnis.foto,kontakt:ergebnis.kontakt}
}

// Erscheint wie eine Nachricht der anrufenden Person im Chat. Ohne Eintrag in
// mitte.hinweis geht dafür bewusst nie eine E-Mail hinaus, egal was eingestellt ist.
export function anrufVermerken(pool,von,an,zeit) {
  return transaktion(pool,async db=>{
    await db.query('SELECT version FROM mitte.stand FOR UPDATE')
    const {rows}=await db.query('SELECT id,name FROM mitte.konto WHERE aktiv AND uid IS NOT NULL AND id=ANY($1::int[])',[[von,an]])
    const name=nr=>rows.find(k=>k.id===nr)?.name
    // Eines der Konten kann während des Klingelns gesperrt worden sein.
    if (rows.length!==2) return
    const m=verpassterAnruf(randomUUID(),name(von),name(an),zeit)
    const {inhalt,zusatz}=aufteilen(m)
    await db.query(`INSERT INTO mitte.eintrag(bereich,id,autor,empfang,inhalt,fassung,zusatz)
      VALUES('nachrichten',$1,$2,$3,$4,1,$5)`,[m.id,von,an,inhalt,zusatz])
    await db.query('UPDATE mitte.stand SET version=version+1')
  })
}

export async function speichern(pool,profil,anfrage,speicher,versand,vorAenderung) {
  const {aenderungen,ort,bilder}=paket.parse(anfrage)
  const hochgeladen=[]
  const eingang=bilder.reduce((summe,b)=>summe+Buffer.byteLength(b.inhalt,'base64'),0)
  pruefe(eingang<=25*1024*1024,413)
  const vorbereitet=[]
  let groesse=0
  for (const bild of bilder) {
    const b=await bildPruefen(bild,aenderungen)
    groesse+=b.puffer.length
    pruefe(groesse<=25*1024*1024,413)
    vorbereitet.push(b)
  }
  if (bilder.length) await zugangPruefen(pool,profil)
  await freigeben(vorbereitet,speicher?.pruefen)
  try {
    // Beim Hochladen bleibt die Datenbank für andere Mitglieder frei.
    for (const b of vorbereitet) {
      await speicher.schreiben(b)
      hochgeladen.push(b)
    }
    return await transaktion(pool,async db=>{
      await schreibzugriff(db,profil)
      await vorAenderung?.(db)
      const {daten,fassungen,eigeneProjekte}=await datenLesen(db,profil)
      const jetzt=structuredClone(daten)
      const antwort={fassungen:{},nummern:{}}
      const bearbeiter={...profil,eigeneProjekte}
      // Nur in dieser Transaktion stammen die vollständigen Einträge aus der
      // aktuellen Zuordnung. Ältere Dienste teilen sich dieselbe Datenbank.
      if (aenderungen.some(a=>a.fassung)) await db.query("SET LOCAL mitte.aktuelle_namen='ja'")
      for (const a of aenderungen) await eintragen(db,bearbeiter,a,jetzt,fassungen,antwort)
      if (ort!==undefined) await db.query('UPDATE mitte.konto SET ort=$1 WHERE id=$2',[ort,profil.id])
      for (const b of hochgeladen) {
        await db.query('INSERT INTO mitte.bild(id,bereich,eintrag,format,pfad) VALUES($1,$2,$3,$4,$5)',
          [b.id,b.bereich,b.eintrag,b.format,b.pfad])
      }
      const {rows:empfang}=await db.query(`SELECT id,mail,persoenlich->'abos' AS abos,persoenlich->'stumm' AS stumm,COALESCE(persoenlich->'mail','{}'::jsonb) AS einstellungen
        FROM mitte.konto WHERE aktiv AND uid IS NOT NULL AND ${keinBot()}`)
      const nachId=new Map(empfang.map(k=>[k.id,k]))
      const mitglieder=daten.konten.filter(k=>!k.bot).map(k=>({...k,abos:nachId.get(k.konto)?.abos,stumm:nachId.get(k.konto)?.stumm}))
      const hinweise=benachrichtigungen(daten,jetzt,profil,mitglieder)
      if (hinweise.length) {
        const {rows:[{mitplan}]}=await db.query("SELECT to_regclass('mitte.versand_pro_stunde') IS NOT NULL AS mitplan")
        const diskussionen=new Map()
        for (const hinweis of hinweise) {
          const {konto,art,ziel,kontext}=hinweis
          const k=nachId.get(konto)
          const senden=k && versand.erlaubt(k.mail) && sofortmail(art,{mail:k.einstellungen})
          if (art!=='diskussion') {
            await hinweisPlanen(db,hinweis,senden,mitplan)
            continue
          }
          // Alle allgemeinen Hinweise zu einer Frage haben denselben Auszug.
          // Persönliche Erwähnungen sind bereits als eigenes Ereignis berücksichtigt.
          if (!diskussionen.has(ziel)) diskussionen.set(ziel,{ziel,kontext,konten:[],versand:[]})
          const gruppe=diskussionen.get(ziel)
          gruppe.konten.push(konto)
          gruppe.versand.push(!!senden && !kontext.vorstellung)
        }
        for (const gruppe of diskussionen.values()) await diskussionPlanen(db,gruppe,mitplan)
      }
      if (aenderungen.length || ort!==undefined) await db.query('UPDATE mitte.stand SET version=version+1')
      return antwort
    })
  } catch (fehler) {
    await Promise.allSettled(hochgeladen.map(b=>speicher.entfernen(b.pfad)))
    throw fehler
  }
}
