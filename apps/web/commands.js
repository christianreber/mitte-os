// Commands and targets share the keyboard selection. Focus stays in the search
// field.
function paletteEntries(value='',excerpts) {
  const {suche: search,rate}=searchQuery(value,excerpts)
  const actions=[
    ['aufgabe/neu','Neue Aufgabe','aufgaben','Aufgabe erstellen'],
    ['frage/neu','Neue Frage','diskussion','Diskussion starten'],
    ['projekt/neu','Neues Projekt','projekte','Projekt erstellen'],
    ['teams/neu','Neues Team','team','Team erstellen'],
    ['wissen/neu','Neuer Artikel','buch','Dokumentation hinzufügen'],
    ['mitglieder/einladen','Mitglied einladen','team','Einladung Einladungslink E-Mail'],
    ...(applications.verfuegbar()?[['mitglieder/bewerbungen/neu','Bewerbung eintragen','team','Bewerbungen Aufnahme']]:[]),
    ['nachrichten/neu','Neue Nachricht','post','Nachricht schreiben']
  ].map(([target,title,icon,keywords])=>({ziel: target,titel: title,symbol: icon,stichworte: keywords,art:'Befehl',gruppe:'Erstellen'}))
  const pages=[...mainAreas(profile()),'entscheidungen','projekte','teams','nachrichten','neuigkeiten']
    .map(target=>({ziel: target,titel:areas[target][0],symbol:areas[target][1],art:'Bereich',gruppe:'Bereiche'}))
  const byTasks=pages.findIndex(e=>e.ziel==='aufgaben')+1
  pages.splice(byTasks,0,{ziel:'aufgaben/roadmap',titel:'Roadmap',symbol:'verlauf',art:'Bereich',gruppe:'Bereiche'})
  pages.splice(byTasks,0,{ziel:'aufgaben/meine',titel:'Meine Aufgaben',symbol:'person',art:'Bereich',gruppe:'Bereiche'})
  if (!search) return [...actions,...pages]

  const list=[]
  function add(entry,texts,shortcut) {
    const match=rate(entry.titel,texts,shortcut)
    if (match) list.push({...entry,...match,mitAuszug:!entry.gruppe && match.mitAuszug})
  }
  const content=(target,title,icon,kind,texts=[title],shortcut)=>add({ziel: target,titel: title,symbol: icon,art: kind},texts,shortcut)
  for (const {stichworte: keywords,...action} of actions) add(action,[action.titel,keywords])
  for (const area of pages) add(area,[area.titel])
  for (const p of projects) content('projekt/'+p.id,p.titel,projectMotif(p),'Projekt',[p.titel,p.ziel,p.person])
  for (const a of tasks) {
    const number=shortcut(a)
    content('aufgabe/'+a.id,a.titel,'aufgaben',number+(a.status==='abgelehnt'?' · Abgelehnt':''),
      [number,a.titel,a.person,a.inhalt,...deletions.vorhandene(a.kommentare).map(k=>k.inhalt)],number)
  }
  for (const f of questions) {
    const texts=[f.titel,f.grund,f.person,...deletions.vorhandene(f.beitraege).map(a=>a.inhalt),...f.verlauf.flatMap(b=>[b.ergebnis,b.grund])]
    const decision=resolution(f)
    if (decision) content('entscheidung/'+f.id,decision.ergebnis,'entscheidung','Entscheidung',texts)
    else content('frage/'+f.id,f.titel,'diskussion',isCompleted(f)?'Abgeschlossen':'Offene Frage',texts)
  }
  for (const [target,title,texts] of documentation.searchable()) content(target,title,'buch','Dokumentation',texts)
  for (const t of data.teams) content('teams/'+t.id,t.name,'teams','Team')
  for (const n of teamNames(true)) if (n!==profile().name) content(shared.direkt(n),n,'post','Direktnachricht')
  examples.forEach((group,g)=>group.forEach(([title,,draft],t)=>
    content('entwurf/'+g+'/'+t,title,'vorschau','Entwurf · '+chapter[g],[title,draft])))
  return list.sort(searchRank)
}

const commandPalette=(()=>{
  let dialog,field,list,entries,selection,observer
  const excerpts=new Map()
  // Evaluate only when approaching the visible area, also at the end of long lists.
  function supplement(line) {
    if (!line.isConnected || !line.hasAttribute('data-auszug')) return
    observer.unobserve(line)
    line.removeAttribute('data-auszug')
    const place=matchPosition(entries[line.dataset.index])
    if (place) line.querySelector('.treffertext').insertAdjacentHTML('beforeend',`<small class="kurz">${place}</small>`)
  }
  function mark(index) {
    if (!entries.length) return
    const before=list.querySelector('[aria-selected="true"]')
    const number=(index+entries.length)%entries.length
    const entry=$('#treffer-'+number)
    if (before===entry) return
    before?.setAttribute('aria-selected','false')
    selection=number
    entry.setAttribute('aria-selected','true')
    field.setAttribute('aria-activedescendant',entry.id)
    supplement(entry)
    entry.scrollIntoView({block:'nearest'})
  }
  function search() {
    const search=searchSequence(field.value)
    observer.disconnect()
    const match=paletteEntries(field.value,excerpts)
    selection=0
    field.removeAttribute('aria-activedescendant')
    let group=''
    list.innerHTML=match.map((entry,i)=>{
      const {titel: title,symbol: symbolIcon,art: kind,gruppe:category}=entry
      const header=!search && group!==category?`<div role="presentation" class="befehlsgruppe">${category}</div>`:''
      group=category
      return `${header}<div id="treffer-${i}" role="option" data-index="${i}"${entry.mitAuszug?' data-auszug':''} aria-selected="false">
        ${icon(symbolIcon,17,kind==='Projekt')}<span class="treffertext"><strong class="kurz">${text(title)}</strong></span>
        ${search?`<small>${text(kind)}</small>`:''}</div>`
    }).join('')
    entries=match
    list.scrollTop=0
    for (const line of list.querySelectorAll('[data-auszug]')) observer.observe(line)
    const empty=!entries.length
    $('#keine-treffer').hidden=!empty
    $('#tastenhilfe').hidden=empty
    mark(0)
  }
  function run(index) {
    const target=entries[index]?.ziel
    if (!target) return
    dialog.close()
    const inProject=page==='projekt' && project
    if (target==='aufgabe/neu' && (inProject || page==='aufgaben')) {
      return navigate(fromList('aufgabe/neu'+newTaskProject()))
    }
    if (target==='frage/neu' && (inProject || page==='fragen')) return newQuestion()
    navigate(target)
  }
  function prepare() {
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
    field=$('#suche')
    list=$('#treffer')
    observer=new IntersectionObserver(entries=>{
      for (const e of entries) if (e.isIntersecting) supplement(e.target)
    },{root:list,rootMargin:'200px 0px'})
    dialog.addEventListener('close',()=>{
      if (dialog.open) return
      observer.disconnect()
      list.replaceChildren()
      entries=[]
      excerpts.clear()
    })
    field.addEventListener('input',search)
    field.addEventListener('keydown',e=>{
      if (e.isComposing || !['ArrowUp','ArrowDown','Enter'].includes(e.key)) return
      e.preventDefault()
      if (e.key==='Enter') run(selection)
      else mark(selection+(e.key==='ArrowDown'?1:-1))
    })
    list.addEventListener('pointermove',e=>{
      const line=e.target.closest('[role=option]')
      if (line && e.pointerType==='mouse' && (e.movementX || e.movementY)) mark(Number(line.dataset.index))
    })
    list.addEventListener('mousedown',e=>e.preventDefault())
    dialog.addEventListener('click',e=>{
      e.stopPropagation()
      if (e.target===dialog || e.target.closest('button')) return dialog.close()
      const line=e.target.closest('[role=option]')
      if (line) run(Number(line.dataset.index))
    })
  }
  function toggle() {
    if (!dialog) prepare()
    if (dialog.open) return dialog.close()
    closeProfile()
    document.body.classList.remove('offen')
    field.value=''
    dialog.showModal()
    search()
  }
  return {
    toggle,
    offen:()=>!!dialog?.open,
    schliessen:()=>dialog?.close()
  }
})()
