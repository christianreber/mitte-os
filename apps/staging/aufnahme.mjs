import { randomUUID } from 'node:crypto'
import { pipeline } from 'node:stream/promises'
import { z } from 'zod'
import { raumname, raumOffen } from '../api/konferenz.mjs'
import { transaktion } from './daten.mjs'
import { pruefe } from './regeln.mjs'

const nr=z.uuid()
const befehl=z.discriminatedUnion('aktion',[
  z.strictObject({aktion:z.literal('verbunden')}),
  z.strictObject({aktion:z.literal('starten'),vorher:nr.nullable()}),
  z.strictObject({aktion:z.literal('beenden'),aufnahme:nr}),
  z.strictObject({aktion:z.literal('loeschen'),aufnahme:nr})
])
const aktiv="status IN ('startet','laeuft','stoppt')"
const bildDatei=a=>'aufnahmen/'+a.id+'.mp4'
const melden=(text,fehler)=>console.error(text,/^[a-zA-Z0-9_]{2,48}$/.test(fehler?.name)?fehler.name:'',
  Number(fehler?.status ?? fehler?.$metadata?.httpStatusCode)||'')

export function aufnahmen({pool,zugang,termine,live,dienst,speicher}) {
  if (!zugang || !termine || !dienst || !speicher) return
  const lesen=async(id,termin)=>(await pool.query('SELECT * FROM mitte.aufnahme WHERE id=$1 AND termin=$2',[id,termin])).rows[0]
  const anstossen=a=>dienst.melden(a.raum).catch(()=>{})
  const starts=new Set()
  let wach=true

  // Erst wenn LiveKit das Ende bestätigt, werden die Anzeige und die Startsperre aufgehoben.
  async function abgleichen(a) {
    if (!a.bildspur) {
      // Bei einem unterbrochenen Start kann die Antwort samt Kennung verloren gehen.
      // Einen laufenden Start nicht mit einem vermeintlich leeren Raum überholen.
      if (a.status==='startet' && a.laufzeit<60) return
      const offen=await dienst.offene(a.raum)
      for (const id of offen) await dienst.beenden(id)
      if (offen.length || a.laufzeit<60) return
      const {rowCount}=await pool.query(`UPDATE mitte.aufnahme SET status='fehlgeschlagen'
        WHERE id=$1 AND bildspur IS NULL AND ${aktiv}`,[a.id])
      if (rowCount) await anstossen(a)
      return
    }
    const s=await dienst.stand(a.bildspur)
    if (s.unbekannt) {
      // LiveKit vergisst beendete Vorgänge nach einiger Zeit, etwa wenn der Dienst länger aussetzt.
      // Eine Aufnahme dauert höchstens drei Stunden. Danach entscheidet die Datei im Speicher.
      if (!(a.laufzeit>=4*3600)) throw new Error('Das Aufnahmeende ist nicht bestätigt.')
      const groesse=await speicher.groesse(bildDatei(a))
      s.beendet=true
      if (groesse) s.datei={groesse}
    }
    if (!s.beendet) {
      if (a.status==='stoppt' && !s.stoppt) await dienst.beenden(a.bildspur)
      if (a.status==='startet' && s.laeuft) {
        const {rowCount}=await pool.query("UPDATE mitte.aufnahme SET status='laeuft' WHERE id=$1 AND status='startet'",[a.id])
        if (rowCount) await anstossen(a)
      }
      return
    }
    const {rowCount}=await pool.query(`UPDATE mitte.aufnahme SET status=$2,dauer=$3,groesse=$4 WHERE id=$1 AND ${aktiv}`,
      [a.id,s.datei?'fertig':'fehlgeschlagen',s.datei?.dauer??null,s.datei?.groesse??null])
    if (rowCount) await anstossen(a)
  }

  async function bereinigen(a) {
    await speicher.loeschen(bildDatei(a))
    await pool.query('UPDATE mitte.aufnahme SET bereinigt_am=now() WHERE id=$1',[a.id])
  }

  async function zeigen(t,konto,gast) {
    const {rows}=await pool.query(`SELECT a.*, ${aktiv} AS aktiv, EXISTS (SELECT 1 FROM mitte.meldung m WHERE m.bereich='aufnahmen'
      AND m.eintrag=a.id AND m.stand='offen' AND m.verdeckt) AS gesperrt FROM mitte.aufnahme a WHERE termin=$1 ORDER BY beginn`,[t.id])
    const kreis=t.kreis.includes(konto)
    pruefe(kreis || gast || rows.some(a=>a.beteiligte.includes(konto)),404)
    const a=rows.find(a=>a.aktiv)
    const letzte=rows.at(-1)
    return {
      moeglich:(kreis || gast) && raumOffen(t,Date.now()),
      aktiv:a && (kreis || gast || a.beteiligte.includes(konto))?{id:a.id,status:a.status,eigene:a.von===konto}:null,
      letzte:letzte && (kreis || gast)?{id:letzte.id,status:letzte.status}:null,
      aufnahmen:rows.filter(a=>!a.aktiv && (kreis || a.beteiligte.includes(konto)))
        .map(a=>({id:a.id,status:a.gesperrt?'pruefung':a.status,beginn:a.beginn.getTime(),dauer:a.dauer,
          loeschbar:a.status==='fertig' && a.beteiligte.includes(konto),
          ...kreis && !a.gesperrt && a.status==='fertig' && {abspielbar:true,groesse:Number(a.groesse)}}))
    }
  }

  // Die Startberechtigung folgt aus dem laufenden Gespräch, nicht aus der Einladung allein.
  async function starten(t,konto,vorher) {
    const raum=raumname(t,zugang)
    const da=await dienst.anwesende(raum)
    pruefe(da.includes(konto) && raumOffen(t,Date.now()),409)
    const a=await transaktion(pool,async db=>{
      // Nach der externen Raumprüfung den Start mit einer Kontolöschung serialisieren.
      // Die Löschung sperrt dieselbe Zeile, bevor sie nach laufenden Aufnahmen sieht.
      const aktiv=await db.query('SELECT id FROM mitte.konto WHERE id=$1 AND aktiv AND uid IS NOT NULL FOR SHARE',[konto])
      pruefe(aktiv.rowCount,401)
      const {rows:[jetzt]}=await db.query('SELECT inhalt FROM mitte.termin WHERE id=$1 FOR SHARE',[t.id])
      pruefe(raumOffen(jetzt?.inhalt,Date.now()) && jetzt.inhalt.version===t.version,409)
      // Ein veralteter Klick darf auch nach einem schnellen Stopp keine neue Aufnahme erzeugen.
      const {rows}=await db.query(`INSERT INTO mitte.aufnahme(id,termin,raum,von,beteiligte)
        SELECT $1,$2,$3,$4,$5 WHERE $6::uuid IS NOT DISTINCT FROM
          (SELECT id FROM mitte.aufnahme WHERE termin=$2 ORDER BY beginn DESC LIMIT 1)
        ON CONFLICT DO NOTHING RETURNING *`,[randomUUID(),t.id,raum,konto,da,vorher])
      return rows[0]
    })
    if (!a) return
    wach=true
    void anstossen(a)
    // Die Stopptaste muss schon vor der Antwort des Aufnahmedienstes erreichbar sein.
    const start=aufzeichnen(a).catch(f=>melden('Start nicht gespeichert',f)).finally(()=>starts.delete(start))
    starts.add(start)
  }

  async function aufzeichnen(a) {
    let bild
    try {
      // Ohne Ton und Bild kann LiveKit schon eine Kennung liefern und noch auf Medien warten.
      const start=await dienst.starten(a.raum,bildDatei(a))
      bild=start.id
      // Ein Stopp während des Starts hat Vorrang, auch bei einer verspäteten Antwort.
      const {rows:[neu]}=await pool.query(`UPDATE mitte.aufnahme SET bildspur=$2,
        status=CASE WHEN status='startet' AND $3 THEN 'laeuft' ELSE status END
        WHERE id=$1 AND status IN ('startet','stoppt') RETURNING *`,[a.id,bild,start.laeuft])
      if (!neu || neu.status==='stoppt') await dienst.beenden(bild)
    } catch (fehler) {
      melden('Aufnahmestart nicht bestätigt',fehler)
      if (bild) await dienst.beenden(bild).catch(()=>{})
      await pool.query("UPDATE mitte.aufnahme SET status='stoppt' WHERE id=$1 AND status='startet'",[a.id])
    } finally {
      void anstossen(a)
    }
  }

  async function bearbeiten(t,profil,eingabe,gast) {
    const p=befehl.safeParse(eingabe)
    pruefe(p.success && !profil.freigabe)
    const b=p.data,konto=profil.id,zugelassen=t.kreis.includes(konto) || gast
    if (b.aktion==='verbunden') {
      pruefe(zugelassen,404)
      const {rows:[a]}=await pool.query(`SELECT * FROM mitte.aufnahme WHERE termin=$1 AND ${aktiv}`,[t.id])
      if (a && !a.beteiligte.includes(konto)) await beteiligen(a,await dienst.anwesende(a.raum))
      return zeigen(t,konto,gast)
    }
    if (b.aktion==='starten') {
      pruefe(zugelassen,404)
      await starten(t,konto,b.vorher)
      return zeigen(t,konto,gast)
    }
    const a=await lesen(b.aufnahme,t.id)
    pruefe(a && (zugelassen || a.beteiligte.includes(konto)),404)
    if (b.aktion==='beenden') {
      pruefe(a.von===konto,403)
      const {rows:[stopp]}=await pool.query(`UPDATE mitte.aufnahme SET status='stoppt'
        WHERE id=$1 AND ${aktiv} RETURNING *`,[a.id])
      pruefe(stopp,409)
      wach=true
      void anstossen(a)
      if (stopp.bildspur) await abgleichen(stopp).catch(fehler=>melden('Aufnahme noch nicht beendet',fehler))
    }
    if (b.aktion==='loeschen') {
      pruefe(a.beteiligte.includes(konto),403)
      const {rows:[weg]}=await pool.query("UPDATE mitte.aufnahme SET status='geloescht' WHERE id=$1 AND status='fertig' RETURNING *",[a.id])
      pruefe(weg || a.status==='geloescht',409)
      wach=true
      if (weg) await pool.query(`UPDATE mitte.meldung SET original=NULL,stand='entfernt',entschieden=now(),
        begruendung='Aufnahme durch eine beteiligte Person gelöscht.' WHERE bereich='aufnahmen' AND eintrag=$1 AND stand='offen'`,[a.id])
      if (weg) await bereinigen(weg).catch(fehler=>melden('Aufnahme noch nicht gelöscht',fehler))
    }
    return zeigen(t,konto,gast)
  }

  async function senden(t,profil,id,req,res,download=false) {
    pruefe(t.kreis.includes(profil.id),404)
    const a=nr.safeParse(id).success && await lesen(id,t.id)
    pruefe(a?.status==='fertig',404)
    pruefe(!(await pool.query("SELECT 1 FROM mitte.meldung WHERE bereich='aufnahmen' AND eintrag=$1 AND stand='offen' AND verdeckt",[id])).rowCount,404)
    return stream(a,req,res,download)
  }
  async function pruefen(id,req,res) {
    const {rows:[a]}=await pool.query("SELECT * FROM mitte.aufnahme WHERE id=$1 AND status='fertig'",[id])
    pruefe(a,404)
    return stream(a,req,res,false)
  }
  async function stream(a,req,res,download) {
    const bereich=/^bytes=(?:\d+-\d*|-\d+)$/.test(req.headers.range||'')?req.headers.range:undefined
    const abbruch=new AbortController()
    res.once('close',()=>abbruch.abort())
    const r=await speicher.strom(bildDatei(a),bereich,abbruch.signal).catch(fehler=>{
      if (!abbruch.signal.aborted) throw fehler
    })
    if (!r) return
    if (r.status===416) {
      res.writeHead(416,{'Content-Range':'bytes */'+a.groesse})
      return res.end()
    }
    pruefe(r.inhalt,404)
    if (download) {
      const zeit=a.beginn.toISOString().slice(0,19).replaceAll(':','-')
      res.setHeader('Content-Disposition','attachment; filename="MITTE-Video-'+zeit+'Z-'+a.id.slice(0,8)+'.mp4"')
    }
    res.writeHead(r.bereich?206:200,{'Content-Type':'video/mp4','Accept-Ranges':'bytes','Content-Length':r.laenge,
      ...r.bereich && {'Content-Range':r.bereich}})
    if (req.method==='HEAD') {
      r.inhalt.destroy()
      return res.end()
    }
    // Beim Vorspulen bricht der Browser den bisherigen Abruf ab.
    await pipeline(r.inhalt,res).catch(()=>res.destroy())
  }

  // Nach dem Verbinden und während der Aufnahme auch später Hinzugekommene berücksichtigen.
  async function beteiligen(a,konten) {
    if (!konten.some(k=>!a.beteiligte.includes(k))) return
    await pool.query(`UPDATE mitte.aufnahme SET beteiligte=ARRAY(
      SELECT DISTINCT unnest(beteiligte || $2::integer[])) WHERE id=$1 AND ${aktiv}`,[a.id,konten])
  }

  async function pflegen(a) {
    if (a.aktiv) {
      // Ein Fehler beim Abruf der Teilnehmenden darf den Stopp nicht verzögern.
      if (a.status!=='stoppt') await dienst.anwesende(a.raum).then(da=>beteiligen(a,da)).catch(f=>melden('Teilnahme nicht abgeglichen',f))
      return abgleichen(a)
    }
    if (!['geloescht','fehlgeschlagen'].includes(a.status)) return
    if (!a.bereinigt_am) return bereinigen(a)
    await pool.query("DELETE FROM mitte.aufnahme WHERE id=$1 AND status IN ('geloescht','fehlgeschlagen')",[a.id])
  }

  let lauf,runde=0
  function takt(sofort=false) {
    if (!sofort && !wach && runde++%12) return lauf
    lauf??=(async()=>{
      const {rows}=await pool.query(`SELECT a.*,a.${aktiv} AS aktiv,
        extract(epoch FROM now()-a.beginn)::int AS laufzeit FROM mitte.aufnahme a JOIN mitte.termin t ON t.id=a.termin
        WHERE COALESCE((t.inhalt->>'live')::boolean,false)=$1 AND a.status<>'fertig'
          AND (a.bereinigt_am IS NULL OR a.bereinigt_am<=now()-interval '30 days') ORDER BY a.beginn`,[!!live])
      wach=rows.some(a=>a.aktiv)
      for (const a of rows) await pflegen(a).catch(fehler=>melden('Aufnahme nicht abgeglichen',fehler))
    })().catch(fehler=>melden('Aufnahmen nicht abgeglichen',fehler)).finally(()=>{lauf=null})
    return lauf
  }
  return {zeigen,bearbeiten,senden,pruefen,takt,
    // Ein Abruf für die gesamte Terminübersicht. Details und jeder Videoabschnitt
    // durchlaufen anschließend erneut die Rechteprüfung in zeigen bzw. senden.
    async abspielbareTermine(liste,konto) {
      const ids=liste.filter(t=>t.kreis.includes(konto)).map(t=>t.id)
      if (!ids.length) return []
      const {rows}=await pool.query(`SELECT DISTINCT a.termin FROM mitte.aufnahme a
        WHERE a.termin=ANY($1::uuid[]) AND a.status='fertig' AND NOT EXISTS
          (SELECT 1 FROM mitte.meldung m WHERE m.bereich='aufnahmen' AND m.eintrag=a.id
            AND m.stand='offen' AND m.verdeckt)`,[ids])
      const sichtbar=new Set(rows.map(a=>a.termin))
      return liste.filter(t=>sichtbar.has(t.id))
    },
    async einlassPruefen(termin,bestaetigt) {
      pruefe(bestaetigt,409)
      const {rowCount}=await pool.query("SELECT 1 FROM mitte.aufnahme WHERE termin=$1 AND status='stoppt'",[termin])
      pruefe(!rowCount,409)
    },
    warten:async()=>{await lauf;await Promise.all(starts)}}
}
