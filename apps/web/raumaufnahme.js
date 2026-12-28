const umfang=ki=>'Aufgezeichnet werden Ton, Kamerabilder, Namen und geteilte Bildschirme. Der Chat gehört nicht dazu.'+
  (ki?' Mistral AI schreibt den Ton danach mit und fasst das Gespräch zusammen.':'')
const rechte=tage=>'Alle Eingeladenen des Termins können die Aufnahme ansehen. Nach '+tage+' Tagen wird sie gelöscht. Wer zugestimmt hat, kann sie jederzeit beenden und für alle löschen.'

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

// Der Dienst entscheidet über Zustimmung und Einlass. Diese Seite zeigt den Stand und fragt nach.
export function raumaufnahme(raum,pfad,headers,{melden,beenden}) {
  const holen=id=>document.getElementById(id)
  const frage=holen('aufnahmefrage'),start=holen('aufzeichnen'),stopp=holen('aufnahmestopp')
  const beitreten=holen('beitreten'),hinweis=holen('aufnahmehinweis')
  let stand=null,verbunden=false,ende=false,aus=false,uhr,gezeigt,vorbereitet,verfolgt,abfrage=0
  function schliessen() {
    frage.hidden=true
    frage.replaceChildren()
    gezeigt=vorbereitet=undefined
  }
  async function senden(befehl,fehler='Das hat nicht geklappt. Bitte versuche es erneut.') {
    try {
      const nr=++abfrage,neu=await abrufen(pfad,headers,befehl)
      if (nr===abfrage) anwenden(neu)
      return true
    } catch {
      if (!ende) melden(fehler)
      await aktualisieren()
      return false
    }
  }
  function anfragen() {
    const mit=ki=>()=>{
      schliessen()
      return senden({aktion:'anfragen',ki},'Die Aufnahme konnte nicht angefragt werden.')
    }
    vorbereitet=true
    fuellen(frage,'Gespräch aufzeichnen?',['Die Aufnahme beginnt, sobald alle Anwesenden zugestimmt haben. Wer später kommt, stimmt vor dem Beitritt zu.',rechte(stand.tage)],[
      ['Abbrechen',schliessen],
      ...stand.ki?[['Mit KI-Zusammenfassung',mit(true)]]:[],
      ['Zustimmung einholen',mit(false),true]
    ])
    frage.querySelector('.primaer').focus()
  }
  function anwenden(neu) {
    if (ende) return
    stand=neu
    const a=neu.aktiv,laeuft=a && a.status!=='angefragt'
    if (!verbunden) return
    // Ohne Zustimmung nimmt niemand an einem aufgezeichneten Gespräch teil.
    if (laeuft && !a.zugestimmt) return beenden('Dieses Gespräch wird aufgezeichnet. Du kannst erneut beitreten, wenn du zustimmst.')
    start.hidden=!neu.moeglich || !!a
    stopp.hidden=!laeuft
    holen('aufnahme').hidden=!laeuft && !raum.isRecording
    if (a && verfolgt!==a.id) {
      verfolgt=a.id
      melden('')
    }
    if (!a && verfolgt) {
      const ergebnis=neu.letzte?.id===verfolgt?neu.letzte.status:null
      verfolgt=undefined
      melden({abgelehnt:'Keine Aufnahme, Zustimmung fehlt',abgelaufen:'Keine Aufnahme, Zustimmung fehlt',
        fehlgeschlagen:'Die Aufnahme ist fehlgeschlagen'}[ergebnis]??'Aufnahme beendet, bald im Termin zu sehen')
    }
    if (a?.status!=='angefragt') {
      if (!vorbereitet || a) schliessen()
      return
    }
    const schluessel=a.id+a.zugestimmt
    if (gezeigt===schluessel) return
    schliessen()
    gezeigt=schluessel
    if (a.zugestimmt) return fuellen(frage,'Warten auf Zustimmung',['Die Aufnahme beginnt, sobald alle Anwesenden zugestimmt haben.'],
      neu.moeglich?[['Anfrage zurückziehen',()=>senden({aktion:'beenden',aufnahme:a.id})]]:[])
    fuellen(frage,'Darf dieses Gespräch aufgezeichnet werden?',[umfang(a.ki),rechte(neu.tage),
      'Die Zustimmung ist freiwillig. Lehnst du ab, geht das Gespräch ohne Aufnahme weiter. Dein Name wird dabei nicht genannt.'],[
      ['Ablehnen',()=>senden({aktion:'ablehnen',aufnahme:a.id})],
      ['Zustimmen',()=>senden({aktion:'zustimmen',aufnahme:a.id}),true]
    ])
  }
  async function aktualisieren() {
    clearTimeout(uhr)
    if (ende || aus) return
    const nr=++abfrage
    try {
      const neu=await abrufen(pfad,headers)
      if (nr===abfrage) anwenden(neu)
    } catch (fehler) {
      // Direkte Anrufe und Dienste ohne Aufnahmespeicher kennen den Weg nicht.
      if (fehler.status===404) aus=true
      if (verbunden && raum.isRecording && !stand?.aktiv?.zugestimmt) return beenden('Dieses Gespräch wird aufgezeichnet. Deine Zustimmung ließ sich nicht prüfen.')
    }
    clearTimeout(uhr)
    if (!ende && !aus && verbunden) uhr=setTimeout(aktualisieren,15000)
  }
  start.onclick=()=>frage.hidden?anfragen():schliessen()
  stopp.onclick=async()=>{
    stopp.disabled=true
    if (stand?.aktiv) await senden({aktion:'beenden',aufnahme:stand.aktiv.id},'Die Aufnahme konnte nicht beendet werden.')
    stopp.disabled=false
  }
  const {RoomEvent}=window.LivekitClient
  raum.on(RoomEvent.DataReceived,(_daten,person,_art,thema)=>{
    // Nur der Dienst sendet ohne Absender.
    if (!person && thema==='mitte.aufnahme') void aktualisieren()
  }).on(RoomEvent.RecordingStatusChanged,()=>{ if (verbunden) void aktualisieren() })
    .on(RoomEvent.Reconnected,()=>void aktualisieren())
  return {
    laeuft:()=>!!stand?.aktiv && stand.aktiv.status!=='angefragt',
    // Zeigt vor dem Beitritt, worauf man sich einlässt. Erst der zweite Klick stimmt genau dieser Aufnahme zu.
    async einlass() {
      await aktualisieren()
      const a=stand?.aktiv
      if (aus || !a || a.zugestimmt) return true
      if (gezeigt!==a.id) {
        gezeigt=a.id
        fuellen(hinweis,a.status==='angefragt'?'Dieses Gespräch soll aufgezeichnet werden':'Dieses Gespräch wird aufgezeichnet',
          [umfang(a.ki),rechte(stand.tage),'Ohne Zustimmung kannst du gerade nicht beitreten.'],[])
        beitreten.textContent='Zustimmen und beitreten'
        return false
      }
      return await senden({aktion:'zustimmen',aufnahme:a.id}) && (!stand.aktiv || stand.aktiv.zugestimmt)
    },
    async verbinden() {
      verbunden=true
      gezeigt=undefined
      hinweis.hidden=true
      await aktualisieren()
      return !ende
    },
    beenden() {
      ende=true
      clearTimeout(uhr)
      schliessen()
      hinweis.hidden=start.hidden=stopp.hidden=true
    }
  }
}

// Gäste ohne Einladung sehen den Termin nicht. Ihre Zustimmung widerrufen sie über den Anruflink.
export async function gastaufnahmen(pfad,headers,feld) {
  async function zeichnen(stand) {
    const eigene=stand.aufnahmen.filter(a=>a.loeschbar)
    feld.hidden=!eigene.length
    if (!eigene.length) return feld.replaceChildren()
    fuellen(feld,'Du bist in einer Aufnahme zu hören',['Du kannst deine Zustimmung widerrufen. Die Aufnahme und ihre Zusammenfassung werden dann für alle gelöscht.'],
      eigene.map(a=>['Aufnahme vom '+new Date(a.beginn).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'})+' löschen',async()=>{
        try { await zeichnen(await abrufen(pfad,headers,{aktion:'loeschen',aufnahme:a.id})) }
        catch { feld.querySelector('p').textContent='Das Löschen hat nicht geklappt. Bitte versuche es erneut.' }
      }]))
  }
  try { await zeichnen(await abrufen(pfad,headers)) } catch { feld.hidden=true }
}
