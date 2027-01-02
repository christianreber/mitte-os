import { fileURLToPath } from 'node:url'
import { Notice, runtime } from './session.mjs'

const start=fileURLToPath(new URL('start.mjs',import.meta.url))
export const command=origin=>`node "${start}" anmelden ${origin}`
const reports={
  400:'MITTE OS hat die Angaben abgelehnt.',
  403:'Dafür fehlt dir die Berechtigung.',
  404:'Nicht gefunden.',
  409:'Der Stand hat sich gerade geändert. Bitte lies den Eintrag neu und versuche es erneut.',
  413:'Die Dateien sind zu groß. Möglich sind 10 MB je Datei und 25 MB insgesamt.'
}

export function connection(origin,store) {
  let state=null
  let last=Promise.resolve(), nextExtension=0

  async function fetchData(path,{method='GET',profil: profile,frist: deadline=45000,...options}={}) {
    const session=store.lesen()
    if (!session) throw signedOut()
    const reading=method==='GET'
    let reply
    try {
      reply=await fetch(origin+path,{...options,method,redirect:'manual',signal:AbortSignal.timeout(deadline),headers:{
        cookie:session.keks,...!reading && {origin:origin},...profile && {'X-Mitte-Profil':String(profile.id)},...options.headers
      }})
    } catch {
      throw new Notice(reading?origin+' ist nicht erreichbar.':
        'Die Verbindung ist abgebrochen. Vielleicht wurde die Änderung trotzdem gespeichert. Bitte sieh nach, bevor du sie wiederholst.')
    }
    if (reply.status===401 || reply.headers.get('location')?.startsWith('/anmelden')) throw signedOut()
    if (reply.status<400) return reply
    const text=reply.headers.get('content-type')?.startsWith('text/plain')?(await reply.text()).trim():''
    throw Object.assign(new Notice(text.slice(0,300) || reports[reply.status] || 'MITTE OS ist vorübergehend nicht erreichbar (Status '+reply.status+').'),{status:reply.status})
  }
  function signedOut() {
    state=null
    return new Notice(`Du bist bei ${origin} nicht angemeldet. Bitte die Person, diesen Befehl selbst in einem Terminal auszuführen: ${command(origin)}\nFrage nicht nach Passwort oder Code. Danach geht es ohne Neustart weiter.`)
  }

  // As in the browser, only use keeps the login alive, at most once every half hour. If renewal
  // fails, the actual request still counts.
  async function extend(cookie,profile) {
    const session=store.lesen()
    if (session?.keks!==cookie || session.bis-Date.now()>runtime-1800000 || Date.now()<nextExtension) return
    nextExtension=Date.now()+60000
    try {
      await fetchData('/api/sitzung',{method:'PUT',profil: profile,frist:5000})
      // In the meantime the person may have logged out or logged in
      // again.
      if (store.lesen()?.keks===cookie) store.schreiben({keks: cookie,bis:Date.now()+runtime})
    } catch {}
  }

  async function read(fresh=false) {
    const cookie=store.lesen()?.keks
    if (fresh || state?.keks!==cookie) state=null
    const reply=await fetchData('/api/stand'+(state?'?seit='+encodeURIComponent(state.version):''))
    if (reply.status!==204) state={keks: cookie,...await reply.json()}
    if (!state.daten) throw new Notice('Der Arbeitsbereich ist noch leer. Öffne MITTE OS bitte einmal im Browser: '+origin+'/os/')
    const {daten: data,profil: profile,version,fassungen: revisions}=structuredClone(state)
    data.feedback??=[]
    await extend(cookie,profile)
    return {daten: data,profil: profile,version,fassungen: revisions,ich:profile.name}
  }

  // Both services save at the same address, but differently: staging saves individual entries,
  // the local prototype the whole state. Tools therefore only name their changed entries.
  async function attempt(change,images) {
    const everything=await read()
    const {daten: data,profil: profile,version,fassungen: revisions}=everything
    const {eintraege: entries,ergebnis: result}=change(everything)
    for (const [area,value] of entries) if (!data[area].includes(value)) data[area].push(value)
    const pkg=profile.staging?{bilder: images,aenderungen:entries.map(([area,value])=>({bereich: area,fassung:revisions[area+'/'+value.id]||0,wert: value}))}:
      {version,daten: data,bilder: images}
    try {
      const reply=entries.length?await (await fetchData('/api/stand',{method:'PUT',profil: profile,body:JSON.stringify(pkg),
        headers:{'Content-Type':'application/json'}})).json():{}
      return {...everything,ergebnis: result,nummern:reply.nummern||{}}
    } finally { state=null }
  }
  function write(change,images=[]) {
    const job=last.then(async()=>{
      for (let retry=1;;retry++) {
        try { return await attempt(change,images) }
        // Other people's changes win: one's own change is checked again against the new
        // state.
        catch (error) { if (error.status!==409 || retry===4) throw error }
      }
    })
    last=job.catch(()=>{})
    return job
  }
  return {ursprung: origin,holen: fetchData,lesen: read,schreiben: write,forget:()=>{ state=null }}
}
