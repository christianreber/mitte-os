// Befehle und Ziele teilen sich die Tastaturauswahl. Der Fokus bleibt im Suchfeld.
function palettenEintraege(wert='') {
  const suche=wert.trim().toLowerCase()
  const passt=(...felder)=>felder.join(' ').toLowerCase().includes(suche)
  const aktionen=[
    ['aufgabe/neu','Neue Aufgabe','aufgaben','Aufgabe erstellen'],
    ['frage/neu','Neue Frage','diskussion','Diskussion starten'],
    ['projekt/neu','Neues Projekt','projekte','Projekt erstellen'],
    ['teams/neu','Neues Team','team','Team erstellen'],
    ['wissen/neu','Neuer Artikel','buch','Dokumentation hinzufügen'],
    ['feedback/neu','Neues Ticket','chat','Fehler melden Funktionswunsch Feedback'],
    ['mitglieder/einladen','Mitglied einladen','team','Einladung Einladungslink E-Mail'],
    ...(bewerbungen.verfuegbar()?[['mitglieder/bewerbungen/neu','Bewerbung eintragen','team','Bewerbungen Aufnahme']]:[]),
    ['nachrichten/neu','Neue Nachricht','post','Nachricht schreiben']
  ].filter(([,titel,,begriffe])=>passt(titel,begriffe))
    .map(([ziel,titel,symbol])=>({ziel,titel,symbol,art:'Befehl',gruppe:'Erstellen'}))
  const seiten=['start','aufgaben','fragen','entscheidungen','wissen','mitglieder','feedback','projekte','teams','nachrichten','neuigkeiten']
    .map(ziel=>({ziel,titel:bereiche[ziel][0],symbol:bereiche[ziel][1],art:'Bereich',gruppe:'Bereiche'}))
  seiten.splice(2,0,{ziel:'aufgaben/roadmap',titel:'Roadmap',symbol:'verlauf',art:'Bereich',gruppe:'Bereiche'})
  seiten.splice(2,0,{ziel:'aufgaben/meine',titel:'Meine Aufgaben',symbol:'person',art:'Bereich',gruppe:'Bereiche'})
  if (!suche) return [...aktionen,...seiten]

  const liste=[...aktionen,...seiten.filter(e=>passt(e.titel))]
  const hinzufuegen=(ziel,titel,symbol,art)=>liste.push({ziel,titel,symbol,art})
  for (const p of projekte) {
    if (passt(p.titel,p.ziel,p.person)) hinzufuegen('projekt/'+p.id,p.titel,projektmotiv(p),'Projekt')
  }
  for (const a of aufgaben) {
    if (passt(kuerzel(a),a.titel,a.person,a.inhalt,...a.kommentare.map(k=>k.inhalt))) {
      hinzufuegen('aufgabe/'+a.id,a.titel,'aufgaben',kuerzel(a)+(a.status==='abgelehnt'?' · Abgelehnt':''))
    }
  }
  for (const t of daten.feedback||[]) {
    if (passt(t.titel,t.person,t.inhalt,...t.kommentare.map(k=>k.inhalt))) hinzufuegen('feedback/'+t.id,t.titel,'chat','Feedback')
  }
  for (const f of fragen) {
    if (!passt(f.titel,f.grund,f.person,...f.beitraege.map(a=>a.inhalt),...f.verlauf.map(b=>b.ergebnis+' '+b.grund))) continue
    const entscheidung=beschluss(f)
    if (entscheidung) hinzufuegen('entscheidung/'+f.id,entscheidung.ergebnis,'entscheidung','Entscheidung')
    else hinzufuegen('frage/'+f.id,f.titel,'diskussion',istAbgeschlossen(f)?'Abgeschlossen':'Offene Frage')
  }
  for (const [ziel,titel,art] of dokumentation.treffer(suche)) hinzufuegen(ziel,titel,'buch',art)
  for (const t of daten.teams) if (passt(t.name)) hinzufuegen('teams/'+t.id,t.name,'teams','Team')
  for (const n of teamnamen()) {
    if (n!==profil().name && passt(n)) hinzufuegen(gemeinsam.direkt(n),n,'post','Direktnachricht')
  }
  beispiele.forEach((gruppe,g)=>gruppe.forEach(([titel,,inhalt],t)=>{
    if (passt(titel,inhalt)) hinzufuegen('entwurf/'+g+'/'+t,titel,'vorschau','Entwurf · '+kapitel[g])
  }))
  // Ein passender Titel geht einem beiläufigen Vorkommen im Text vor.
  function rang(e) {
    const titel=e.titel.toLowerCase()
    if (titel===suche || e.art.toLowerCase()===suche && e.ziel.startsWith('aufgabe/')) return 0
    if (titel.startsWith(suche)) return 1
    return titel.includes(suche)?2:3
  }
  return liste.sort((a,b)=>rang(a)-rang(b))
}

const befehlspalette=(()=>{
  let dialog,feld,liste,eintraege,auswahl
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
    eintrag.scrollIntoView({block:'nearest'})
  }
  function suchen() {
    const suche=feld.value.trim()
    eintraege=palettenEintraege(suche)
    auswahl=0
    feld.removeAttribute('aria-activedescendant')
    let gruppe=''
    liste.innerHTML=eintraege.map(({titel,symbol,art,gruppe:rubrik},i)=>{
      const kopf=!suche && gruppe!==rubrik?`<div role="presentation" class="befehlsgruppe">${rubrik}</div>`:''
      gruppe=rubrik
      return `${kopf}<div id="treffer-${i}" role="option" data-index="${i}" aria-selected="false">
        ${icon(symbol,17,art==='Projekt')}<span class="kurz">${text(titel)}</span>
        ${suche?`<small>${text(art)}</small>`:''}</div>`
    }).join('')
    liste.scrollTop=0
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
        <input id="suche" type="text" role="combobox" aria-label="Suche" aria-autocomplete="list"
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
