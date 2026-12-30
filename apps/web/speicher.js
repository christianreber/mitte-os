// Die Sitzung gilt für den Browser, ungespeicherte Eingaben bleiben im Tab.
let verlassen=false
function zurStartseite(ziel='/') {
  verlassen=true
  systemhinweise.zuruecksetzen()
  document.body.replaceChildren()
  location.replace(ziel)
}
async function abmelden() {
  if (offen || schreibt) return hinweis('Bitte warte, bis deine Änderungen gespeichert sind.')
  try {
    const antwort=await fetch('/abmelden',{method:'POST'})
    if (!antwort.ok) throw new Error()
    zurStartseite()
  } catch {
    hinweis('Abmelden fehlgeschlagen. Bitte prüfe die Verbindung.')
  }
}
// Nur im sichtbaren Arbeitsbereich verlängern. Die regelmäßige Abfrage
// des Datenstands darf eine unbenutzte Sitzung nicht am Leben halten.
let verlaengerungLaeuft=false, naechsteVerlaengerung=0
async function sitzungVerlaengern() {
  if (verlassen || document.hidden || !profil().id || verlaengerungLaeuft) return
  verlaengerungLaeuft=true
  naechsteVerlaengerung=Date.now()+60000
  try {
    const antwort=await fetch('/api/sitzung',{method:'PUT',headers:{'X-Mitte-Profil':String(profil().id)}})
    if (antwort.status===401) return zurStartseite()
    if (antwort.ok) naechsteVerlaengerung=Date.now()+30*60*1000
  } catch {
    // Nach einer Unterbrechung beim nächsten Bedienen erneut versuchen.
  } finally {
    verlaengerungLaeuft=false
  }
}
window.addEventListener('pageshow',e=>{ if (e.persisted) sitzungVerlaengern() })
document.addEventListener('visibilitychange',sitzungVerlaengern)
function aktivitaet(e) {
  if (e.isTrusted && daten && !verlassen) {
    if (Date.now()-letzteAktion>30000) planen(0)
    letzteAktion=Date.now()
  }
  if (e.isTrusted && Date.now()>=naechsteVerlaengerung) sitzungVerlaengern()
}
for (const ereignis of ['pointerdown','keydown','wheel']) {
  document.addEventListener(ereignis,aktivitaet,{passive:true,capture:true})
}

let version=0, offen=false, schreibt=false, liest=false, konflikt=false
let grundstand=new Map(), fassungen={}, abgleich=0
const fachbereiche=['teams','projekte','aufgaben','fragen','dokumente','nachrichten','feedback']
function merken(stand) {
  if (!stand.profil.staging) return
  fassungen=stand.fassungen
  grundstand=new Map()
  for (const bereich of fachbereiche) {
    for (const wert of stand.daten[bereich]) grundstand.set(bereich+'/'+wert.id,JSON.stringify(wert))
  }
}

// Ein geöffneter Desktop bleibt bei Veröffentlichungen sonst auf der alten Oberfläche.
// Zwei gleiche Antworten abwarten, weil während des Wechsels beide Stände laufen können.
let angeboten, bestaetigt=false
function oberflaecheMerken(antwort) {
  const neu=antwort.headers.get('X-Mitte-Oberflaeche')
  bestaetigt=neu===angeboten && /^[0-9a-f]{20}$/.test(neu)
  angeboten=neu
}

function desktopAktualisieren() {
  const hier=document.documentElement.dataset.oberflaeche
  if (!bestaetigt || !hier || hier===angeboten) return
  if (!inDesktopApp()) return
  // Nur beim Lesen, nie im Editor. Nachladende Inhalte können die Lesestelle verschieben.
  if (seite==='frage' && (!$('#seite .austausch') || ![hauptteil,document.body].includes(document.activeElement) ||
      $('#seite [data-umfrage],#seite [data-terminbeitrag],#seite [data-bild]'))) return
  if (!['start','aufgaben','fragen','frage','abgeschlossen','gespeichert','entscheidungen','projekte'].includes(seite) ||
      Date.now()-letzteAktion<10000 || !window.getSelection().isCollapsed ||
      document.activeElement.matches('input,textarea,select,[contenteditable]') ||
      document.querySelector('body[data-anruf],:popover-open,dialog[open],details[open],iframe,video,audio,#profilmenue:not([hidden]),body.offen,[aria-haspopup][aria-expanded="true"]')) return
  if (hatLokalenEntwurf()) return
  try {
    // Auch bei veralteten Zwischenspeichern höchstens einmal je Ziel und Fenster laden.
    const merkmal='mitte-oberflaeche-'+angeboten
    const zuletzt=Number(sessionStorage.getItem('mitte-neuladen'))
    if (sessionStorage.getItem(merkmal) || Date.now()-zuletzt<120000) return
    if (seite==='frage') history.replaceState({...history.state,nachAktualisierung:leseposition()},'')
    sessionStorage.setItem(merkmal,'1')
    sessionStorage.setItem('mitte-neuladen',String(Date.now()))
  } catch { return }
  location.reload()
  return true
}

function hatLokalenEntwurf() {
  return objektEntwuerfe.size || [...notizen.values()].some(e=>e.wert || e.antwortAuf!==undefined) ||
    gemeinsam.hatEntwurf() || beitraege.hatEntwurf() || dokumentation.hatEntwurf() || bewerbungen.hatEntwurf() ||
    document.querySelector('[data-geaendert]')
}

async function laden(seit) {
  const headers=profil().id?{'X-Mitte-Profil':String(profil().id)}:{}
  const pfad=seit===undefined?'/api/stand?abgleich=1':'/api/stand?seit='+seit+'&abgleich=1&privat='+(profil().persoenlich?.stand||0)
  const antwort=await fetch(pfad,{headers})
  if (antwort.status===401) {
    zurStartseite()
    return null
  }
  if (antwort.status===412) {
    const {nurKonto}=await antwort.json()
    if (!nurKonto) throw new Error('Kontozugriff nicht verfügbar')
    if (!profil().id) await meldestelle.einstieg(nurKonto)
    else if (offen || schreibt || hatLokalenEntwurf()) {
      fehlerZeigen('Arbeitsbereich gesperrt. Sichere deinen Entwurf vor dem Neuladen.',()=>location.reload(),'Neu laden')
    } else location.reload()
    return false
  }
  if (!antwort.ok) throw new Error('Daten nicht verfügbar')
  oberflaecheMerken(antwort)
  if (antwort.status===204) return null
  const stand=await antwort.json()
  if (stand.basis!==undefined) {
    if (stand.basis!==seit || stand.profil.id!==profil().id) return laden()
    for (const bereich of fachbereiche) {
      const liste=stand.daten[bereich]
      for (const [i,wert] of liste.entries()) {
        if (typeof wert!=='string') continue
        const key=bereich+'/'+wert
        if (!grundstand.has(key) || fassungen[key]!==stand.fassungen[key]) return laden()
        liste[i]=JSON.parse(grundstand.get(key))
      }
    }
  }
  return stand
}

async function schreiben(paket) {
  const headers={'Content-Type':'application/json','X-Mitte-Profil':String(profil().id)}
  const pruefung=profil().virenpruefung && paket.bilder?.some(b=>!b.format.startsWith('image/'))
  const text=profil().virenpruefung==='lokal'?'Lokaler Test der Dateiprüfung …':'Dateien werden auf Schadsoftware geprüft …'
  const timer=pruefung?setTimeout(()=>hinweis(text),800):null
  try {
    return await fetch('/api/stand',{
      method:'PUT',headers,body:JSON.stringify(paket)
    })
  } finally {
    clearTimeout(timer)
    if (pruefung && $('#meldung').textContent===text) $('#meldung').textContent=''
  }
}

function dateifehler(antwort) {
  switch (antwort.headers?.get('X-Mitte-Dateipruefung')) {
    case 'fund': return 'Eine Datei wurde als möglicherweise schädlich erkannt. Entferne sie.'
    case 'format': return 'Eine Datei ließ sich nicht vollständig prüfen. Entferne oder ersetze sie.'
    case 'fehlt': return 'Die Virenprüfung ist noch nicht eingerichtet. Du kannst vorerst nur Bilder hochladen.'
    case 'unterbrochen': return 'Die Virenprüfung konnte nicht abgeschlossen werden. Bitte versuche es erneut.'
  }
}

async function profilSpeichern(felder) {
  if (schreibt || offen || konflikt) return 'Bitte warte, bis deine anderen Änderungen gespeichert sind.'
  schreibt=true
  try {
    const antwort=await fetch('/api/profil',{
      method:'PUT',headers:{'X-Mitte-Profil':String(profil().id)},body:felder
    })
    if (antwort.status===401) return zurStartseite()
    if (antwort.status===400) return await antwort.text() || 'Bitte überprüfe deine Angaben.'
    if (antwort.status===413) return 'Das Foto darf höchstens 10 MB groß sein.'
    if (antwort.status===409) return 'Dein Profil wurde inzwischen geändert. Lade die Seite neu und prüfe die aktuellen Angaben.'
    if (!antwort.ok) throw new Error()
    const ergebnis=await antwort.json()
    abgleich++
    const person=daten.konten.find(k=>k.konto===profil().id)
    person.ort=ergebnis.ort
    person.beitrag=ergebnis.beitrag
    person.foto=ergebnis.foto
    person.kontakt=ergebnis.kontakt
    if (!profil().staging && ergebnis.version===version+1) version=ergebnis.version
  } catch {
    return 'Das Profil konnte nicht gespeichert werden. Bitte versuche es erneut.'
  } finally {
    schreibt=false
    if (offen && !konflikt) speichern()
  }
}

async function paketBauen() {
  if (profil().staging) {
    const aenderungen=[]
    for (const bereich of fachbereiche) {
      for (const wert of daten[bereich]) {
        const key=bereich+'/'+wert.id, inhalt=JSON.stringify(wert)
        if (grundstand.get(key)!==inhalt) aenderungen.push({bereich,wert:JSON.parse(inhalt),fassung:fassungen[key]||0})
      }
    }
    const bilder=await Promise.all(beitraege.bildpaket(JSON.stringify(aenderungen)))
    return {aenderungen,bilder}
  }
  const inhalt=JSON.stringify(daten)
  return {version,daten:JSON.parse(inhalt),bilder:await Promise.all(beitraege.bildpaket(inhalt))}
}

function fehlerZeigen(text,aktion,beschriftung) {
  $('#speicherhinweis').hidden=false
  $('#speicherhinweis span').textContent=text
  $('#erneut').textContent=beschriftung
  $('#erneut').onclick=()=>aktion()
  $('#sicherung').hidden=!offen
}

async function starten() {
  try {
    let stand=await laden()
    if (!stand) return
    if (!stand.daten) {
      daten=ausgangslage()
      ;({projekte,fragen,aufgaben}=daten)
      kontenLaden(daten,stand.profil,stand.mitglieder)
      vorbereiten()
      const antwort=await schreiben(await paketBauen())
      // Beim ersten Start können zwei Tabs gleichzeitig die Beispiele anlegen.
      if (antwort.status===409) stand=await laden()
      else if (antwort.ok) stand={profil:stand.profil,daten,version:(await antwort.json()).version}
      else throw new Error('Arbeitsbereich konnte nicht angelegt werden')
    }
    daten=stand.daten
    ;({projekte,fragen,aufgaben}=daten)
    version=stand.version
    merken(stand)
    kontenLaden(daten,stand.profil)
  } catch {
    if (verlassen) return
    daten=null
    $('#seite').textContent='Der Arbeitsbereich konnte nicht geladen werden.'
    fehlerZeigen('Bitte prüfe die Verbindung.',()=>location.reload(),'Erneut versuchen')
    return
  }
  $('#seite').removeAttribute('aria-busy')
  wechselSeite()
  void sitzungVerlaengern()
  planen(2000)
  document.addEventListener('visibilitychange',zurueckImTab)
  window.addEventListener('pageshow',e=>{ if (e.persisted) zurueckImTab() })
  window.addEventListener('online',zurueckImTab)
}

let timer, letzteAktion=Date.now(), fehlerpause=0
function planen(ms) {
  clearTimeout(timer)
  timer=undefined
  if (!document.hidden && !verlassen) timer=setTimeout(()=>{
    timer=undefined
    void aktualisieren()
  },ms)
}
function zurueckImTab() {
  letzteAktion=Date.now()
  fehlerpause=0
  planen(0)
}
function wartezeit() {
  const ruhe=Date.now()-letzteAktion
  return fehlerpause || (ruhe<30000?2000:ruhe<120000?10000:30000)
}

function sichern(stimmeZurueck) {
  offen=true
  if (!schreibt && !konflikt) speichern(stimmeZurueck)
}

// Kommentare können gleichzeitig mit anderen Kommentaren oder einer Artikelversion eintreffen.
// Zwei konkurrierende Artikelversionen oder Korrekturen am selben Kommentar bleiben ein Konflikt.
async function artikelAbgleichen(paket) {
  if (offen || paket.aenderungen?.length!==1) return false
  const {bereich,wert,fassung}=paket.aenderungen[0]
  if (bereich!=='dokumente' || !fassung) return false
  const key='dokumente/'+wert.id
  const basis=JSON.parse(grundstand.get(key))
  const stand=await laden()
  if (offen || !stand || stand.profil.id!==profil().id || !(stand.fassungen[key]>fassung)) return false
  const aktuell=stand.daten.dokumente.find(d=>d.id===wert.id)
  const neu=wert.fassungen.slice(basis.fassungen.length)
  if (neu.length && aktuell.fassungen.length!==basis.fassungen.length) return false
  const anzahl=basis.kommentare?.length||0
  const eigene=(wert.kommentare||[]).slice(anzahl)
  const fremde=(aktuell.kommentare||[]).slice(anzahl)
  if (eigene.some(k=>fremde.some(f=>f.person===k.person && f.zeit===k.zeit))) return false
  const kommentare=[...(aktuell.kommentare||[]),...eigene]
  const unveraendert=(a,b)=>a.inhalt===b.inhalt && a.geloescht===b.geloescht
  for (let i=0;i<anzahl;i++) {
    if (unveraendert(wert.kommentare[i],basis.kommentare[i])) continue
    if (!unveraendert(kommentare[i],basis.kommentare[i])) return false
    kommentare[i]=wert.kommentare[i]
  }

  const artikel=daten.dokumente.find(d=>d.id===wert.id)
  artikel.fassungen=[...aktuell.fassungen,...neu]
  artikel.kommentare=kommentare
  grundstand.set(key,JSON.stringify(aktuell))
  fassungen[key]=stand.fassungen[key]
  return true
}

// Neue Antworten verändern keine früheren. Kreuzen sie sich mit Beiträgen anderer oder eines Bots, folgen sie darauf.
// Geht nur die Bestätigung verloren, steht der eigene Beitrag schon im Stand. Er wird nicht noch einmal gesendet.
async function antwortenAbgleichen(paket,versuche) {
  if (versuche>=5 || paket.aenderungen?.length!==1) return false
  const {bereich,wert,fassung}=paket.aenderungen[0]
  if (bereich!=='fragen' || !fassung) return false
  const key='fragen/'+wert.id
  const basis=JSON.parse(grundstand.get(key)), anzahl=basis.beitraege.length
  const nurNeues=f=>JSON.stringify({...f,zeit:0,beitraege:f.beitraege.slice(0,anzahl)})===JSON.stringify({...basis,zeit:0})
  if (wert.beitraege.length<=anzahl || !nurNeues(wert)) return false
  const stand=await laden()
  if (!stand || stand.profil.id!==profil().id || !(stand.fassungen[key]>fassung)) return false
  const aktuell=stand.daten.fragen.find(f=>f.id===wert.id), lokal=findeFrage(wert.id)
  if (!aktuell || istAbgeschlossen(aktuell) || !nurNeues(lokal)) return false
  const fremde=aktuell.beitraege.slice(anzahl), eigene=lokal.beitraege.slice(anzahl)
  if (eigene.some(b=>fremde.some(f=>f.person===b.person && f.inhalt===b.inhalt))) return false
  for (const b of eigene) if (b.antwortAuf>anzahl) b.antwortAuf+=fremde.length
  const zeit=lokal.zeit
  Object.assign(lokal,structuredClone(aktuell),{zeit})
  lokal.beitraege.push(...eigene)
  grundstand.set(key,JSON.stringify(aktuell))
  fassungen[key]=stand.fassungen[key]
  // Die eigene Antwort steht jetzt weiter unten. Nur der Verlauf ändert sich, ein neuer Entwurf bleibt.
  if (frage?.id===wert.id) zeichnen(true)
  return true
}

// Auch eine nachträglich korrigierte Antwort behält ihre Position.
// Nur den eigenen geänderten Wunsch auf den neuen Stand übertragen, nie erneut umschalten.
async function stimmenAbgleichen(paket,versuche) {
  if (paket.aenderungen?.length!==1) return false
  const {bereich,wert,fassung}=paket.aenderungen[0]
  if (bereich!=='fragen' || !fassung) return false
  const key='fragen/'+wert.id
  const stand=await laden()
  if (!stand || stand.profil.id!==profil().id || !(stand.fassungen[key]>fassung)) return false
  const aktuell=stand.daten.fragen.find(f=>f.id===wert.id)
  const lokal=findeFrage(wert.id)
  const basis=JSON.parse(grundstand.get(key))
  const stimmfelder=['zustimmung','ablehnung']
  const ohneStimmen=f=>JSON.stringify(f,(k,v)=>stimmfelder.includes(k)?undefined:v)
  const vorher=ohneStimmen(basis)
  const nurStimmen=ohneStimmen(lokal)===vorher
  // Inhaltliche Konflikte bleiben sichtbar. Eine neue Antwort darf sich mit fremden Stimmen kreuzen.
  if (!nurStimmen && (versuche>=3 || ohneStimmen(aktuell)!==vorher)) return false
  const neu=nurStimmen?structuredClone(aktuell):lokal
  if (nurStimmen && (istAbgeschlossen(aktuell) || versuche>=3)) {
    hinweis(istAbgeschlossen(aktuell)?'Die Diskussion wurde inzwischen abgeschlossen.':'Die Stimme konnte nicht gespeichert werden. Bitte versuche es erneut.')
  } else {
    const ich=profil().name
    function abgleichen(alt,eigen,server,ziel) {
      // Beide Listen bilden genau eine Wahl. Bei einem Wechsel auch die
      // Gegenrichtung aus einem anderen Fenster desselben Kontos entfernen.
      const wahl=eigeneStimme(eigen)
      const geaendert=wahl!==eigeneStimme(alt) && wahl!==eigeneStimme(server)
      for (const feld of stimmfelder) {
        const liste=server[feld]
        if (geaendert && eigen[feld]?.includes(ich)) ziel[feld]=[...(liste??[]),ich]
        else if (liste) ziel[feld]=geaendert?liste.filter(n=>n!==ich):liste
        else delete ziel[feld]
      }
    }
    abgleichen(basis,lokal,aktuell,neu)
    // Ein hier oder anderswo gelöschter Beitrag nimmt keine Stimmen mehr an.
    basis.beitraege.forEach((b,i)=>{
      if (!neu.beitraege[i].geloescht) abgleichen(b,lokal.beitraege[i],aktuell.beitraege[i],neu.beitraege[i])
    })
  }
  // Eine vor der ersten Stimme geschlossene Frage hat noch keine Liste.
  for (const feld of stimmfelder) if (!neu[feld]) delete lokal[feld]
  Object.assign(lokal,neu)
  grundstand.set(key,JSON.stringify(aktuell))
  fassungen[key]=stand.fassungen[key]
  return true
}

// Diskussionen, Entscheidungen und Projekte bleiben bis zur Bestätigung im Editor.
// Eine abgelehnte Datei lässt sich so entfernen, ohne andere Änderungen zu blockieren.
async function eintragUebertragen(bereich,wert,alt) {
  if (offen || schreibt || konflikt) return 'Bitte warte, bis deine anderen Änderungen gespeichert sind.'
  schreibt=true
  try {
    const key=bereich+'/'+wert.id
    const liste=daten[bereich]
    const text=bereich==='projekte'?wert.ziel:alt && wert.verlauf.length>alt.verlauf.length?wert.verlauf.at(-1).grund:wert.grund
    const bilder=await Promise.all(beitraege.bildpaket(text||''))
    const paket=profil().staging
      ? {aenderungen:[{bereich,wert,fassung:alt?fassungen[key]:0}],bilder}
      : {version,daten:{...daten,[bereich]:alt?liste.map(e=>e.id===wert.id?wert:e):[wert,...liste]},bilder}
    const antwort=await schreiben(paket)
    const hinweisDatei=dateifehler(antwort)
    if (hinweisDatei) return hinweisDatei
    if (antwort.status===412) return 'Nicht gesendet. Dein Entwurf bleibt hier. Bitte prüfe deine Einstellungen unter „Sicherheit“.'
    if (antwort.status===429) return 'Zu viele Versuche. Bitte warte zehn Minuten und versuche es erneut.'
    if (antwort.status===413) return 'Die Anhänge sind nach der Verarbeitung zu groß. Entferne oder verkleinere ein Bild und versuche es erneut.'
    if (antwort.status===409) return 'Der Stand hat sich geändert. Prüfe den aktuellen Eintrag vor einem weiteren Versuch.'
    if (antwort.status===401) return 'Deine Sitzung ist abgelaufen. Sichere deinen Entwurf vor der erneuten Anmeldung.'
    if (antwort.status===403) return 'Du kannst diesen Eintrag gerade nicht ändern.'
    if ([400,415,422].includes(antwort.status)) return 'Bitte prüfe deine Eingaben und die Dateien.'
    if (!antwort.ok) throw new Error()
    const ergebnis=await antwort.json()
    if (profil().staging) {
      if (!ergebnis.fassungen?.[key]) throw new Error()
      for (const [feld,i,,zeit] of ergebnis.zeiten?.[key]||[]) {
        const eintrag=feld?wert[feld][i]:wert
        eintrag.zeit=zeit
      }
      fassungen[key]=ergebnis.fassungen[key]
      grundstand.set(key,JSON.stringify(wert))
    } else version=ergebnis.version
    abgleich++
    if (alt) Object.assign(alt,wert)
    else {
      liste.unshift(wert)
      if (bereich==='projekte') profil().eigeneProjekte?.push(wert.id)
    }
    beitraege.bestaetigen(bilder)
  } catch {
    return 'Keine Bestätigung erhalten. Prüfe deine Verbindung und versuche es erneut.'
  } finally {
    schreibt=false
    if (offen && !konflikt) speichern()
    else planen(300)
  }
}

// Schnell aufeinanderfolgende Änderungen werden nacheinander bestätigt.
async function speichern(stimmeZurueck) {
  let versuche=0
  schreibt=true
  try {
    while (offen) {
      offen=false
      const paket=await paketBauen()
      if (paket.aenderungen?.length===0) {
        $('#speicherhinweis').hidden=true
        continue
      }
      const zurueck=stimmeZurueck
      stimmeZurueck=undefined
      const antwort=await schreiben(paket)
      if (antwort.status===401) return zurStartseite()
      if (antwort.status===412) {
        if (!offen && zurueck) {
          zurueck()
          hinweis('Deine Einstellungen haben sich geändert. Bitte versuche es erneut.')
          continue
        }
        offen=true
        // Ein Widerruf in einem zweiten Fenster darf den Entwurf weder löschen
        // noch automatisch mit der neuen Einstellung senden.
        konflikt=true
        fehlerZeigen('Arbeitsbereich gesperrt. Sichere deine Änderungen vor dem Neuladen.',()=>{
          offen=false
          location.reload()
        },'Neu laden')
        return
      }
      if (antwort.status===409 && ((!versuche && await artikelAbgleichen(paket)) || await antwortenAbgleichen(paket,versuche) || await stimmenAbgleichen(paket,versuche))) {
        versuche++
        offen=true
        continue
      }
      const hinweisDatei=dateifehler(antwort)
      if ((hinweisDatei && antwort.status===503) || antwort.status===429) {
        offen=true
        fehlerZeigen(hinweisDatei||'Zu viele Versuche. Bitte warte zehn Minuten.',sichern,'Erneut versuchen')
        return
      }
      if ([400,403,409,413,422].includes(antwort.status)) {
        konflikt=true
        offen=true
        const grund=antwort.status===413?'Die Übertragung ist zu groß. Insgesamt sind 40 MB möglich, davon bis zu 25 MB für Anhänge und 10 MB je Datei.':
          antwort.status===409?'Eine neuere Fassung liegt vor.':antwort.status===403?'Die Berechtigung fehlt.':'Bitte prüfe deine Eingaben und Anhänge.'
        fehlerZeigen((hinweisDatei||grund)+' Deine Änderungen wurden nicht gespeichert. Sichere sie vor dem Neuladen.',()=>{
          offen=false
          location.reload()
        },'Neu laden')
        return
      }
      if (antwort.status===503 && antwort.headers?.get('X-Mitte-Referenz')) {
        offen=true
        fehlerZeigen('Änderungen noch nicht gespeichert. Referenz '+antwort.headers.get('X-Mitte-Referenz'),sichern,'Erneut versuchen')
        return
      }
      if (!antwort.ok) throw new Error('Speichern fehlgeschlagen')
      const ergebnis=await antwort.json()
      abgleich++
      if (profil().staging) {
        Object.assign(fassungen,ergebnis.fassungen)
        for (const {bereich,wert} of paket.aenderungen) {
          if (bereich==='aufgaben' && ergebnis.nummern[wert.id]) {
            wert.nummer=ergebnis.nummern[wert.id]
            aufgaben.find(a=>a.id===wert.id).nummer=wert.nummer
          }
          // Eine weitere Eingabe während der Übertragung darf nicht verloren gehen.
          const key=bereich+'/'+wert.id
          const zeiten=ergebnis.zeiten?.[key]
          if (zeiten) {
            const lokal=daten[bereich].find(e=>e.id===wert.id)
            for (const [feld,i,vorher,zeit] of zeiten) for (const eintrag of [wert,lokal]) {
              const ziel=!feld?eintrag:feld==='hilfe'?eintrag?.hilfe:eintrag?.[feld]?.[i]
              if (ziel?.zeit===vorher) ziel.zeit=zeit
            }
          }
          grundstand.set(key,JSON.stringify(wert))
        }
        // Erst nach dem nächsten vollständigen Lesen sind auch parallele Änderungen sichtbar.
      } else version=ergebnis.version
      beitraege.bestaetigen(paket.bilder)
      $('#speicherhinweis').hidden=true
    }
  } catch {
    offen=true
    fehlerZeigen('Lokale Änderungen sind noch nicht gespeichert.',sichern,'Erneut versuchen')
  } finally {
    schreibt=false
    if (!offen) planen(versuche?0:300)
  }
}

function abgleichMoeglich() {
  return !verlassen && !document.hidden && !ausstehend && !schreibt && !offen && !konflikt &&
    !document.querySelector('.schreibfeld[aria-busy="true"], #passkeybereich[aria-busy="true"], #passkeybereich[data-bereit]') &&
    !document.querySelector('.termin-dialog[open], [data-terminantwort][data-eingabe], .umfragedialog[open], .anhangmenue:popover-open, :is(select:open), #aufgabenstart[open], #release-editor[open]') &&
    !document.querySelector('#nachweis:not(:empty), #einladungslink, #passkey-bestaetigung:not([hidden]), #konto-formular[data-geaendert], [data-abbruch]:not([hidden])') && !document.activeElement.closest('#konto-formular input:not([type=checkbox]), #passkeybereich input')
}

function aktualisieren() {
  // Auch ein Klick auf eine Mitteilung wartet auf einen bereits laufenden Abgleich.
  if (liest) return liest
  if (!abgleichMoeglich()) return planen(wartezeit())
  liest=standAktualisieren()
  return liest
}

async function standAktualisieren() {
  const vorher=version
  const vorgang=abgleich
  try {
    const stand=await laden(vorher)
    // Eine gesperrte Sitzung behält den Hinweis zum Sichern des Entwurfs.
    if (stand===false) return
    fehlerpause=0
    if (!abgleichMoeglich() || vorher!==version || vorgang!==abgleich) return
    if (desktopAktualisieren()) return
    $('#speicherhinweis').hidden=true
    if (stand && (stand.version>version || (stand.profil.persoenlich?.stand||0)>(profil().persoenlich?.stand||0))) {
      version=stand.version
      merken(stand)
      uebernehmen(stand.daten,stand.profil)
    }
  } catch {
    fehlerpause=Math.min(30000,fehlerpause*2 || 4000)
    if (abgleichMoeglich()) fehlerZeigen('Der Dienst ist nicht erreichbar.',zurueckImTab,'Erneut versuchen')
  } finally {
    liest=false
    if (timer===undefined) planen(vorgang!==abgleich?300:wartezeit())
  }
}

window.addEventListener('beforeunload',e=>{
  if (!verlassen && (schreibt || offen || [...objektEntwuerfe.values()].some(e=>e.frageId || e.projektId || e.fehler))) {
    e.preventDefault()
    e.returnValue=true
  }
})

function sicherungSpeichern(paket) {
  const link=document.createElement('a')
  link.download='mitte-ungespeicherte-aenderungen.json'
  link.href=URL.createObjectURL(new Blob([JSON.stringify(paket,null,2)],{type:'application/json'}))
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
document.querySelector('#sicherung').onclick=async()=>sicherungSpeichern(await paketBauen())
