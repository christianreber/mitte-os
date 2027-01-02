// Befehle und Ziele teilen sich die Tastaturauswahl. Der Fokus bleibt im Suchfeld.
function palettenEintraege(wert='',auszuege) {
  const {suche,bewerten}=suchanfrage(wert,auszuege)
  const aktionen=[
    ['aufgabe/neu','Neue Aufgabe','aufgaben','Aufgabe erstellen'],
    ['frage/neu','Neue Frage','diskussion','Diskussion starten'],
    ['projekt/neu','Neues Projekt','projekte','Projekt erstellen'],
    ['teams/neu','Neues Team','team','Team erstellen'],
    ['wissen/neu','Neuer Artikel','buch','Dokumentation hinzufügen'],
    ['mitglieder/einladen','Mitglied einladen','team','Einladung Einladungslink E-Mail'],
    ...(bewerbungen.verfuegbar()?[['mitglieder/bewerbungen/neu','Bewerbung eintragen','team','Bewerbungen Aufnahme']]:[]),
    ['nachrichten/neu','Neue Nachricht','post','Nachricht schreiben']
  ].map(([ziel,titel,symbol,stichworte])=>({ziel,titel,symbol,stichworte,art:'Befehl',gruppe:'Erstellen'}))
  const seiten=[...hauptbereiche(profil()),'entscheidungen','projekte','teams','nachrichten','neuigkeiten']
    .map(ziel=>({ziel,titel:bereiche[ziel][0],symbol:bereiche[ziel][1],art:'Bereich',gruppe:'Bereiche'}))
  const nachAufgaben=seiten.findIndex(e=>e.ziel==='aufgaben')+1
  seiten.splice(nachAufgaben,0,{ziel:'aufgaben/roadmap',titel:'Roadmap',symbol:'verlauf',art:'Bereich',gruppe:'Bereiche'})
  seiten.splice(nachAufgaben,0,{ziel:'aufgaben/meine',titel:'Meine Aufgaben',symbol:'person',art:'Bereich',gruppe:'Bereiche'})
  if (!suche) return [...aktionen,...seiten]

  const liste=[]
  function hinzufuegen(eintrag,texte,kuerzel) {
    const treffer=bewerten(eintrag.titel,texte,kuerzel)
    if (treffer) liste.push({...eintrag,...treffer,mitAuszug:!eintrag.gruppe && treffer.mitAuszug})
  }
  const inhalt=(ziel,titel,symbol,art,texte=[titel],kuerzel)=>hinzufuegen({ziel,titel,symbol,art},texte,kuerzel)
  for (const {stichworte,...aktion} of aktionen) hinzufuegen(aktion,[aktion.titel,stichworte])
  for (const bereich of seiten) hinzufuegen(bereich,[bereich.titel])
  hinzufuegen({ziel:'konto/darstellung',titel:'Darstellung',symbol:'darstellung',art:'Einstellung',gruppe:'Konto'},
    ['Darstellung','Dunkelmodus Darkmode Dark Mode Farben hell dunkel'])
  for (const p of projekte) inhalt('projekt/'+p.id,p.titel,projektmotiv(p),'Projekt',[p.titel,p.ziel,p.person])
  for (const a of aufgaben) {
    const nummer=kuerzel(a)
    inhalt('aufgabe/'+a.id,a.titel,'aufgaben',nummer+(a.status==='abgelehnt'?' · Abgelehnt':''),
      [nummer,a.titel,a.person,a.inhalt,...loeschungen.vorhandene(a.kommentare).map(k=>k.inhalt)],nummer)
  }
  for (const f of fragen) {
    const texte=[f.titel,f.grund,f.person,...loeschungen.vorhandene(f.beitraege).map(a=>a.inhalt),...f.verlauf.flatMap(b=>[b.ergebnis,b.grund])]
    const entscheidung=beschluss(f)
    if (entscheidung) inhalt('entscheidung/'+f.id,entscheidung.ergebnis,'entscheidung','Entscheidung',texte)
    else inhalt('frage/'+f.id,f.titel,'diskussion',istAbgeschlossen(f)?'Abgeschlossen':'Offene Frage',texte)
  }
  for (const [ziel,titel,texte] of dokumentation.suchbar()) inhalt(ziel,titel,'buch','Dokumentation',texte)
  for (const t of daten.teams) inhalt('teams/'+t.id,t.name,'teams','Team')
  for (const n of teamnamen()) if (n!==profil().name) inhalt(gemeinsam.direkt(n),n,'post','Direktnachricht')
  beispiele.forEach((gruppe,g)=>gruppe.forEach(([titel,,entwurf],t)=>
    inhalt('entwurf/'+g+'/'+t,titel,'vorschau','Entwurf · '+kapitel[g],[titel,entwurf])))
  return liste.sort(suchrang)
}

const befehlspalette=(()=>{
  let dialog,feld,liste,eintraege,auswahl,beobachter
  const auszuege=new Map()
  // Erst beim Annähern an den sichtbaren Bereich auswerten, auch am Ende langer Listen.
  function ergaenzen(zeile) {
    if (!zeile.isConnected || !zeile.hasAttribute('data-auszug')) return
    beobachter.unobserve(zeile)
    zeile.removeAttribute('data-auszug')
    const stelle=fundstelle(eintraege[zeile.dataset.index])
    if (stelle) zeile.querySelector('.treffertext').insertAdjacentHTML('beforeend',`<small class="kurz">${stelle}</small>`)
  }
  function markieren(index) {
    if (!eintraege.length) return
    const zuvor=liste.querySelector('[aria-selected="true"]')
    const nummer=(index+eintraege.length)%eintraege.length
    const eintrag=$('#treffer-'+nummer)
    if (zuvor===eintrag) return
    zuvor?.setAttribute('aria-selected','false')
    auswahl=nummer
    eintrag.setAttribute('aria-selected','true')
    feld.setAttribute('aria-activedescendant',eintrag.id)
    ergaenzen(eintrag)
    eintrag.scrollIntoView({block:'nearest'})
  }
  function suchen() {
    const suche=suchfolge(feld.value)
    beobachter.disconnect()
    const treffer=palettenEintraege(feld.value,auszuege)
    auswahl=0
    feld.removeAttribute('aria-activedescendant')
    let gruppe=''
    liste.innerHTML=treffer.map((eintrag,i)=>{
      const {titel,symbol,art,gruppe:rubrik}=eintrag
      const kopf=!suche && gruppe!==rubrik?`<div role="presentation" class="befehlsgruppe">${rubrik}</div>`:''
      gruppe=rubrik
      return `${kopf}<div id="treffer-${i}" role="option" data-index="${i}"${eintrag.mitAuszug?' data-auszug':''} aria-selected="false">
        ${icon(symbol,17,art==='Projekt')}<span class="treffertext"><strong class="kurz">${text(titel)}</strong></span>
        ${suche?`<small>${text(art)}</small>`:''}</div>`
    }).join('')
    eintraege=treffer
    liste.scrollTop=0
    for (const zeile of liste.querySelectorAll('[data-auszug]')) beobachter.observe(zeile)
    const leer=!eintraege.length
    $('#keine-treffer').hidden=!leer
    $('#tastenhilfe').hidden=leer
    markieren(0)
  }
  function ausfuehren(index) {
    const ziel=eintraege[index]?.ziel
    if (!ziel) return
    dialog.close()
    const imProjekt=seite==='projekt' && projekt
    if (ziel==='aufgabe/neu' && (imProjekt || seite==='aufgaben')) {
      return navigieren(ausListe('aufgabe/neu'+neueAufgabeProjekt()))
    }
    if (ziel==='frage/neu' && (imProjekt || seite==='fragen')) return neueFrage()
    navigieren(ziel)
  }
  function vorbereiten() {
    dialog=$('#befehle')
    dialog.innerHTML=`<div class="palette">
      <div class="suchleiste">${icon('suche',20)}
        <input id="suche" type="text" maxlength="512" role="combobox" aria-label="Suche" aria-autocomplete="list"
          aria-controls="treffer" aria-expanded="true" autocomplete="off" spellcheck="false"
          placeholder="Suchen oder Befehl eingeben …" autofocus>
        <button type="button" aria-label="Schließen" title="Schließen (Escape)"><kbd>Esc</kbd></button>
      </div>
      <div id="treffer" role="listbox" aria-label="Befehle und Suchergebnisse"></div>
      <p id="keine-treffer" role="status" hidden>Keine Treffer</p>
      <div id="tastenhilfe" aria-hidden="true"><kbd>↑</kbd><kbd>↓</kbd> Auswählen <kbd>↵</kbd> Öffnen</div>
    </div>`
    feld=$('#suche')
    liste=$('#treffer')
    beobachter=new IntersectionObserver(eintraege=>{
      for (const e of eintraege) if (e.isIntersecting) ergaenzen(e.target)
    },{root:liste,rootMargin:'200px 0px'})
    dialog.addEventListener('close',()=>{
      if (dialog.open) return
      beobachter.disconnect()
      liste.replaceChildren()
      eintraege=[]
      auszuege.clear()
    })
    feld.addEventListener('input',suchen)
    feld.addEventListener('keydown',e=>{
      if (e.isComposing || !['ArrowUp','ArrowDown','Enter'].includes(e.key)) return
      e.preventDefault()
      if (e.key==='Enter') ausfuehren(auswahl)
      else markieren(auswahl+(e.key==='ArrowDown'?1:-1))
    })
    liste.addEventListener('pointermove',e=>{
      const zeile=e.target.closest('[role=option]')
      if (zeile && e.pointerType==='mouse' && (e.movementX || e.movementY)) markieren(Number(zeile.dataset.index))
    })
    liste.addEventListener('mousedown',e=>e.preventDefault())
    dialog.addEventListener('click',e=>{
      e.stopPropagation()
      if (e.target===dialog || e.target.closest('button')) return dialog.close()
      const zeile=e.target.closest('[role=option]')
      if (zeile) ausfuehren(Number(zeile.dataset.index))
    })
  }
  function umschalten() {
    if (!dialog) vorbereiten()
    if (dialog.open) return dialog.close()
    profilSchliessen()
    document.body.classList.remove('offen')
    feld.value=''
    dialog.showModal()
    suchen()
  }
  return {
    umschalten,
    offen:()=>!!dialog?.open,
    schliessen:()=>dialog?.close()
  }
})()
