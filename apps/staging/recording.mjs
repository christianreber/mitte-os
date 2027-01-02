import { randomUUID } from 'node:crypto'
import { pipeline } from 'node:stream/promises'
import { z } from 'zod'
import { roomName, roomOpen } from '../api/conference.mjs'
import { transaction } from './data.mjs'
import { assertThat } from './rules.mjs'

const nr=z.uuid()
const command=z.discriminatedUnion('aktion',[
  z.strictObject({aktion:z.literal('verbunden')}),
  z.strictObject({aktion:z.literal('starten'),vorher:nr.nullable()}),
  z.strictObject({aktion:z.literal('beenden'),aufnahme:nr}),
  z.strictObject({aktion:z.literal('loeschen'),aufnahme:nr})
])
const active="status IN ('startet','laeuft','stoppt')"
const imageFile=a=>'aufnahmen/'+a.id+'.mp4'
const report=(text,error)=>console.error(text,/^[a-zA-Z0-9_]{2,48}$/.test(error?.name)?error.name:'',
  Number(error?.status ?? error?.$metadata?.httpStatusCode)||'')

export function recordings({pool,zugang: access,termine: events,live,dienst: service,speicher: storage}) {
  if (!access || !events || !service || !storage) return
  const read=async(id,event)=>(await pool.query('SELECT * FROM mitte.aufnahme WHERE id=$1 AND termin=$2',[id,event])).rows[0]
  const trigger=a=>service.melden(a.raum).catch(()=>{})
  const starts=new Set()
  let awake=true

  // The indicator and the start lock are only lifted once LiveKit confirms the end.
  async function sync(a) {
    if (!a.bildspur) {
      // With an interrupted start, the response including the ID can get lost. Do
      // not overtake a running start with a supposedly empty room.
      if (a.status==='startet' && a.laufzeit<60) return
      const isOpen=await service.offene(a.raum)
      for (const id of isOpen) await service.beenden(id)
      if (isOpen.length || a.laufzeit<60) return
      const {rowCount}=await pool.query(`UPDATE mitte.aufnahme SET status='fehlgeschlagen'
        WHERE id=$1 AND bildspur IS NULL AND ${active}`,[a.id])
      if (rowCount) await trigger(a)
      return
    }
    const s=await service.stand(a.bildspur)
    if (s.unbekannt) {
      // LiveKit forgets finished operations after a while, for example if the service is down for
      // longer. A recording lasts at most three hours. After that, the file in storage decides.
      if (!(a.laufzeit>=4*3600)) throw new Error('Das Aufnahmeende ist nicht bestätigt.')
      const size=await storage.groesse(imageFile(a))
      s.beendet=true
      if (size) s.datei={groesse: size}
    }
    if (!s.beendet) {
      if (a.status==='stoppt' && !s.stoppt) await service.beenden(a.bildspur)
      if (a.status==='startet' && s.laeuft) {
        const {rowCount}=await pool.query("UPDATE mitte.aufnahme SET status='laeuft' WHERE id=$1 AND status='startet'",[a.id])
        if (rowCount) await trigger(a)
      }
      return
    }
    const {rowCount}=await pool.query(`UPDATE mitte.aufnahme SET status=$2,dauer=$3,groesse=$4 WHERE id=$1 AND ${active}`,
      [a.id,s.datei?'fertig':'fehlgeschlagen',s.datei?.dauer??null,s.datei?.groesse??null])
    if (rowCount) await trigger(a)
  }

  async function purge(a) {
    await storage.loeschen(imageFile(a))
    await pool.query('UPDATE mitte.aufnahme SET bereinigt_am=now() WHERE id=$1',[a.id])
  }

  async function show(t,account,guest) {
    const {rows}=await pool.query(`SELECT a.*, ${active} AS aktiv, EXISTS (SELECT 1 FROM mitte.meldung m WHERE m.bereich='aufnahmen'
      AND m.eintrag=a.id AND m.stand='offen' AND m.verdeckt) AS gesperrt FROM mitte.aufnahme a WHERE termin=$1 ORDER BY beginn`,[t.id])
    const circle=t.kreis.includes(account)
    assertThat(circle || guest || rows.some(a=>a.beteiligte.includes(account)),404)
    const a=rows.find(a=>a.aktiv)
    const last=rows.at(-1)
    return {
      moeglich:(circle || guest) && roomOpen(t,Date.now()),
      aktiv:a && (circle || guest || a.beteiligte.includes(account))?{id:a.id,status:a.status,eigene:a.von===account}:null,
      letzte:last && (circle || guest)?{id:last.id,status:last.status}:null,
      aufnahmen:rows.filter(a=>!a.aktiv && (circle || a.beteiligte.includes(account)))
        .map(a=>({id:a.id,status:a.gesperrt?'pruefung':a.status,beginn:a.beginn.getTime(),dauer:a.dauer,
          loeschbar:a.status==='fertig' && a.beteiligte.includes(account),
          ...circle && !a.gesperrt && a.status==='fertig' && {abspielbar:true,groesse:Number(a.groesse)}}))
    }
  }

  // The permission to start follows from the ongoing conversation, not from the invitation
  // alone.
  async function launch(t,account,before) {
    const room=roomName(t,access)
    const there=await service.anwesende(room)
    assertThat(there.includes(account) && roomOpen(t,Date.now()),409)
    const a=await transaction(pool,async db=>{
      // After the external room check, serialize the start with an account deletion.
      // The deletion locks the same row before looking for running recordings.
      const active=await db.query('SELECT id FROM mitte.konto WHERE id=$1 AND aktiv AND uid IS NOT NULL FOR SHARE',[account])
      assertThat(active.rowCount,401)
      const {rows:[now]}=await db.query('SELECT inhalt FROM mitte.termin WHERE id=$1 FOR SHARE',[t.id])
      assertThat(roomOpen(now?.inhalt,Date.now()) && now.inhalt.version===t.version,409)
      // A stale click must not create a new recording, even after a quick stop.
      const {rows}=await db.query(`INSERT INTO mitte.aufnahme(id,termin,raum,von,beteiligte)
        SELECT $1,$2,$3,$4,$5 WHERE $6::uuid IS NOT DISTINCT FROM
          (SELECT id FROM mitte.aufnahme WHERE termin=$2 ORDER BY beginn DESC LIMIT 1)
        ON CONFLICT DO NOTHING RETURNING *`,[randomUUID(),t.id,room,account,there,before])
      return rows[0]
    })
    if (!a) return
    awake=true
    void trigger(a)
    // The stop button must be reachable even before the recording service responds.
    const start=record(a).catch(f=>report('Start nicht gespeichert',f)).finally(()=>starts.delete(start))
    starts.add(start)
  }

  async function record(a) {
    let image
    try {
      // Without audio and video, LiveKit can already return an ID and still be waiting for
      // media.
      const start=await service.starten(a.raum,imageFile(a))
      image=start.id
      // A stop during the start takes precedence, even with a late response.
      const {rows:[fresh]}=await pool.query(`UPDATE mitte.aufnahme SET bildspur=$2,
        status=CASE WHEN status='startet' AND $3 THEN 'laeuft' ELSE status END
        WHERE id=$1 AND status IN ('startet','stoppt') RETURNING *`,[a.id,image,start.laeuft])
      if (!fresh || fresh.status==='stoppt') await service.beenden(image)
    } catch (error) {
      report('Aufnahmestart nicht bestätigt',error)
      if (image) await service.beenden(image).catch(()=>{})
      await pool.query("UPDATE mitte.aufnahme SET status='stoppt' WHERE id=$1 AND status='startet'",[a.id])
    } finally {
      void trigger(a)
    }
  }

  async function edit(t,profile,input,guest) {
    const p=command.safeParse(input)
    assertThat(p.success && !profile.freigabe)
    const b=p.data,account=profile.id,admitted=t.kreis.includes(account) || guest
    if (b.aktion==='verbunden') {
      assertThat(admitted,404)
      const {rows:[a]}=await pool.query(`SELECT * FROM mitte.aufnahme WHERE termin=$1 AND ${active}`,[t.id])
      if (a && !a.beteiligte.includes(account)) await participate(a,await service.anwesende(a.raum))
      return show(t,account,guest)
    }
    if (b.aktion==='starten') {
      assertThat(admitted,404)
      await launch(t,account,b.vorher)
      return show(t,account,guest)
    }
    const a=await read(b.aufnahme,t.id)
    assertThat(a && (admitted || a.beteiligte.includes(account)),404)
    if (b.aktion==='beenden') {
      assertThat(a.von===account,403)
      const {rows:[stop]}=await pool.query(`UPDATE mitte.aufnahme SET status='stoppt'
        WHERE id=$1 AND ${active} RETURNING *`,[a.id])
      assertThat(stop,409)
      awake=true
      void trigger(a)
      if (stop.bildspur) await sync(stop).catch(error=>report('Aufnahme noch nicht beendet',error))
    }
    if (b.aktion==='loeschen') {
      assertThat(a.beteiligte.includes(account),403)
      const {rows:[route]}=await pool.query("UPDATE mitte.aufnahme SET status='geloescht' WHERE id=$1 AND status='fertig' RETURNING *",[a.id])
      assertThat(route || a.status==='geloescht',409)
      awake=true
      if (route) await pool.query(`UPDATE mitte.meldung SET original=NULL,stand='entfernt',entschieden=now(),
        begruendung='Aufnahme durch eine beteiligte Person gelöscht.' WHERE bereich='aufnahmen' AND eintrag=$1 AND stand='offen'`,[a.id])
      if (route) await purge(route).catch(error=>report('Aufnahme noch nicht gelöscht',error))
    }
    return show(t,account,guest)
  }

  async function send(t,profile,id,req,res,download=false) {
    assertThat(t.kreis.includes(profile.id),404)
    const a=nr.safeParse(id).success && await read(id,t.id)
    assertThat(a?.status==='fertig',404)
    assertThat(!(await pool.query("SELECT 1 FROM mitte.meldung WHERE bereich='aufnahmen' AND eintrag=$1 AND stand='offen' AND verdeckt",[id])).rowCount,404)
    return stream(a,req,res,download)
  }
  async function check(id,req,res) {
    const {rows:[a]}=await pool.query("SELECT * FROM mitte.aufnahme WHERE id=$1 AND status='fertig'",[id])
    assertThat(a,404)
    return stream(a,req,res,false)
  }
  async function stream(a,req,res,download) {
    const area=/^bytes=(?:\d+-\d*|-\d+)$/.test(req.headers.range||'')?req.headers.range:undefined
    const abort=new AbortController()
    res.once('close',()=>abort.abort())
    const r=await storage.strom(imageFile(a),area,abort.signal).catch(error=>{
      if (!abort.signal.aborted) throw error
    })
    if (!r) return
    if (r.status===416) {
      res.writeHead(416,{'Content-Range':'bytes */'+a.groesse})
      return res.end()
    }
    assertThat(r.inhalt,404)
    if (download) {
      const time=a.beginn.toISOString().slice(0,19).replaceAll(':','-')
      res.setHeader('Content-Disposition','attachment; filename="MITTE-Video-'+time+'Z-'+a.id.slice(0,8)+'.mp4"')
    }
    res.writeHead(r.bereich?206:200,{'Content-Type':'video/mp4','Accept-Ranges':'bytes','Content-Length':r.laenge,
      ...r.bereich && {'Content-Range':r.bereich}})
    if (req.method==='HEAD') {
      r.inhalt.destroy()
      return res.end()
    }
    // When seeking forward, the browser aborts the previous
    // request.
    await pipeline(r.inhalt,res).catch(()=>res.destroy())
  }

  // After connecting and during the recording, also consider those who join later.
  async function participate(a,accounts) {
    if (!accounts.some(k=>!a.beteiligte.includes(k))) return
    await pool.query(`UPDATE mitte.aufnahme SET beteiligte=ARRAY(
      SELECT DISTINCT unnest(beteiligte || $2::integer[])) WHERE id=$1 AND ${active}`,[a.id,accounts])
  }

  async function maintain(a) {
    if (a.aktiv) {
      // An error fetching the participants must not delay the stop.
      if (a.status!=='stoppt') await service.anwesende(a.raum).then(there=>participate(a,there)).catch(f=>report('Teilnahme nicht abgeglichen',f))
      return sync(a)
    }
    if (!['geloescht','fehlgeschlagen'].includes(a.status)) return
    if (!a.bereinigt_am) return purge(a)
    await pool.query("DELETE FROM mitte.aufnahme WHERE id=$1 AND status IN ('geloescht','fehlgeschlagen')",[a.id])
  }

  let run,round=0
  function interval(immediately=false) {
    if (!immediately && !awake && round++%12) return run
    run??=(async()=>{
      const {rows}=await pool.query(`SELECT a.*,a.${active} AS aktiv,
        extract(epoch FROM now()-a.beginn)::int AS laufzeit FROM mitte.aufnahme a JOIN mitte.termin t ON t.id=a.termin
        WHERE COALESCE((t.inhalt->>'live')::boolean,false)=$1 AND a.status<>'fertig'
          AND (a.bereinigt_am IS NULL OR a.bereinigt_am<=now()-interval '30 days') ORDER BY a.beginn`,[!!live])
      awake=rows.some(a=>a.aktiv)
      for (const a of rows) await maintain(a).catch(error=>report('Aufnahme nicht abgeglichen',error))
    })().catch(error=>report('Aufnahmen nicht abgeglichen',error)).finally(()=>{run=null})
    return run
  }
  return {zeigen: show,bearbeiten: edit,senden: send,pruefen: check,interval,
    async checkAdmission(event,confirmed) {
      assertThat(confirmed,409)
      const {rowCount}=await pool.query("SELECT 1 FROM mitte.aufnahme WHERE termin=$1 AND status='stoppt'",[event])
      assertThat(!rowCount,409)
    },
    warten:async()=>{await run;await Promise.all(starts)}}
}
