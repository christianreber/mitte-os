import { randomUUID } from 'node:crypto'
import { terminAendern } from '../api/termine.mjs'
import Markdown from '../web/markdown-it/markdown-it.umd.min.js'
import { namenAufloesen, sitzungPruefen, transaktion } from './daten.mjs'
import { pruefe } from './regeln.mjs'
import { planeTerminpost } from './terminpost.mjs'
import { botBereit } from './bots.mjs'
import { ehemalig, sperren } from './zugang.mjs'

// Die Kontonummer bleibt für Beiträge und Abstimmungen bestehen. Statt der Adresse steht ein
// Vermerk ohne @, der nie eine gültige Adresse sein kann. „offen“ gilt, bis auch Profilfoto
// und Anmeldung bei Supabase entfernt sind.
const offen=id=>'loeschung-offen:'+id
const fertig=id=>'geloescht:'+id

// Ein Verweis wie [@Kim](/os/mitglieder/1) enthält neben der Kennung auch den damaligen Namen.
function verweiseErsetzen(wert,muster,ersatz) {
  if (typeof wert==='string') return wert.replace(muster,ersatz)
  if (Array.isArray(wert)) return wert.map(w=>verweiseErsetzen(w,muster,ersatz))
  if (wert && typeof wert==='object') {
    return Object.fromEntries(Object.entries(wert).map(([k,w])=>[k,verweiseErsetzen(w,muster,ersatz)]))
  }
  return wert
}

const markdown=Markdown({html:false})

// zitieren.js verlinkt den Startbeitrag oder einen früheren Kommentar derselben Diskussion.
// Nur die automatisch gebildete Namenszeile ersetzen, nie den Wortlaut oder Codebeispiele.
function zitateAnonymisieren(frage,bezuege,id,neu) {
  const quellen=new Map()
  function quelle({person},nummer) {
    if (bezuege?.[person]!==id) return
    const ziel='/os/frage/'+frage.id+(nummer?'?kommentar='+nummer:'')
    const name=person.replace(/[\[\]\\]/g,'\\$&')
    quellen.set(`> [${name}](${ziel})`,`> [${neu}](${ziel})`)
  }
  quelle(frage,0)
  for (const [i,b] of frage.beitraege.entries()) {
    if (quellen.size && b.inhalt.includes('](/os/frage/')) {
      const zeilen=b.inhalt.split(/(\r\n?|\n)/)
      for (const block of markdown.parse(b.inhalt,{})) {
        if (block.type!=='blockquote_open' || block.level!==0) continue
        const n=2*block.map[0] // Die Zeilenumbrüche bleiben zwischen den Zeilen erhalten.
        const ersatz=quellen.get(zeilen[n])
        if (ersatz && zeilen[n+2]?.startsWith('> ')) zeilen[n]=ersatz
      }
      b.inhalt=zeilen.join('')
    }
    quelle(b,i+1)
  }
}

async function beitraegeAnonymisieren(db,id) {
  const {rows:konten}=await db.query('SELECT id,name FROM mitte.konto WHERE uid IS NOT NULL')
  const namen=new Map(konten.map(k=>[k.id,k.name]))
  const neu=namen.get(id)
  const muster=new RegExp(String.raw`\[@(?:\\.|[^\]\\])*\]\(/os/mitglieder/${id}\)`,'g')
  const {rows}=await db.query(`SELECT bereich,id,inhalt,zusatz,gegenstimmen,bezuege FROM mitte.eintrag
    WHERE bereich<>'profil' AND (EXISTS (SELECT 1 FROM jsonb_each(bezuege) b WHERE b.value=to_jsonb($1::int))
      OR position($2 in inhalt::text)>0)`,[id,'](/os/mitglieder/'+id+')'])
  // Alle Namen stammen gleich aus der aktuellen Zuordnung. Die Datenbank ersetzt damit auch frühere Bezüge.
  await db.query("SET LOCAL mitte.aktuelle_namen='ja'")
  for (const e of rows) {
    if (e.bereich==='fragen') zitateAnonymisieren(e.inhalt,e.bezuege,id,neu)
    const inhalt=verweiseErsetzen(namenAufloesen(e.inhalt,e.bezuege,namen),muster,`[@${neu}](/os/mitglieder/${id})`)
    const {zusatz,gegenstimmen}=e
    if (zusatz?.hilfe) namenAufloesen(zusatz,e.bezuege,namen)
    for (const nr in gegenstimmen) gegenstimmen[nr]=namenAufloesen({ablehnung:gegenstimmen[nr]},e.bezuege,namen).ablehnung
    // Ein Team braucht mindestens ein Mitglied. Nur dann bleibt der Platz ohne Namen stehen.
    if (e.bereich==='teams' && inhalt.mitglieder.length>1) inhalt.mitglieder=inhalt.mitglieder.filter(n=>n!==neu)
    await db.query('UPDATE mitte.eintrag SET inhalt=$3,zusatz=$4,gegenstimmen=$5,fassung=fassung+1 WHERE bereich=$1 AND id=$2',
      [e.bereich,e.id,inhalt,zusatz,gegenstimmen])
  }
}

// Erweiterung 009 wird unabhängig von der Kontolöschung freigegeben.
// Die Kontosperre verhindert im selben Zeitraum einen neuen Aufnahmestart.
async function aufnahmenPruefen(db,id,bestaetigt) {
  const {rows:[{vorhanden}]}=await db.query("SELECT to_regclass('mitte.aufnahme') IS NOT NULL AS vorhanden")
  if (!vorhanden) return
  // Auch eine andere Person kann das letzte Löschrecht haben, etwa nach
  // einer Sperre des Kontos, das die Aufnahme gestartet hat.
  const allein=`$1=ANY(a.beteiligte) AND NOT EXISTS (
    SELECT 1 FROM mitte.konto k WHERE k.id=ANY(a.beteiligte)
      AND k.id<>$1 AND k.aktiv AND k.uid IS NOT NULL)`
  const aktiv=await db.query(`SELECT 1 FROM mitte.aufnahme a
    WHERE a.status IN ('startet','laeuft','stoppt') AND (a.von=$1 OR (${allein})) FOR UPDATE`,[id])
  pruefe(!aktiv.rowCount,423)
  // Das letzte Mitglied mit Löschrecht entscheidet selbst. Ohne Bestätigung
  // wird die ganze Transaktion einschließlich dieser Vormerkung zurückgerollt.
  const letzte=await db.query(`UPDATE mitte.aufnahme a SET status='geloescht'
    WHERE a.status='fertig' AND ${allein}`,[id])
  pruefe(!letzte.rowCount || bestaetigt===true,428)
}

// Vergangene Termine bleiben unverändert. Eigene kommende werden abgesagt, aus anderen scheidet das Mitglied aus.
async function termineVerlassen(db,id) {
  const geaendert=[]
  const jetzt=Date.now()
  const {rows}=await db.query("SELECT id,inhalt FROM mitte.termin WHERE inhalt->'kreis' @> to_jsonb($1::int) FOR UPDATE",[id])
  for (const {id:nr,inhalt:t} of rows) {
    if (t.abgesagt || (t.zeit?t.zeit+t.dauer*60000:t.zeiten.at(-1))<=jetzt) continue
    let neu
    if (t.von===id) {
      neu=terminAendern(t,{aktion:'absagen',version:t.version},id,jetzt)
      // Nur wer schon eine Kalendereinladung per E-Mail erhalten hat, bekommt auch die Absage.
      planeTerminpost(neu,!!t.kalenderstand,t)
    } else {
      neu={...t,version:t.version+1,kreis:t.kreis.filter(k=>k!==id)}
      for (const feld of ['antworten','teilnahmen','einladungen']) {
        if (t[feld]) neu[feld]=Object.fromEntries(Object.entries(t[feld]).filter(([k])=>Number(k)!==id))
      }
    }
    await db.query('UPDATE mitte.termin SET inhalt=$2 WHERE id=$1',[nr,neu])
    geaendert.push([t,neu])
  }
  return geaendert
}

export function kontoloeschung(pool,anbieter,speicher) {
  // Fremde Dienste erst nach dem Speichern. Nach einer Störung holt der Betrieb diesen Teil nach.
  async function aufraeumen({id,uid}) {
    const {rows}=await pool.query(`SELECT b.pfad FROM mitte.bild b JOIN mitte.eintrag e ON e.bereich=b.bereich AND e.id=b.eintrag
      WHERE e.bereich='profil' AND e.autor=$1`,[id])
    for (const {pfad} of rows) await speicher.entfernen(pfad)
    await anbieter.entfernen(uid)
    await pool.query('UPDATE mitte.konto SET mail=$2,uid=$3 WHERE id=$1 AND mail=$4',[id,fertig(id),randomUUID(),offen(id)])
  }
  async function loeschen(profil,aufnahmenLoeschen=false) {
    // Verwaltungsrechte vergibt nur der Betrieb. Ohne die eingetragene Verwaltung startet der Dienst nicht.
    pruefe(!profil.verwaltung && !profil.freigabe,403)
    const {id}=profil
    const {uid,termine}=await transaktion(pool,async db=>{
      await db.query('SELECT version FROM mitte.stand FOR UPDATE')
      await sitzungPruefen(db,profil)
      const {rows:[k]}=await db.query('SELECT uid,mail FROM mitte.konto WHERE id=$1 FOR UPDATE',[id])
      await aufnahmenPruefen(db,id,aufnahmenLoeschen)
      await sperren(db,id,false)
      if ((await db.query("SELECT to_regclass('mitte.mobil_vorgang') AS t")).rows[0].t) {
        await db.query('DELETE FROM mitte.mobil_vorgang WHERE konto=$1',[id])
      }
      // Das Gespräch nimmt danach keine Nachrichten mehr an. Zuordnung und Links zu Devin entfallen.
      if (await botBereit(db)) await db.query('DELETE FROM mitte.bot_sitzung WHERE kreis @> ARRAY[$1::int]',[id])
      await db.query('DELETE FROM mitte.rueckweg WHERE konto=$1',[id])
      await db.query('DELETE FROM mitte.linkcode WHERE mail=$1',[k.mail])
      // Verlauf und Antwortwege der eigenen Bewerbung entfernt die Datenbank mit.
      await db.query('DELETE FROM mitte.bewerbung WHERE konto=$1 OR mail=$2',[id,k.mail])
      await db.query('UPDATE mitte.hinweis SET kontext=NULL WHERE konto=$1',[id])
      await db.query("DELETE FROM mitte.meldung WHERE bereich='profil' AND autor=$1",[id])
      await db.query("UPDATE mitte.eintrag SET inhalt='{}',fassung=fassung+1 WHERE bereich='profil' AND autor=$1",[id])
      await db.query(`UPDATE mitte.konto SET name=$2,mail=$3,ort='',persoenlich='{}',beitragskonto=NULL,beigetreten=NULL,teilnahme=NULL WHERE id=$1`,
        [id,ehemalig+' '+id,offen(id)])
      await beitraegeAnonymisieren(db,id)
      const termine=await termineVerlassen(db,id)
      await db.query("INSERT INTO mitte.protokoll(konto,aktion,ziel) VALUES($1,'konto-geloescht',$2)",[id,String(id)])
      await db.query('UPDATE mitte.stand SET version=version+1')
      return {uid:k.uid,termine}
    })
    await aufraeumen({id,uid}).catch(()=>console.warn('Löschung eines Kontos noch unvollständig. Der nächste Lauf holt den Rest nach.'))
    return termine
  }
  async function nachholen() {
    const {rows}=await pool.query("SELECT id,uid FROM mitte.konto WHERE mail='loeschung-offen:'||id")
    for (const k of rows) {
      await aufraeumen(k).catch(()=>console.error('Löschung eines Kontos weiterhin unvollständig.',k.id))
    }
  }
  return {loeschen,nachholen}
}

export function loeschlauf(pool,anbieter,speicher) {
  const {nachholen}=kontoloeschung(pool,anbieter,speicher)
  const pruefen=()=>nachholen().catch(()=>console.error('Offene Kontolöschungen konnten nicht geprüft werden.'))
  void pruefen()
  const timer=setInterval(pruefen,60*60*1000)
  timer.unref()
  return ()=>clearInterval(timer)
}
