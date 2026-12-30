import {randomUUID} from 'node:crypto'
import {BotFehler,textgrenze} from '../api/devin.mjs'
import {einleitung,fortsetzung,fortsetzungDiskussion,paket} from '../api/botverlauf.mjs'
import {abgeschlossen,botAntwort} from './bots.mjs'
import {transaktion} from './daten.mjs'

const minute=60*1000
const hoechstversuche=10
const spalten=new Set(['aktiv','status','devin_session_id','session_url','links','last_event_id','lesezeichen',
  'gesendet','gesendet_teil','gesendet_am','bearbeitet','versuche','leerlauf'])

// Direkt nach einer Nachricht oft nachsehen, bei langen Arbeiten seltener.
export function abfrageabstand(ruhe) {
  return ruhe<2*minute?5:ruhe<15*minute?15:60
}
export const wiederholung=(versuch,vorgabe)=>Math.max(vorgabe??0,Math.min(300,5*2**(versuch-1)))

const hinweise={
  einrichtung:'Ich bin noch nicht eingerichtet. Es wurde nichts an Devin übertragen. Die Verwaltung kann den Zugang hinterlegen.',
  zugangFehlt:'Mein Zugang zu Devin fehlt gerade. Neue Beiträge werden nicht übertragen.',
  zugang:'Devin hat meinen Zugang abgelehnt. Bitte die Verwaltung, den Schlüssel und seine Rechte zu prüfen.',
  abgelehnt:'Devin hat die Anfrage abgelehnt. Erwähne mich noch einmal, um neu zu beginnen.',
  netz:'Devin ist seit mehreren Versuchen nicht erreichbar. Erwähne mich später noch einmal.',
  kontingent:'Das Kontingent bei Devin ist aufgebraucht. Bitte die Verwaltung, es zu prüfen.',
  fehler:'Devin hat die Sitzung mit einem Fehler beendet. Erwähne mich noch einmal, um neu zu beginnen.'
}
const beginn=(name,url,diskussion)=>`Ich arbeite daran. Bis zum Stopp gehen alle ${diskussion?'neuen Beiträge in dieser Diskussion':'Nachrichten in diesem Gespräch'} an Devin. `+
  `Mit „@${name} stopp“ beendest du das.`+(url?`\n\n[Sitzung in Devin öffnen](${url})`:'')

export function botdienst(pool,adapter,{links='https://mitte.de',takt=3000,abstand=abfrageabstand,grenze=textgrenze,schonfrist=minute}={}) {
  async function faellige() {
    const sperre=randomUUID()
    // Mehrere Instanzen übernehmen nie denselben Vorgang.
    const {rows}=await pool.query(`WITH f AS (SELECT id FROM mitte.bot_sitzung
        WHERE naechste<=now() AND (gesperrt_bis IS NULL OR gesperrt_bis<now())
        ORDER BY naechste LIMIT 5 FOR UPDATE SKIP LOCKED)
      UPDATE mitte.bot_sitzung s SET sperre=$1,gesperrt_bis=now()+interval '3 minutes'
      FROM f,mitte.konto k WHERE s.id=f.id AND k.id=s.bot
      RETURNING s.*,k.name AS botname,k.bot AS adapter`,[sperre])
    return rows
  }

  // Ein Gespräch braucht alle Beteiligten, eine Diskussion muss noch offen sein.
  async function erreichbar(db,s) {
    if (s.diskussion) {
      const {rows:[f]}=await db.query(`SELECT e.inhalt->'verlauf' AS verlauf FROM mitte.eintrag e JOIN mitte.konto k ON k.id=$2 AND k.aktiv
        WHERE e.bereich='fragen' AND e.id=$1`,[s.diskussion,s.bot])
      return !!f && !abgeschlossen(f)
    }
    const ids=[...new Set([s.bot,...s.kreis])]
    return (await db.query('SELECT 1 FROM mitte.konto WHERE id=ANY($1::int[]) AND aktiv',[ids])).rowCount===ids.length
  }

  // Beiträge, Lesezeichen und Status gehören zusammen. Nach einem Absturz erscheint so nichts doppelt.
  function festhalten(s,werte,{sekunden=null,beitraege=[],weiter=false}={}) {
    return transaktion(pool,async db=>{
      await db.query('SELECT version FROM mitte.stand FOR UPDATE')
      const {rows:[jetzt]}=await db.query('SELECT * FROM mitte.bot_sitzung WHERE id=$1 AND sperre=$2 FOR UPDATE',[s.id,s.sperre])
      if (!jetzt) return false
      if (!jetzt.aktiv) {
        // Nach einem Stopp nur den Link behalten. Der nächste Durchlauf hält die Sitzung an.
        await db.query(`UPDATE mitte.bot_sitzung SET sperre=NULL,gesperrt_bis=NULL,naechste=now(),
          devin_session_id=coalesce(devin_session_id,$2),session_url=coalesce(session_url,$3) WHERE id=$1`,
          [s.id,werte.devin_session_id??null,werte.session_url??null])
        if (werte.session_url) await db.query('UPDATE mitte.stand SET version=version+1')
        return false
      }
      const gesperrt=!await erreichbar(db,s)
      if (gesperrt) {
        werte={aktiv:false,status:'beendet'}
        beitraege=[]
      }
      let neu=0
      for (const {id,text} of beitraege) {
        const r=await db.query('INSERT INTO mitte.bot_ereignis(sitzung,ereignis) VALUES($1,$2) ON CONFLICT DO NOTHING',[s.id,id])
        if (!r.rowCount) continue
        await botAntwort(db,s.bot,s,text)
        neu++
      }
      const offen=jetzt.anstoss>(werte.bearbeitet??jetzt.bearbeitet)
      // Während des Abrufs kann eine neue Nachricht eingegangen sein. Ihr Status geht vor.
      if (offen && werte.aktiv!==false && !werte.versuche) { delete werte.status; sekunden=0 }
      const sichtbar=['status','session_url','aktiv'].some(k=>k in werte && werte[k]!==jetzt[k]) ||
        ('links' in werte && JSON.stringify(werte.links)!==JSON.stringify(jetzt.links))
      const felder=Object.keys(werte)
      if (felder.some(k=>!spalten.has(k))) throw new Error('Unbekannte Spalte.')
      const inhalt=felder.map(k=>k==='links'?JSON.stringify(werte[k]):werte[k])
      await db.query(`UPDATE mitte.bot_sitzung SET ${felder.map((k,i)=>k+'=$'+(i+3)+',').join('')}
        naechste=now()+$2*interval '1 second'${sichtbar || neu?',geaendert=now()':''},
        ${weiter?"gesperrt_bis=now()+interval '3 minutes'":'sperre=NULL,gesperrt_bis=NULL'} WHERE id=$1`,
        [s.id,gesperrt?0:werte.aktiv===false?null:sekunden,...inhalt])
      if (sichtbar || neu) await db.query('UPDATE mitte.stand SET version=version+1')
      return werte.aktiv!==false
    })
  }
  const beenden=(s,grund,status='fehler')=>festhalten(s,{aktiv:false,status},{beitraege:grund?[{id:'hinweis:'+grund,text:hinweise[grund]}]:[]})

  // Der Kreis bestimmt das Gespräch. Antworten als Gast zählen dazu, andere Gespräche nie.
  async function gespraech(s) {
    const {rows}=await pool.query(`SELECT e.id,e.erstellt,e.inhalt->>'inhalt' AS inhalt,(e.inhalt->>'zeit')::bigint AS zeit,
        e.umfrage->'vorgabe' AS umfrage,e.autor=$1 AS bot,k.name
      FROM mitte.eintrag e JOIN mitte.konto k ON k.id=e.autor
      WHERE e.bereich='nachrichten' AND e.erstellt>$3 AND (e.autor=$1 OR e.autor=ANY($2::int[]))
        AND (SELECT array_agg(DISTINCT x ORDER BY x) FROM unnest(CASE WHEN e.zusatz->>'bot'='gast'
          THEN ARRAY[e.empfang] ELSE ARRAY[e.autor,e.empfang] END || coalesce(e.weitere,'{}'::int[])) x)=$2::int[]
        AND NOT EXISTS (SELECT 1 FROM mitte.meldung m WHERE m.bereich='nachrichten' AND m.eintrag=e.id
          AND (m.stand='entfernt' OR (m.stand='offen' AND m.verdeckt)))
      ORDER BY e.erstellt`,[s.bot,s.kreis,s.gesendet])
    return rows.map(m=>({...m,erstellt:Number(m.erstellt),zeit:Number(m.zeit)}))
  }

  // Nur dieser eine Eintrag. Gelöschte und vorläufig gesperrte Beiträge bleiben in MITTE OS.
  async function diskussion(s) {
    const {rows:[e]}=await pool.query(`SELECT inhalt,bezuege,umfrage,geloescht,ARRAY(SELECT nr FROM mitte.meldung m WHERE m.bereich='fragen'
        AND m.eintrag=e.id AND (m.stand='entfernt' OR (m.stand='offen' AND m.verdeckt))) AS gesperrt
      FROM mitte.eintrag e WHERE bereich='fragen' AND id=$1`,[s.diskussion])
    const {rows}=await pool.query('SELECT id,name FROM mitte.konto WHERE uid IS NOT NULL')
    const namen=new Map(rows.map(k=>[k.id,k.name]))
    const {titel,grund,person,zeit,beitraege}=e.inhalt
    const weg=new Set([...e.geloescht??[],...e.gesperrt])
    return [{person,zeit,inhalt:'Titel: '+titel+(grund.trim()?'\n\n'+grund:'')},...beitraege].map((b,nr)=>{
      const konto=e.bezuege?.[b.person]
      return {id:String(nr),erstellt:nr+1,zeit:b.zeit,inhalt:b.inhalt,name:namen.get(konto)??b.person,bot:konto===s.bot,
        umfrage:nr?e.umfrage?.antworten?.[nr]:e.umfrage?.vorgabe}
    }).filter((b,nr)=>!weg.has(nr) && b.erstellt>Number(s.gesendet))
  }
  // Frühere Antworten gehören nur zum Verlauf einer neuen Sitzung. Devin erhält nie seine eigenen Texte zurück.
  const verlauf=async s=>(await (s.diskussion?diskussion(s):gespraech(s))).filter(m=>!m.bot || !s.devin_session_id)

  async function uebertragen(s,a) {
    for (;;) {
      if (!await erreichbar(pool,s)) return beenden(s,null,'beendet')
      const nachrichten=await verlauf(s)
      const neu=!s.devin_session_id
      const auftrag=nachrichten.find(m=>m.id===s.ausloeser)
      if (neu && !auftrag) return beenden(s,null,'beendet')
      if (!nachrichten.length) return festhalten(s,{bearbeitet:s.anstoss,versuche:0},{sekunden:abstand(0)})
      const kopf=neu?einleitung({diskussion:!!s.diskussion,bot:s.botname,auftrag,ursprung:links,beteiligte:[...new Set(nachrichten.filter(m=>!m.bot).map(m=>m.name))]}):s.diskussion?fortsetzungDiskussion:fortsetzung
      const p=paket({kopf,nachrichten,teil:Number(s.gesendet_teil),ursprung:links,grenze})
      const werte={gesendet:p.bis || s.gesendet,gesendet_teil:p.teil,gesendet_am:new Date(),versuche:0,leerlauf:0,status:'arbeitet',
        ...p.fertig && {bearbeitet:s.anstoss}}
      const beitraege=[]
      if (neu) {
        let sitzung=s.versucht===null?null:await a.wiederfinden(s.id)
        if (sitzung) {
          // Seit dem ersten Versuch können Nachrichten dazugekommen sein. Sie folgen im nächsten Durchgang.
          Object.assign(werte,{gesendet:s.versucht,gesendet_teil:s.versucht_teil})
          delete werte.bearbeitet
          p.fertig=false
        } else {
          await pool.query('UPDATE mitte.bot_sitzung SET versucht=$3,versucht_teil=$4 WHERE id=$1 AND sperre=$2',[s.id,s.sperre,p.bis,p.teil])
          sitzung=await a.onMention({kennung:s.id,titel:'MITTE OS · '+s.botname,text:p.text})
        }
        const {id,url}=sitzung
        Object.assign(werte,{devin_session_id:id,session_url:url})
        beitraege.push({id:'hinweis:beginn',text:beginn(s.botname,url,!!s.diskussion)})
      } else await a.onThreadMessage({sitzung:s.devin_session_id,text:p.text})
      Object.assign(s,werte)
      if (!await festhalten(s,{...werte},{beitraege,sekunden:abstand(0),weiter:!p.fertig}) || p.fertig) return
    }
  }

  async function nachsehen(s,a) {
    const r=await a.abfragen({sitzung:s.devin_session_id,lesezeichen:s.lesezeichen})
    const {rows}=await pool.query('SELECT ereignis FROM mitte.bot_ereignis WHERE sitzung=$1',[s.id])
    const bekannt=new Set(rows.map(e=>e.ereignis))
    const beitraege=r.antworten.filter(m=>!bekannt.has(m.id))
    const werte={status:r.status,links:r.links,versuche:0,lesezeichen:r.lesezeichen,leerlauf:0}
    if (r.url) werte.session_url=r.url
    if (beitraege.length) werte.last_event_id=beitraege.at(-1).id
    if (r.ende) {
      if (r.status==='fehler') {
        const grund=r.grund??'fehler'
        beitraege.push({id:'hinweis:'+grund,text:hinweise[grund]})
      }
      return festhalten(s,{...werte,aktiv:false},{beitraege})
    }
    const jetzt=Date.now()
    if (r.ruht) {
      // Kurz nach einer Nachricht kann Devin noch den alten Ruhezustand melden.
      const frisch=!beitraege.length && !s.leerlauf && jetzt-s.gesendet_am<schonfrist
      if (frisch) return festhalten(s,{...werte,status:'arbeitet'},{beitraege,sekunden:abstand(0)})
      // Ein zweiter Blick fängt eine Antwort ab, die erst nach dem Status erscheint.
      const leerlauf=s.leerlauf+1
      return festhalten(s,{...werte,leerlauf},{beitraege,sekunden:leerlauf<2 || beitraege.length?abstand(0):null})
    }
    const ruhe=jetzt-Math.max(s.gesendet_am,s.geaendert)
    if (ruhe>24*60*minute && !beitraege.length) return festhalten(s,{...werte,status:'pausiert'})
    return festhalten(s,werte,{beitraege,sekunden:abstand(ruhe)})
  }

  // Eine beendete Sitzung nimmt nichts mehr an. Der Verlauf geht dann vollständig in eine neue.
  function neuBeginnen(s) {
    return transaktion(pool,async db=>{
      const r=await db.query("UPDATE mitte.bot_sitzung SET aktiv=false,status='beendet',naechste=NULL,sperre=NULL,gesperrt_bis=NULL WHERE id=$1 AND sperre=$2 AND aktiv RETURNING ausgeloest,ausloeser",[s.id,s.sperre])
      if (r.rowCount) await db.query('INSERT INTO mitte.bot_sitzung(id,bot,kreis,diskussion,ausgeloest,ausloeser) VALUES($1,$2,$3,$4,$5,$6)',
        [randomUUID(),s.bot,s.kreis,s.diskussion,r.rows[0].ausgeloest,r.rows[0].ausloeser])
    })
  }

  // Nach „stopp“ oder dem Sperren des Bots soll Devin nicht unbemerkt weiterarbeiten.
  async function anhalten(s,a) {
    let sekunden=null
    if (s.devin_session_id && a?.isConfigured()) {
      try { await a.archivieren(s.devin_session_id) }
      catch (e) {
        if (!(e instanceof BotFehler)) throw e
        console.warn('Botdienst: Sitzung nicht angehalten.',e.message,e.status)
        if (e.art==='nicht erreichbar' && s.versuche+1<hoechstversuche) sekunden=wiederholung(s.versuche+1,e.warten)
      }
    }
    await pool.query(`UPDATE mitte.bot_sitzung SET versuche=versuche+1,sperre=NULL,gesperrt_bis=NULL,
      naechste=now()+$3*interval '1 second' WHERE id=$1 AND sperre=$2`,[s.id,s.sperre,sekunden])
  }

  async function bearbeiten(s) {
    const a=adapter.get(s.adapter)
    if (!s.aktiv) return anhalten(s,a)
    if (!a?.isConfigured()) return beenden(s,s.devin_session_id?'zugangFehlt':'einrichtung')
    const offen=s.anstoss>s.bearbeitet
    try { await (offen?uebertragen(s,a):nachsehen(s,a)) }
    catch (e) {
      if (!(e instanceof BotFehler)) throw e
      console.warn('Botdienst:',e.message,e.status)
      if (e.art==='Zugang abgelehnt') return beenden(s,'zugang')
      if (e.art==='Anfrage abgelehnt') return offen && s.devin_session_id?neuBeginnen(s):beenden(s,'abgelehnt')
      const versuche=s.versuche+1
      if (versuche>=hoechstversuche) return beenden(s,'netz')
      return festhalten(s,{versuche},{sekunden:wiederholung(versuche,e.warten)})
    }
  }

  let lauf,uhr,pause=0
  async function runde() {
    const liste=await faellige()
    await Promise.all(liste.map(s=>bearbeiten(s).catch(e=>console.error('Botdienst: Vorgang unterbrochen.',e.name,e.code??''))))
    return liste.length
  }
  function pruefen() {
    lauf??=runde().catch(e=>{
      // Vor der Erweiterung 013 fehlen die Tabellen. Das ist kein Fehler des Dienstes.
      pause=Date.now()+minute
      if (e.code!=='42P01') console.error('Botdienst: Datenbank nicht erreichbar.',e.code??e.name)
      return 0
    }).finally(()=>{lauf=null})
    return lauf
  }
  const anstossen=()=>{ if (uhr && Date.now()>=pause) void pruefen() }
  return {pruefen,anstossen,
    bereit:name=>!!adapter.get(name)?.isConfigured(),
    starten() { uhr??=setInterval(anstossen,takt).unref() },
    async stoppen() { clearInterval(uhr); uhr=null; await lauf }}
}
