import {marken} from './mobil-abgleich.mjs'
import {z} from 'zod'
import {einlass} from '../api/konferenz.mjs'
import {einladung} from '../api/einladung.mjs'
import {mediumSenden} from '../api/medien.mjs'
import {kalender} from '../api/termine.mjs'
import {bildLesen,persoenlichSpeichern,sitzungPruefen,umfrageErgebnis} from './daten.mjs'
import {lesenStand,seite,termin} from './mobil-lesen.mjs'
import {aendern} from './mobil-schreiben.mjs'
import {pruefe} from './regeln.mjs'

async function eingabe({req,headers,lesen,pool,profil},grenze=16384) {
  pruefe(headers['content-type']?.split(';')[0]==='application/json',415)
  const inhalt=await lesen(req,grenze)
  // Auch Anrufbeitritte und wiederholte Befehle ohne Schreibtransaktion absichern.
  await sitzungPruefen(pool,profil)
  const wert=JSON.parse(inhalt)
  pruefe(wert && typeof wert==='object' && !Array.isArray(wert))
  return wert
}

async function termineVerarbeiten(umgebung,id,teil) {
  const {profil,method,termine,url,konferenz,aufzeichnung,empfang,json,res,antwort,ursprung}=umgebung
  pruefe(termine,404)
  if (method==='GET') {
    if (!id) {
      const ansicht=url.searchParams.get('ansicht')
      pruefe([null,'naechste','aufnahmen','vergangen'].includes(ansicht) && url.searchParams.getAll('ansicht').length<=1)
      let liste=await termine.liste(profil.id)
      const zeit=t=>t.zeit??t.zeiten[0]
      const jetzt=Date.now()
      const vorbei=t=>t.abgesagt || (t.zeit??Math.max(...t.zeiten))+t.dauer*60000<=jetzt
      if (ansicht==='aufnahmen') {
        pruefe(aufzeichnung,404)
        liste=await aufzeichnung.abspielbareTermine(liste,profil.id)
      } else if (ansicht) liste=liste.filter(t=>!!vorbei(t)===(ansicht==='vergangen'))
      const richtung=ansicht==='vergangen' || ansicht==='aufnahmen'?-1:1
      return json(seite(url.searchParams,liste.sort((a,b)=>richtung*(zeit(a)-zeit(b)) || a.id.localeCompare(b.id)),termin))
    }
    const t=await termine.holen(id,profil.id)
    if (!teil) return json(termin(t))
    if (teil==='recordings') {
      pruefe(aufzeichnung,404)
      const parameter=url.searchParams
      if (!parameter.size) {
        const {aktiv,aufnahmen}=await aufzeichnung.zeigen(t,profil.id,false)
        return json({aktiv,aufnahmen})
      }
      pruefe(parameter.size===1 && parameter.has('aufnahme'))
      const aufnahme=z.uuid().parse(parameter.get('aufnahme'))
      // Bei einem fehlenden oder ungültigen Bereich niemals auf die gesamte
      // Datei zurückfallen. Jeder Abschnitt durchläuft die Web-Prüfungen.
      const bereich=/^bytes=(\d{1,15})-(\d{1,15})$/.exec(umgebung.headers.range??'')
      pruefe(bereich && +bereich[2]>=+bereich[1] && +bereich[2]-bereich[1]<2*1024*1024)
      return aufzeichnung.senden(t,profil,aufnahme,umgebung.req,res)
    }
    pruefe(teil==='calendar',404)
    pruefe(t.zeit,409)
    res.setHeader('Content-Disposition','attachment; filename="mitte.ics"')
    return antwort(200,kalender(t,ursprung,profil.mail,profil.id,undefined,true),'text/calendar; charset=utf-8')
  }
  if (method==='POST' && teil==='join') {
    const {aufnahme}=z.strictObject({aufnahme:z.boolean().optional()}).parse(await eingabe(umgebung))
    const t=await termine.holen(id,profil.id)
    await aufzeichnung?.einlassPruefen(id,aufnahme===true)
    return json(await einlass(t,profil,konferenz))
  }
  pruefe(!teil && method===(id?'PUT':'POST'),405)
  const befehl=await eingabe(umgebung)
  // Nur die im App-Vertrag angebotenen Aktionen freigeben. Die genauen Feldwerte,
  // Vorgängerstände, Termine und Rollen prüft dieselbe Fachlogik wie im Browser.
  if (!id) {
    z.uuid().parse(befehl.vorgang)
    pruefe(typeof befehl.fest==='boolean' && !('quelle' in befehl) && !('alle' in befehl))
  } else {
    pruefe(['antwort','teilnahme','festlegen','absagen'].includes(befehl.aktion))
    pruefe(!('werte' in befehl) && !('gaeste' in befehl))
    if (befehl.aktion==='teilnahme') befehl.vorher??=null
  }
  pruefe(konferenz || befehl.ort?.art!=='livekit',409)
  const vorher=id && empfang && ['festlegen','absagen'].includes(befehl.aktion)?await termine.holen(id,profil.id):null
  const gespeichert=await termine.schreiben(id,befehl,profil,false)
  if (vorher) await empfang.abgleichen(vorher,gespeichert)
  return json(termin(gespeichert))
}

async function anrufe(umgebung,id,teil) {
  const {direkt,profil,method,konto}=umgebung
  pruefe(direkt,404)
  if (method==='GET' && !teil) {
    // „aktuell“ ist keine Anruf-ID. Immer sofort antworten.
    return id?direkt.stand(id,profil.id):direkt.eingehend(profil.id,'aktuell')
  }
  pruefe(method==='POST',405)
  const befehl=await eingabe(umgebung,128)
  if (!id) {
    const {an}=z.strictObject({an:z.number().int().positive().max(2147483647)}).parse(befehl)
    konto.begrenzen('anruf:'+profil.id,30)
    return direkt.starten(profil,an)
  }
  z.strictObject({}).parse(befehl)
  if (teil==='join') return direkt.einlass(id,profil)
  pruefe(teil==='end',404)
  return direkt.beenden(id,profil.id)
}

export async function mobilDaten(umgebung) {
  const {req,res,pfad,method,profil,pool,json,online,speicher,termine,direkt,konferenz}=umgebung
  if (pfad==='/api/v1/home/read') {
    pruefe(method==='PUT',405)
    const {id}=z.strictObject({id:z.string().regex(/^[1-9]\d{0,18}$/)}).parse(await eingabe(umgebung,128))
    pruefe(BigInt(id)<=9223372036854775807n)
    await persoenlichSpeichern(pool,profil,{art:'post',nummern:[id]},async db=>{
      const hinweis=await db.query('SELECT 1 FROM mitte.hinweis WHERE konto=$1 AND id=$2',[profil.id,id])
      pruefe(hinweis.rowCount,404)
    })
    return umgebung.antwort(204)
  }
  const weg=/^\/api\/v1\/([a-z]+)(?:\/([a-f0-9-]+)(?:\/([a-z]+))?)?$/.exec(pfad)
  pruefe(weg,404)
  const [,route,id,teil]=weg
  online.melden(profil.id)
  if (route==='me' && !id && method==='GET') {
    const aktionen=['tasks','discussions','messages','polls','introductions']
    if (umgebung.bewerbung && profil.verwaltung) aktionen.push('applications')
    if (umgebung.aufzeichnung) aktionen.push('recordings')
    if (termine) aktionen.push('events')
    if (direkt) aktionen.push('calls')
    if (konferenz) aktionen.push('video')
    const stand=(await marken(pool,[profil.id],umgebung.live,umgebung.bewerbung)).get(profil.id)
    const [bilddaten,start,pushAktiv]=await Promise.all([
      pool.query("SELECT inhalt->>'foto' AS foto FROM mitte.eintrag WHERE bereich='profil' AND autor=$1",[profil.id]),
      umgebung.url.searchParams.get('start')==='1'?lesenStand(umgebung,'home'):undefined,
      umgebung.push?.aktiv(profil)
    ])
    const bild=bilddaten.rows[0]
    return json({id:profil.id,name:profil.name,verwaltung:profil.verwaltung,aktionen,stand,start,push:!!umgebung.push,pushAktiv,
      foto:/^[a-f0-9]{16}$/.test(bild?.foto)?bild.foto:undefined})
  }
  if (route==='applications') {
    const {bewerbung,links,url:{searchParams:p}}=umgebung
    pruefe(!id && bewerbung,404)
    if (method==='PUT') {
      pruefe(!p.size)
      return json(await bewerbung.mobilSchreiben(profil,await eingabe(umgebung,32768)))
    }
    pruefe(method==='GET',405)
    if (p.has('count')) {
      pruefe(p.size===1 && p.get('count')==='1')
      return json(await bewerbung.mobilLesen(profil,'anzahl'))
    }
    if (p.has('id')) {
      pruefe(p.size===1 && /^[1-9]\d{0,9}$/.test(p.get('id')))
      const b=await bewerbung.mobilLesen(profil,p.get('id'))
      if (b.zustand==='zugesagt' && !b.eingeladen) {
        const {titel,text}=einladung(links,profil.name)
        b.vorschau={titel,text}
      }
      return json(b)
    }
    for (const key of p.keys()) pruefe(['cursor','limit'].includes(key) && p.getAll(key).length===1)
    return json(seite(p,await bewerbung.mobilLesen(profil,null)))
  }
  if (route==='media') {
    pruefe(method==='GET' && !teil && /^[a-f0-9]{16}$/.test(id),404)
    const bild=await bildLesen(pool,profil,id,speicher)
    return mediumSenden(req,res,bild.format,bild.inhalt)
  }
  if (id) pruefe(z.uuid().safeParse(id).success,404)
  if (route==='events') return termineVerarbeiten(umgebung,id,teil)
  if (route==='calls') return json(await anrufe(umgebung,id,teil))
  if (route==='polls' && id && !teil) {
    pruefe(method==='GET' || method==='PUT',405)
    const parameter=umgebung.url.searchParams
    for (const key of parameter.keys()) pruefe(['bereich','nr'].includes(key) && parameter.getAll(key).length===1)
    const bereich=parameter.get('bereich')??'fragen'
    const nr=parameter.get('nr')??'0'
    pruefe(['fragen','aufgaben','nachrichten'].includes(bereich) && /^(0|[1-9]\d{0,7})$/.test(nr))
    pruefe(bereich!=='nachrichten' || nr==='0')
    const befehl=method==='PUT'?await eingabe(umgebung):undefined
    const {beendet,teilnahmen,eigene,ergebnis}=await umfrageErgebnis(pool,profil,id,befehl,bereich,Number(nr))
    return json({beendet,teilnahmen,eigene,ergebnis:ergebnis.map(({anzahl,personen})=>({
      anzahl,personen:personen?.filter(Boolean).map(p=>p.name)
    }))})
  }
  const schreiben=['tasks','discussions','messages'].includes(route)
  pruefe(schreiben || ['home','members','teams','projects','documents','decisions','search','polls'].includes(route),404)
  if (method==='GET') {
    pruefe(!teil,405)
    return json(await lesenStand(umgebung,route,id))
  }
  pruefe(schreiben && ['POST','PUT'].includes(method),405)
  return json(await aendern(umgebung,route,id,teil,await eingabe(umgebung,40*1024*1024)))
}
