// Private Änderungen laufen unabhängig von den Fassungen gemeinsamer Beiträge.
const persoenlich=()=>profil().persoenlich||{}
const gemerkt=f=>persoenlich().gemerkt?.includes(f.id)??false
const abonniert=f=>!persoenlich().stumm?.includes(f.id) && (
  persoenlich().abos?.includes(f.id) || f.person===profil().name || f.beitraege.some(b=>b.person===profil().name)
)
// Zu gelöschten Kommentaren gibt es nichts mehr zu lesen.
function kommentarEntfernt(h) {
  const nummer=kommentarNummer(h)
  if (!nummer) return false
  const [bereich,kennung]=postThema(h.ziel).split('/')
  const e=({frage:fragen,aufgabe:aufgaben,wissen:daten.dokumente,feedback:daten.feedback})[bereich]?.find(e=>e.id===kennung)
  return !!(e?.beitraege??e?.kommentare)?.[nummer-1]?.geloescht
}
const imPosteingang=()=> (profil().hinweise||[]).filter(h=>h.art!=='direkt' && !kommentarEntfernt(h)).slice(0,100)
// Ein Artikel und seine Kommentare teilen ein Thema. Eine Entscheidung bleibt
// auch bei derselben Kennung von der zugrunde liegenden Frage getrennt.
const postThema=ziel=>ziel.split('?')[0].split('/').slice(0,2).join('/')
const kommentarNummer=h=>Number(new URLSearchParams(h.ziel.split('?')[1]).get('kommentar'))
function erwaehnteStellen(hinweise) {
  return [...new Set(hinweise.filter(h=>h.art==='erwaehnung').map(kommentarNummer))].sort((a,b)=>a-b)
}
function istNeu(h) {
  return nachrichtenregeln.istNeuHinweis(profil(),h)
}
const neuePost=()=>imPosteingang().filter(istNeu)
let ausstehend=0
async function persoenlichSpeichern(befehl) {
  const konto=profil().id
  ausstehend++
  try {
    const antwort=await fetch('/api/persoenlich',{
      method:'PUT',keepalive:true,body:JSON.stringify(befehl),
      headers:{'Content-Type':'application/json','X-Mitte-Profil':String(konto)}
    })
    if (antwort.status===401) return zurStartseite()
    if (!antwort.ok) throw new Error()
    const stand=await antwort.json()
    if (profil().id!==konto) return false
    if ((stand.stand||0)>=(persoenlich().stand||0)) {
      abgleich++
      profil().persoenlich=stand
      // Lesestatus darf weder ein offenes Formular noch den Scrollpunkt verändern.
      if (['start','fragen','abgeschlossen','gespeichert'].includes(seite)) zeichnen()
      else leiste()
      systemhinweise.abgleichen(gemeinsam.lesestand())
    }
    return true
  } catch {
    hinweis('Die persönliche Änderung konnte nicht gespeichert werden. Bitte versuche es erneut.')
    return false
  } finally { ausstehend-- }
}

function ersteUngelesene(f) {
  const ab=persoenlich().gelesen?.[f.id]||0
  const ich=profil().name
  for (let i=ab;i<f.beitraege.length;i++) if (f.beitraege[i].person!==ich && !f.beitraege[i].geloescht) return i
  return -1
}

function neueAntworten(f,erste) {
  if (erste<0) return 0
  const ich=profil().name
  let anzahl=1
  for (let i=erste+1;i<f.beitraege.length;i++) if (f.beitraege[i].person!==ich && !f.beitraege[i].geloescht) anzahl++
  return anzahl
}

// Nur tatsächlich sichtbare Antworten zählen. Beim schnellen Scrollen entsteht
// ein einziger Schreibvorgang. Ein älterer Tab darf den Lesestand nicht zurücksetzen.
let beobachter, lesetimer, lesemarke
let feldgroesse
function gelesenMelden() {
  clearTimeout(lesetimer)
  if (!lesemarke) return
  const {id,anzahl}=lesemarke
  lesemarke=null
  if (anzahl>(persoenlich().gelesen?.[id]||0)) void persoenlichSpeichern({art:'gelesen',id,anzahl})
}
function lesenBeobachten() {
  beobachter?.disconnect()
  feldgroesse?.disconnect()
  feldgroesse=null
  if (lesemarke && (seite!=='frage' || id!==lesemarke.id)) gelesenMelden()
  if (seite!=='frage' || !frage || document.hidden) return
  let anzahl=ersteUngelesene(frage)
  if (anzahl<0) return
  // Das mitwachsende Schreibfeld verdeckt den unteren Teil des Lesebereichs.
  const feld=$('#beitrag')
  const feldhoehe=feld?.offsetHeight||0
  if (feld) {
    feldgroesse=new ResizeObserver(()=>{
      if (feld.offsetHeight!==feldhoehe) requestAnimationFrame(()=>{
        if (feld.isConnected && feld.offsetHeight!==feldhoehe) lesenBeobachten()
      })
    })
    feldgroesse.observe(feld)
  }
  const eintraege=alle('.austausch .beitragszeile')
  // Ein Direktlink auf eine späte Antwort darf übersprungene Beiträge nicht als gelesen melden.
  const kennung=frage.id, gesehen=new Set()
  beobachter=new IntersectionObserver(sichtbar=>{
    if (document.hidden || seite!=='frage' || id!==kennung) return
    for (const e of sichtbar) {
      if (e.isIntersecting && e.intersectionRect.height>0 && e.target.isConnected) gesehen.add(e.target)
    }
    const vorher=anzahl
    while (anzahl<eintraege.length && (gesehen.has(eintraege[anzahl]) || frage.beitraege[anzahl].person===profil().name || frage.beitraege[anzahl].geloescht)) anzahl++
    if (anzahl<=Math.max(vorher,lesemarke?.anzahl||0,persoenlich().gelesen?.[id]||0)) return
    lesemarke={id,anzahl}
    clearTimeout(lesetimer)
    lesetimer=setTimeout(gelesenMelden,350)
  },{root:hauptteil,rootMargin:`0px 0px -${feldhoehe}px 0px`,threshold:0.001})
  eintraege.slice(anzahl).forEach(el=>beobachter.observe(el))
}
// Nur den Stand beim Öffnen bestätigen. Auch ein Hintergrundtab darf beim
// Sichtbarwerden keine inzwischen eingetroffenen Hinweise mitnehmen.
let offenePost
function zielGelesen() {
  offenePost=null
  if (seite==='neuigkeiten' && persoenlich().neuigkeiten!==aktuelleVersion) {
    offenePost={art:'neuigkeiten',version:aktuelleVersion}
  } else {
    if (!['aufgabe','frage','entscheidung','projekt','wissen','feedback'].includes(seite) || !id || id==='neu') return
    if (reiter==='bearbeiten' || (seite==='wissen' && reiter && reiter!=='kommentare')) return
    const thema=seite+'/'+id
    if (!zieltitel(thema)) return
    const nummer=new URLSearchParams(location.search).get('kommentar')
    if (nummer && !document.querySelectorAll('.austausch .beitragszeile')[Number(nummer)-1]) return
    const nummern=neuePost().filter(h=>postThema(h.ziel)===thema).map(h=>h.id)
    if (nummern.length) offenePost={art:'post',nummern}
  }
  sichtbarePostMelden()
}
function sichtbarePostMelden() {
  if (document.hidden || !offenePost) return
  const befehl=offenePost
  offenePost=null
  void persoenlichSpeichern(befehl)
}
document.addEventListener('visibilitychange',()=>{
  if (!daten) return
  if (document.hidden) gelesenMelden()
  else sichtbarePostMelden()
  lesenBeobachten()
})
window.addEventListener('pagehide',gelesenMelden)

function frageMerken(f) {
  const taste=(art,gesetzt,titel,aktiv)=>`<button type="button" class="weiter" data-privat="${art}" aria-pressed="${gesetzt}" aria-label="${titel}" title="${gesetzt?aktiv:titel}">
    ${icon(art==='gemerkt'?'lesezeichen':'glocke',16)}<span>${gesetzt?aktiv:titel}</span></button>`
  return `<div class="merkaktionen">${taste('gemerkt',gemerkt(f),'Speichern','Gespeichert')}
    ${taste('abos',abonniert(f),'Abonnieren','Abonniert')}</div>`
}
function zieltitel(ziel) {
  const [bereich,kennung]=ziel.split('?')[0].split('/')
  if (bereich==='aufgabe') {
    const a=aufgaben.find(a=>a.id===kennung)
    if (a) return kuerzel(a)+' · '+a.titel
  }
  if (bereich==='entscheidung') return findeFrage(kennung)?.verlauf.at(-1)?.ergebnis
  if (bereich==='frage') return findeFrage(kennung)?.titel
  if (bereich==='projekt') return findeProjekt(kennung)?.titel
  if (bereich==='feedback') return daten.feedback.find(t=>t.id===kennung)?.titel
  if (bereich==='wissen') return dokumentation.titel(kennung)
}
function hinweisliste(liste) {
  return `<div class="liste postliste">${liste.map(h=>{
    const titel=zieltitel(h.ziel)
    const nachricht=h.art==='direkt' && new URLSearchParams(h.ziel.split('?')[1]).get('nachricht')
    const gruppe=nachricht && Array.isArray(daten.nachrichten.find(m=>m.id===nachricht)?.an)
    const betreff=gruppe?'Du hast eine neue Gruppennachricht':h.art==='diskussion' && findeFrage(h.ziel.split('/')[1])?.vorstellung?'Neue Vorstellung':h.betreff
    return `<a class="reihe ${istNeu(h)?'ungelesen':''}" href="/os/${text(h.ziel)}">
      ${icon(({erwaehnung:'person',zuweisung:'aufgaben',antwort:'chat',artikel:'buch',entscheidung:'entscheidung',diskussion:'diskussion',projekt:'projekte'})[h.art]||'post',17)}
      <span class="beschreibung"><strong>${text(titel||betreff)}</strong>${titel?`<small>${text(betreff)}</small>`:''}</span>
      <small>${abstand(h.zeit)}</small></a>`
  }).join('')}</div>`
}
function mailauswahl() {
  const {mail={}}=persoenlich()
  function option(name,titel) {
    const aktiv=mail && typeof mail==='object' && !Array.isArray(mail) && ((name!=='morgen' && !Object.hasOwn(mail,name)) || mail[name]===true)
    return `<label><input type="checkbox" data-mail="${name}" ${aktiv?'checked':''}>${titel}</label>`
  }
  return `<section class="mailwahl"><h2>Sofort per E-Mail</h2>
    ${option('direkt','Direkt- und Gruppennachrichten')}${option('erwaehnung','Persönliche Erwähnungen')}
    ${profil().terminversand?option('termin','Einladungen, Antworten, Änderungen und Absagen zu Terminen'):''}
    ${option('diskussion','Neue Diskussionen unter „Allgemein“ und in meinen Projekten')}
    ${option('antwort','Antworten auf meine Beiträge und in abonnierten Diskussionen')}
    ${option('zuweisung','Mir zugewiesene Aufgaben')}${option('aufgabe','Änderungen an meinen Aufgaben')}
    <small>Bei Antworten und Aufgaben kommt die erste Neuigkeit sofort. Weitere sammeln wir und schicken höchstens alle 30 Minuten eine gemeinsame Mail.</small>
    ${option('entscheidung','Neue Entscheidungen')}${profil().verwaltung?option('feedback','Neues Feedback'):''}
    <h2>Rückblicke</h2>
    ${option('tag','Täglich · Diskussionen und Projektaktivität vom Vortag')}
    ${profil().staging?option('morgen','Um 8 Uhr auch neue Mitglieder, Vorstellungen und Funktionen zeigen')+'<small>Erweitert den täglichen Rückblick und schaltet ihn bei Bedarf ein. Keine zusätzliche Tagesmail. Die Zeit gilt für Berlin.</small>':''}
    ${option('woche','Montags · Wochenrückblick mit Vorstellungen, Diskussionen und Aufgaben')}
    <small>Wenn du beide wählst, ersetzt der Wochenrückblick am Montag den täglichen. So bekommst du höchstens eine Übersicht pro Tag und nur, wenn es Neuigkeiten gibt.</small>
    <small role="status" id="mailstatus"></small></section>`
}
document.addEventListener('change',async e=>{
  const feld=e.target
  if (!feld.dataset?.mail) return
  const info=$('#mailstatus')
  const felder=['tag','morgen'].includes(feld.dataset.mail)?document.querySelectorAll('[data-mail=tag],[data-mail=morgen]'):[feld]
  for (const f of felder) f.disabled=true
  info.textContent='Wird gespeichert …'
  const ok=await persoenlichSpeichern({art:'mail',schalter:feld.dataset.mail,aktiv:feld.checked})
  if (!ok) feld.checked=!feld.checked
  info.textContent=ok?'Gespeichert':'Speichern fehlgeschlagen.'
  for (const f of felder) {
    if (ok) f.checked=persoenlich().mail?.[f.dataset.mail]??(f.dataset.mail!=='morgen')
    f.disabled=false
  }
})
document.addEventListener('click',async e=>{
  const knopf=e.target.closest('[data-privat]')
  if (!knopf || !frage) return
  const art=knopf.dataset.privat
  const aktiv=knopf.getAttribute('aria-pressed')!=='true'
  knopf.disabled=true
  if (await persoenlichSpeichern({art,id:frage.id,aktiv}) && knopf.isConnected) {
    knopf.setAttribute('aria-pressed',String(aktiv))
    knopf.title=aktiv?(art==='abos'?'Abonniert':'Gespeichert'):knopf.getAttribute('aria-label')
    knopf.querySelector('span').textContent=knopf.title
    if (aktiv) hinweis(art==='abos'?'Neue Antworten erscheinen im Posteingang.':'Unter Diskussionen → Gespeichert abgelegt.')
  }
  knopf.disabled=false
})
