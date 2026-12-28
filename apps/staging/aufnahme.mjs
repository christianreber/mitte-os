import { randomUUID } from 'node:crypto'
import { pipeline } from 'node:stream/promises'
import { z } from 'zod'
import { raumname, raumOffen } from '../api/konferenz.mjs'
import { pruefe } from './regeln.mjs'

const tage=30
const nr=z.uuid()
const befehl=z.discriminatedUnion('aktion',[
  z.strictObject({aktion:z.literal('anfragen'),ki:z.boolean()}),
  ...['zustimmen','ablehnen','beenden','loeschen'].map(aktion=>z.strictObject({aktion:z.literal(aktion),aufnahme:nr}))
])
const aktiv="status IN ('angefragt','startet','laeuft')"
const bildDatei=a=>'aufnahmen/'+a.id+'.mp4',tonDatei=a=>'aufnahmen/'+a.id+'.ogg'
const zugestimmt=(a,konto)=>Object.hasOwn(a.zustimmungen,konto)
const melden=(text,fehler)=>console.error(text,/^[a-zA-Z0-9_]{2,48}$/.test(fehler?.name)?fehler.name:'',
  Number(fehler?.ki ?? fehler?.status ?? fehler?.$metadata?.httpStatusCode)||'')

// Eine Aufnahme beginnt erst, wenn alle Anwesenden zugestimmt haben. Wer später kommt, stimmt
// vor dem Beitritt zu. Alle Aufgezeichneten können sie beenden und für alle löschen.
export function aufnahmen({pool,zugang,termine,live,dienst,speicher,ki}) {
  if (!zugang || !termine || !dienst || !speicher) return
  const lesen=async(id,termin)=>(await pool.query('SELECT * FROM mitte.aufnahme WHERE id=$1 AND termin=$2 AND bis>now()',[id,termin])).rows[0]
  const aktive=async termin=>(await pool.query(`SELECT * FROM mitte.aufnahme WHERE termin=$1 AND ${aktiv}`,[termin])).rows[0]
  // Schlägt der Hinweis fehl, fragt jeder Browser den Stand nach spätestens 15 Sekunden selbst ab.
  const anstossen=a=>dienst.melden(a.raum).catch(()=>{})
  const setzen=async(a,von,status,mehr='')=>(await pool.query(
    `UPDATE mitte.aufnahme SET status=$3${mehr} WHERE id=$1 AND status=ANY($2) RETURNING *`,[a.id,von,status])).rows[0]
  const vergessen=",bis=least(bis,now()+interval '1 hour'),bereinigt=true"
  let wach=true

  async function starten(a) {
    const eigene=await setzen(a,['angefragt'],'startet',',beginn=now()')
    if (!eigene) return
    let bild,ton
    try {
      bild=await dienst.starten(a.raum,bildDatei(a),false)
      // Für die Mitschrift entsteht eine kleine Tondatei. Ohne sie bleibt die Aufnahme trotzdem nutzbar.
      if (a.ki) ton=await dienst.starten(a.raum,tonDatei(a),true).catch(fehler=>melden('Tonspur nicht gestartet',fehler))
      await pool.query(`UPDATE mitte.aufnahme SET status='laeuft',bildspur=$2,tonspur=$3,ki_status=$4 WHERE id=$1`,
        [a.id,bild,ton??null,a.ki?(ton?'offen':'fehler'):null])
    } catch (fehler) {
      melden('Aufnahme nicht gestartet',fehler)
      // Ohne gespeicherte Kennung dürfen keine Vorgänge weiterlaufen. Der Takt räumt sonst nach.
      if (await abbrechen(a.raum)) await setzen(a,['startet'],'fehlgeschlagen')
    }
    await anstossen(a)
  }
  async function abbrechen(raum) {
    try {
      for (const id of await dienst.offene(raum)) await dienst.beenden(id)
      return true
    } catch { return false }
  }
  async function versuchen(a) {
    const da=await dienst.anwesende(a.raum)
    const aktuell=await lesen(a.id,a.termin)
    if (aktuell?.status==='angefragt' && da.length && da.every(k=>zugestimmt(aktuell,k))) await starten(aktuell)
  }
  const gleichVersuchen=a=>versuchen(a).catch(fehler=>melden('Aufnahme wartet auf LiveKit',fehler))
  const spuren=a=>[a.bildspur,a.tonspur].filter(Boolean)
  async function anhalten(a) {
    for (const id of spuren(a)) if (!(await dienst.stand(id)).beendet) await dienst.beenden(id)
  }
  // Erst löschen, wenn LiveKit nichts mehr nachliefern kann.
  async function bereinigen(a) {
    const staende=await Promise.all(spuren(a).map(async id=>({id,...await dienst.stand(id)})))
    const offen=staende.filter(s=>!s.beendet)
    for (const s of offen) await dienst.beenden(s.id).catch(()=>{})
    if (offen.length) return false
    // Nach einem abgebrochenen Start fehlt die Kennung. Dann auf alle Vorgänge im Raum warten.
    if (!a.bildspur && a.beginn && (await dienst.offene(a.raum)).length) return false
    await speicher.loeschen(bildDatei(a))
    await speicher.loeschen(tonDatei(a))
    await pool.query('UPDATE mitte.aufnahme SET bereinigt=true WHERE id=$1',[a.id])
    return true
  }

  async function zeigen(t,konto,gast) {
    const {rows}=await pool.query('SELECT * FROM mitte.aufnahme WHERE termin=$1 AND bis>now() ORDER BY angelegt',[t.id])
    const kreis=t.kreis.includes(konto)
    pruefe(kreis || gast || rows.some(a=>zugestimmt(a,konto)),404)
    const a=rows.find(a=>['angefragt','startet','laeuft'].includes(a.status))
    const letzte=rows.at(-1)
    return {
      moeglich:t.von===konto && raumOffen(t,Date.now()),ki:!!ki,tage,
      aktiv:a && (kreis || gast || zugestimmt(a,konto))?{id:a.id,status:a.status,ki:a.ki,zugestimmt:zugestimmt(a,konto)}:null,
      letzte:letzte?{id:letzte.id,status:letzte.status}:null,
      aufnahmen:rows.filter(a=>['verarbeitung','fertig','fehlgeschlagen','geloescht'].includes(a.status) && (kreis || zugestimmt(a,konto)))
        .map(a=>({id:a.id,status:a.status,beginn:a.beginn?.getTime(),dauer:a.dauer,bis:a.bis.getTime(),
          loeschbar:['verarbeitung','fertig'].includes(a.status) && (a.von===konto || zugestimmt(a,konto)),
          // Eingelassene Gäste können die Löschung verlangen, sehen aber wie beim Termin keine Inhalte.
          ...kreis && a.status==='fertig' && {abspielbar:true,ki:a.ki_status,inhalt:a.inhalt}}))
    }
  }

  async function bearbeiten(t,profil,eingabe,gast) {
    const p=befehl.safeParse(eingabe)
    pruefe(p.success && !profil.freigabe)
    const b=p.data,konto=profil.id,kreis=t.kreis.includes(konto)
    if (b.aktion==='anfragen') {
      pruefe(t.von===konto,403)
      pruefe(raumOffen(t,Date.now()) && (!b.ki || ki),409)
      const raum=raumname(t,zugang)
      pruefe((await dienst.anwesende(raum)).includes(konto),409)
      const {rows:[a]}=await pool.query(`INSERT INTO mitte.aufnahme(id,termin,raum,von,ki,zustimmungen,bis)
        VALUES ($1,$2,$3,$4,$5,$6,now()+make_interval(days=>$7))
        ON CONFLICT DO NOTHING RETURNING *`,[randomUUID(),t.id,raum,konto,b.ki,{[konto]:Date.now()},tage])
      pruefe(a,409)
      wach=true
      await anstossen(a)
      await gleichVersuchen(a)
      return zeigen(t,konto,gast)
    }
    const a=await lesen(b.aufnahme,t.id)
    pruefe(a && (kreis || gast || zugestimmt(a,konto)),404)
    if (b.aktion==='zustimmen') {
      pruefe(kreis || gast,403)
      const {rowCount}=await pool.query(`UPDATE mitte.aufnahme SET zustimmungen=$2::jsonb||zustimmungen
        WHERE id=$1 AND ${aktiv}`,[a.id,{[konto]:Date.now()}])
      pruefe(rowCount,409)
      if (a.status==='angefragt') await gleichVersuchen(a)
    }
    if (b.aktion==='ablehnen') {
      // Nur Anwesende entscheiden. Wer abgelehnt hat, wird nirgends gespeichert oder angezeigt.
      pruefe((await dienst.anwesende(a.raum)).includes(konto),403)
      pruefe(await setzen(a,['angefragt'],'abgelehnt',vergessen),409)
      await anstossen(a)
    }
    if (b.aktion==='beenden') {
      pruefe(a.von===konto || zugestimmt(a,konto),403)
      if (a.status==='angefragt') pruefe(a.von===konto && await setzen(a,['angefragt'],'abgelaufen',vergessen),409)
      else {
        pruefe(await setzen(a,['laeuft'],'verarbeitung'),409)
        wach=true
        // Misslingt der Abruf, beendet der Takt den Vorgang beim nächsten Durchgang.
        await anhalten(a).catch(fehler=>melden('Aufnahme noch nicht beendet',fehler))
      }
      await anstossen(a)
    }
    if (b.aktion==='loeschen') {
      pruefe(a.von===konto || zugestimmt(a,konto),403)
      const weg=await setzen(a,['verarbeitung','fertig'],'geloescht',',inhalt=NULL,ki_status=NULL')
      pruefe(weg || a.status==='geloescht',409)
      wach=true
      if (weg) await bereinigen(weg).catch(fehler=>melden('Aufnahme noch nicht gelöscht',fehler))
    }
    return zeigen(t,konto,gast)
  }

  async function senden(t,profil,id,req,res) {
    pruefe(t.kreis.includes(profil.id),404)
    const a=nr.safeParse(id).success && await lesen(id,t.id)
    pruefe(a?.status==='fertig',404)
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
    res.writeHead(r.bereich?206:200,{'Content-Type':'video/mp4','Accept-Ranges':'bytes','Content-Length':r.laenge,
      ...r.bereich && {'Content-Range':r.bereich}})
    if (req.method==='HEAD') {
      r.inhalt.destroy()
      return res.end()
    }
    // Beim Vorspulen bricht der Browser den bisherigen Abruf ab.
    await pipeline(r.inhalt,res).catch(()=>res.destroy())
  }

  let schreiblauf
  async function mitschreiben(a) {
    if (!ki) {
      await speicher.loeschen(tonDatei(a))
      return pool.query("UPDATE mitte.aufnahme SET ki_status='fehler' WHERE id=$1 AND ki_status='offen'",[a.id])
    }
    // Vor dem Aufruf zählen, damit auch ein Neustart mitten im Versuch nicht endlos wiederholt.
    const {rowCount}=await pool.query(`UPDATE mitte.aufnahme SET ki_versuche=ki_versuche+1,ki_ab=now()+interval '5 minutes'*(ki_versuche+1)
      WHERE id=$1 AND status='fertig' AND ki_status='offen' AND ki_versuche<3`,[a.id])
    let inhalt
    if (rowCount) {
      try { inhalt=await ki(await speicher.lesen(tonDatei(a))) }
      catch (fehler) {
        melden('Zusammenfassung fehlgeschlagen',fehler)
        if (a.ki_versuche<2) return
      }
    }
    // Eine inzwischen gelöschte Aufnahme erhält keinen Text mehr.
    await pool.query("UPDATE mitte.aufnahme SET ki_status=$2,inhalt=$3 WHERE id=$1 AND status='fertig' AND ki_status='offen'",
      [a.id,inhalt?'fertig':'fehler',inhalt??null])
    await speicher.loeschen(tonDatei(a))
  }

  async function pflegen(a) {
    if (a.faellig) {
      if (a.bereinigt || await bereinigen(a)) await pool.query('DELETE FROM mitte.aufnahme WHERE id=$1',[a.id])
      return
    }
    if (a.status==='geloescht' || a.status==='fehlgeschlagen') return void await bereinigen(a)
    if (a.status==='angefragt') {
      if (a.alter<120) return versuchen(a)
      if (await setzen(a,['angefragt'],'abgelaufen',vergessen)) await anstossen(a)
      return
    }
    if (a.status==='startet') {
      if (a.laufzeit>60 && await abbrechen(a.raum) && await setzen(a,['startet'],'fehlgeschlagen')) await anstossen(a)
      return
    }
    if (a.status==='laeuft') {
      const da=await dienst.anwesende(a.raum)
      const aktuell=await lesen(a.id,a.termin)
      for (const k of da) if (aktuell?.status==='laeuft' && !zugestimmt(aktuell,k)) await dienst.ausschliessen(a.raum,k)
    }
    if (a.status==='laeuft' || a.status==='verarbeitung') {
      const s=await dienst.stand(a.bildspur)
      if (!s.beendet) {
        if (a.status==='verarbeitung') await anhalten(a)
        return
      }
      if (a.tonspur && !(await dienst.stand(a.tonspur)).beendet) return dienst.beenden(a.tonspur)
      const {rowCount}=await pool.query(`UPDATE mitte.aufnahme SET status=$2,dauer=$3,groesse=$4 WHERE id=$1 AND status IN ('laeuft','verarbeitung')`,
        [a.id,s.datei?'fertig':'fehlgeschlagen',s.datei?.dauer??null,s.datei?.groesse??null])
      if (rowCount) await anstossen(a)
      return
    }
    // Immer nur eine Tondatei im Arbeitsspeicher. Das hält die übrigen Aufnahmen nicht auf.
    if (a.status==='fertig') schreiblauf??=mitschreiben(a).catch(fehler=>melden('Mitschrift nicht verarbeitet',fehler)).finally(()=>{schreiblauf=null})
  }

  let lauf,runde=0
  // Während einer Anfrage oder Aufnahme alle fünf Sekunden, sonst einmal in der Minute.
  function takt(sofort=false) {
    if (!sofort && !wach && runde++%12) return lauf
    lauf??=(async()=>{
      const {rows}=await pool.query(`SELECT a.*,a.bis<=now() AS faellig,extract(epoch FROM now()-a.angelegt)::int AS alter,
        extract(epoch FROM now()-a.beginn)::int AS laufzeit FROM mitte.aufnahme a JOIN mitte.termin t ON t.id=a.termin
        WHERE COALESCE((t.inhalt->>'live')::boolean,false)=$1 AND (a.bis<=now() OR a.${aktiv} OR a.status='verarbeitung' OR
          (a.status IN ('geloescht','fehlgeschlagen') AND NOT a.bereinigt) OR
          (a.status='fertig' AND a.ki_status='offen' AND a.ki_ab<=now())) ORDER BY a.angelegt`,[!!live])
      wach=rows.some(a=>!a.faellig)
      for (const a of rows) await pflegen(a).catch(fehler=>melden('Aufnahme nicht abgeglichen',fehler))
    })().catch(fehler=>melden('Aufnahmen nicht abgeglichen',fehler)).finally(()=>{lauf=null})
    return lauf
  }
  return {zeigen,bearbeiten,senden,takt,
    async einlassPruefen(termin,konto) {
      const a=await aktive(termin)
      pruefe(!a || zugestimmt(a,konto),409)
    },
    warten:async()=>{ await lauf; await schreiblauf }}
}
