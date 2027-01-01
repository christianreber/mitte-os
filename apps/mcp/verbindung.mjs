import { fileURLToPath } from 'node:url'
import { Hinweis, laufzeit } from './sitzung.mjs'

const start=fileURLToPath(new URL('start.mjs',import.meta.url))
export const befehl=ursprung=>`node "${start}" anmelden ${ursprung}`
const meldungen={
  400:'MITTE OS hat die Angaben abgelehnt.',
  403:'Dafür fehlt dir die Berechtigung.',
  404:'Nicht gefunden.',
  409:'Der Stand hat sich gerade geändert. Bitte lies den Eintrag neu und versuche es erneut.',
  413:'Die Dateien sind zu groß. Möglich sind 10 MB je Datei und 25 MB insgesamt.'
}

export function verbindung(ursprung,ablage) {
  let stand=null
  let letzter=Promise.resolve(), naechsteVerlaengerung=0

  async function holen(pfad,{method='GET',profil,frist=45000,...optionen}={}) {
    const sitzung=ablage.lesen()
    if (!sitzung) throw abgemeldet()
    const lesend=method==='GET'
    let antwort
    try {
      antwort=await fetch(ursprung+pfad,{...optionen,method,redirect:'manual',signal:AbortSignal.timeout(frist),headers:{
        cookie:sitzung.keks,...!lesend && {origin:ursprung},...profil && {'X-Mitte-Profil':String(profil.id)},...optionen.headers
      }})
    } catch {
      throw new Hinweis(lesend?ursprung+' ist nicht erreichbar.':
        'Die Verbindung ist abgebrochen. Vielleicht wurde die Änderung trotzdem gespeichert. Bitte sieh nach, bevor du sie wiederholst.')
    }
    if (antwort.status===401 || antwort.headers.get('location')?.startsWith('/anmelden')) throw abgemeldet()
    if (antwort.status<400) return antwort
    const text=antwort.headers.get('content-type')?.startsWith('text/plain')?(await antwort.text()).trim():''
    throw Object.assign(new Hinweis(text.slice(0,300) || meldungen[antwort.status] || 'MITTE OS ist vorübergehend nicht erreichbar (Status '+antwort.status+').'),{status:antwort.status})
  }
  function abgemeldet() {
    stand=null
    return new Hinweis(`Du bist bei ${ursprung} nicht angemeldet. Bitte die Person, diesen Befehl selbst in einem Terminal auszuführen: ${befehl(ursprung)}\nFrage nicht nach Passwort oder Code. Danach geht es ohne Neustart weiter.`)
  }

  // Wie im Browser hält nur die Nutzung die Anmeldung am Leben, höchstens einmal pro halbe Stunde.
  // Scheitert das Verlängern, zählt trotzdem der eigentliche Auftrag.
  async function verlaengern(keks,profil) {
    const sitzung=ablage.lesen()
    if (sitzung?.keks!==keks || sitzung.bis-Date.now()>laufzeit-1800000 || Date.now()<naechsteVerlaengerung) return
    naechsteVerlaengerung=Date.now()+60000
    try {
      await holen('/api/sitzung',{method:'PUT',profil,frist:5000})
      // Inzwischen kann sich die Person ab- oder neu angemeldet haben.
      if (ablage.lesen()?.keks===keks) ablage.schreiben({keks,bis:Date.now()+laufzeit})
    } catch {}
  }

  async function lesen(frisch=false) {
    const keks=ablage.lesen()?.keks
    if (frisch || stand?.keks!==keks) stand=null
    const antwort=await holen('/api/stand'+(stand?'?seit='+encodeURIComponent(stand.version):''))
    if (antwort.status!==204) stand={keks,...await antwort.json()}
    if (!stand.daten) throw new Hinweis('Der Arbeitsbereich ist noch leer. Öffne MITTE OS bitte einmal im Browser: '+ursprung+'/os/')
    const {daten,profil,version,fassungen}=structuredClone(stand)
    daten.feedback??=[]
    await verlaengern(keks,profil)
    return {daten,profil,version,fassungen,ich:profil.name}
  }

  // Beide Dienste speichern unter derselben Adresse, aber verschieden: Staging einzelne Einträge,
  // der lokale Prototyp den ganzen Stand. Werkzeuge nennen deshalb nur ihre geänderten Einträge.
  async function versuchen(aendern,bilder) {
    const alles=await lesen()
    const {daten,profil,version,fassungen}=alles
    const {eintraege,ergebnis,auftrag}=aendern(alles)
    for (const [bereich,wert] of eintraege) if (!daten[bereich].includes(wert)) daten[bereich].push(wert)
    const paket=profil.staging?{bilder,aenderungen:eintraege.map(([bereich,wert])=>({bereich,fassung:fassungen[bereich+'/'+wert.id]||0,wert}))}:
      {version,daten,bilder}
    if (auftrag) paket.auftrag=auftrag
    try {
      const antwort=eintraege.length?await (await holen('/api/stand',{method:'PUT',profil,body:JSON.stringify(paket),
        headers:{'Content-Type':'application/json'}})).json():{}
      if (auftrag && antwort.auftrag?.kennung!==auftrag.kennung)
        throw new Hinweis('Der Server hat den Agentenauftrag nicht bestätigt. Bitte lies den Eintrag vor einem weiteren Versuch.')
      return {...alles,ergebnis,nummern:antwort.nummern||{},auftrag:antwort.auftrag}
    } catch (fehler) {
      // Bei anderem Aufgabentext die Freigabe zur Weitergabe erneut einholen.
      if (auftrag && fehler.status===409) throw new Hinweis('Die Aufgabe hat sich geändert. Lies sie neu und bestätige den Auftrag erneut.')
      throw fehler
    } finally { stand=null }
  }
  function schreiben(aendern,bilder=[]) {
    const auftrag=letzter.then(async()=>{
      for (let versuch=1;;versuch++) {
        try { return await versuchen(aendern,bilder) }
        // Fremde Änderungen gewinnen: Die eigene Änderung wird am neuen Stand erneut geprüft.
        catch (fehler) { if (fehler.status!==409 || versuch===4) throw fehler }
      }
    })
    letzter=auftrag.catch(()=>{})
    return auftrag
  }
  return {ursprung,holen,lesen,schreiben,vergessen:()=>{ stand=null }}
}
