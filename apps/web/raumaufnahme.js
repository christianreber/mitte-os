async function abrufen(pfad,headers,befehl) {
  const r=await fetch(pfad+'/aufnahme',{headers:{...headers,...befehl && {'Content-Type':'application/json'}},
    ...befehl && {method:'POST',body:JSON.stringify(befehl)},signal:AbortSignal.timeout(15000)})
  if (!r.ok) throw Object.assign(new Error(),{status:r.status})
  return r.json()
}

function fuellen(feld,titel,absaetze,tasten) {
  const kopf=document.createElement('h2')
  kopf.textContent=titel
  feld.replaceChildren(kopf,...absaetze.map(text=>{
    const p=document.createElement('p')
    p.textContent=text
    return p
  }))
  const reihe=document.createElement('div')
  for (const [name,aktion,wichtig] of tasten) {
    const taste=document.createElement('button')
    taste.textContent=name
    if (wichtig) taste.className='primaer'
    taste.onclick=async()=>{
      for (const b of reihe.children) b.disabled=true
      await aktion()
      for (const b of reihe.children) b.disabled=false
    }
    reihe.append(taste)
  }
  if (tasten.length) feld.append(reihe)
  feld.hidden=false
}

export function raumaufnahme(raum,pfad,headers,{melden,beenden}) {
  const holen=id=>document.getElementById(id)
  const frage=holen('aufnahmefrage'),start=holen('aufzeichnen'),stopp=holen('aufnahmestopp')
  const beitreten=holen('beitreten'),hinweis=holen('aufnahmehinweis'),anzeige=holen('aufnahme')
  const jetzt=holen('aufnahmestart'),aktiviert=!!document.body.dataset.aufnahmen
  let stand,verbunden=false,ende=false,uhr,gezeigt=false,abfrage=0,sendet=false
  const sichtbar=()=>!!stand?.aktiv || !!raum.isRecording

  function ausblenden() {
    const fokus=frage.contains(document.activeElement)
    frage.hidden=true
    start.setAttribute('aria-expanded','false')
    if (fokus && !start.hidden) start.focus({preventScroll:true})
  }
  function fragen() {
    gezeigt=true
    frage.hidden=false
    start.setAttribute('aria-expanded','true')
  }
  function anwenden(neu) {
    const bisher=stand?.aktiv
    stand=neu
    const a=neu.aktiv
    if (!verbunden) {
      hinweis.hidden=false
      hinweis.querySelector('h2').textContent=a?'Dieses Gespräch wird aufgezeichnet':'Aufnahmen in diesem Gespräch'
      return
    }
    anzeige.hidden=!sichtbar()
    const beschriftung=a?.status==='stoppt'?'Aufnahme wird beendet …':a?.status==='startet'?'Aufnahme startet …':'Aufnahme läuft'
    if (anzeige.title!==beschriftung) anzeige.title=anzeige.firstElementChild.textContent=beschriftung
    anzeige.classList.toggle('wartet',!!a && a.status!=='laeuft')
    stopp.hidden=!a?.eigene
    if (a?.eigene) stopp.textContent=a.status==='stoppt'?'Wird gestoppt …':'Aufnahme stoppen'
    stopp.disabled=sendet || a?.status==='stoppt'
    start.hidden=!neu.moeglich || sichtbar()
    if (start.hidden) {
      gezeigt=true
      ausblenden()
    } else if (!gezeigt) fragen()
    if (bisher && !a) melden(neu.letzte?.status==='fehlgeschlagen'?'Die Aufnahme ist fehlgeschlagen.':'Aufnahme beendet.')
  }
  function planen() {
    clearTimeout(uhr)
    if (!ende && aktiviert) uhr=setTimeout(aktualisieren,['startet','stoppt'].includes(stand?.aktiv?.status)?1000:10000)
  }
  async function aktualisieren() {
    if (ende || !aktiviert || sendet) return
    const nr=++abfrage
    try {
      const neu=await abrufen(pfad,headers)
      if (!ende && nr===abfrage) anwenden(neu)
    } catch {
      if (ende || nr!==abfrage) return
      if (raum.isRecording) {
        anzeige.hidden=false
        start.hidden=true
        ausblenden()
      }
      if (verbunden) melden('Aufnahmestatus wird erneut geprüft.')
    }
    planen()
  }
  async function senden(befehl) {
    if (sendet || ende) return
    sendet=true
    ++abfrage
    jetzt.disabled=stopp.disabled=true
    try {
      const neu=await abrufen(pfad,headers,befehl)
      if (ende) return
      sendet=false
      anwenden(neu)
    } catch {
      if (ende) return
      sendet=false
      melden('Der Aufnahmestatus ist unklar. Bitte prüfe die Anzeige.')
      await aktualisieren()
    } finally {
      sendet=false
      jetzt.disabled=false
      stopp.disabled=stand?.aktiv?.status==='stoppt'
      planen()
    }
  }

  holen('aufnahmeausblenden').onclick=holen('aufnahmespaeter').onclick=ausblenden
  start.setAttribute('aria-controls',frage.id)
  start.setAttribute('aria-expanded','false')
  start.onclick=()=>{
    if (!frage.hidden) return ausblenden()
    fragen()
    jetzt.focus({preventScroll:true})
  }
  frage.onkeydown=e=>{
    if (e.key==='Escape') {
      e.stopPropagation()
      ausblenden()
    }
  }
  jetzt.onclick=()=>senden({aktion:'starten',vorher:stand?.letzte?.id??null})
  stopp.onclick=()=>{
    if (stand?.aktiv?.eigene) void senden({aktion:'beenden',aufnahme:stand.aktiv.id})
  }
  const {RoomEvent}=window.LivekitClient
  raum.on(RoomEvent.DataReceived,(_daten,person,_art,thema)=>{
    if (!person && thema==='mitte.aufnahme') void aktualisieren()
  }).on(RoomEvent.RecordingStatusChanged,()=>{ if (verbunden) void aktualisieren() })
    .on(RoomEvent.Reconnected,()=>void aktualisieren())
  return {
    laeuft:()=>!!stand?.aktiv,
    async vorbereiten() {
      if (!aktiviert) return
      fuellen(hinweis,'Aufnahmen in diesem Gespräch',[
        'Alle im Gespräch können eine Aufnahme starten. Mit dem Beitritt stimmst du der Aufnahme von Ton, Bild, Namen und Bildschirmfreigaben zu. Der Chat bleibt außen vor.',
        'Die Eingeladenen können das Video 30 Tage ansehen. Nur wer startet, kann stoppen. Wer dabei war, kann das Video für alle löschen.'
      ],[])
      beitreten.textContent='Zustimmen und beitreten'
      beitreten.setAttribute('aria-describedby',hinweis.id)
      await aktualisieren()
    },
    async verbinden() {
      if (!aktiviert) return true
      clearTimeout(uhr)
      ++abfrage
      try {
        const neu=await abrufen(pfad,headers,{aktion:'verbunden'})
        if (ende) return false
        verbunden=true
        anwenden(neu)
        planen()
        return true
      } catch {
        beenden('Der Aufnahmestatus ließ sich nicht prüfen. Bitte tritt erneut bei.')
        return false
      }
    },
    beenden() {
      ende=true
      clearTimeout(uhr)
      hinweis.hidden=frage.hidden=start.hidden=stopp.hidden=anzeige.hidden=true
    }
  }
}

// Gäste ohne Einladung sehen den Termin nicht. Ihre Zustimmung widerrufen sie über den Anruflink.
export async function gastaufnahmen(pfad,headers,feld) {
  async function zeichnen(stand) {
    const eigene=stand.aufnahmen.filter(a=>a.loeschbar)
    feld.hidden=!eigene.length
    if (!eigene.length) return feld.replaceChildren()
    fuellen(feld,'Du bist in einer Aufnahme zu hören',['Du kannst deine Zustimmung widerrufen. Das Video wird dann für alle gelöscht.'],
      eigene.map(a=>['Aufnahme vom '+new Date(a.beginn).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'})+' löschen',async()=>{
        try { await zeichnen(await abrufen(pfad,headers,{aktion:'loeschen',aufnahme:a.id})) }
        catch { feld.querySelector('p').textContent='Das Löschen hat nicht geklappt. Bitte versuche es erneut.' }
      }]))
  }
  try { await zeichnen(await abrufen(pfad,headers)) } catch { feld.hidden=true }
}
