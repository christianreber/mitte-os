// Die Auswahl bleibt ein Formularfeld. Der Browser übernimmt Öffnen, Bestätigen und Abbrechen.
function auswahlmotiv(feld, wert) {
  switch (feld.name || feld.id) {
    case 'symbol': return icon(wert,16,true)
    case 'art':
      if (feld.closest('.bewerbungspost')) return icon(wert==='frage'?'diskussion':wert==='absage'?'schliessen':'post',16)
      return icon(wert==='fehler'?'info':'plus',16)
    case 'status': return aufgabenSymbol(wert)
    case 'stand': return standSymbol({geplant:4,entwicklung:0,pausiert:1,veroeffentlicht:3}[wert])
    case 'release': return icon('verlauf',16)
    case 'phase': return standSymbol(Number(wert))
    case 'prioritaet': return `<span class="prioritaet ${wert}">${icon(wert==='hoch'?'dringend':wert,16)}</span>`
    case 'kontakt':
    case 'person': return wert ? bild(wert) : icon('person',16)
    case 'team': return wert ? teambild(daten.teams.find(t=>t.id===wert),16) : icon('team',16)
    case 'farbwahl': return icon({hell:'sonne',dunkel:'mond',system:'darstellung'}[wert],16)
    case 'filter':
    case 'planprojekt':
    case 'projekt':
      if (wert==='allgemein' || (!wert && feld.closest('#fragen-editor'))) return icon('diskussion',16)
      if (!wert && feld.id==='filter') return icon('liste',16)
      return zeichen(findeProjekt(wert),16)
  }
  return ''
}

// Im offenen Raster bewegen Pfeiltasten den Fokus in der jeweiligen Richtung.
function symbolNavigieren(e) {
  if (e.target.localName!=='option' || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
  const feld=e.currentTarget
  const spalten=Number(getComputedStyle(feld).getPropertyValue('--spalten'))
  const schritt={ArrowLeft:-1,ArrowRight:1,ArrowUp:-spalten,ArrowDown:spalten}[e.key]
  if (!schritt) return
  e.preventDefault()
  const index=e.target.index
  const ziel=index+schritt
  if (Math.abs(schritt)===1 && Math.floor(index/spalten)!==Math.floor(ziel/spalten)) return
  feld.options[ziel]?.focus()
}

function auswahlGestalten(felder=alle('#seite select')) {
  if (!CSS.supports('appearance','base-select')) return
  for (const feld of felder) {
    const raster = feld.matches('.symbolwahl')
    if (raster) feld.addEventListener('keydown',symbolNavigieren)
    for (const eintrag of feld.options) {
      const motiv = auswahlmotiv(feld,eintrag.value)
      if (raster) eintrag.title = eintrag.textContent
      eintrag.innerHTML = `<span class="auswahlmotiv" aria-hidden="true">${motiv}</span><span class="auswahltext">${text(eintrag.textContent)}</span>${icon('haken',16)}`
    }
    feld.insertAdjacentHTML('afterbegin',`<button type="button"><selectedcontent></selectedcontent>${icon('unten',14)}</button>`)
  }
}

// Empfänger und Mitglieder lassen sich auch mit „Muller“ oder „Mueller“ finden.
function suchform(wert) {
  return wert.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replaceAll('ß','ss')
}
function suchwoerter(wert) {
  const klein=wert.toLowerCase().normalize('NFC')
  const einfach=suchform(klein)
  const alternativ=suchform(klein.replaceAll('ä','ae').replaceAll('ö','oe').replaceAll('ü','ue'))
  return (einfach===alternativ?einfach:einfach+' '+alternativ).split(/[\s-]+/)
}

// Pro Formular einmal aufbereiten. Beim Tippen behalten gleich gute Treffer die alphabetische Reihenfolge.
function namenssuche(namen,nachrichten,ich) {
  const reihenfolge=new Intl.Collator('de',{sensitivity:'base',numeric:true})
  const zuletzt=new Map()
  for (const m of nachrichten) {
    if (Array.isArray(m.an) || (m.von!==ich && m.an!==ich)) continue
    const name=m.von===ich?m.an:m.von
    zuletzt.set(name,Math.max(zuletzt.get(name)||0,m.zeit))
  }
  const personen=namen.sort(reihenfolge.compare).map(name=>({name,klein:name.toLowerCase(),woerter:suchwoerter(name)}))
  const kontakte=personen.filter(p=>zuletzt.has(p.name)).sort((a,b)=>zuletzt.get(b.name)-zuletzt.get(a.name))
  return (eingabe,auswahl)=>{
    const wert=eingabe.trim().toLowerCase()
    if (!wert) {
      const letzte=kontakte.filter(p=>!auswahl.has(p.name)).slice(0,3)
      const weitere=personen.filter(p=>!auswahl.has(p.name) && !letzte.includes(p))
      return {treffer:letzte.concat(weitere),anzahl:letzte.length}
    }
    const teile=suchform(wert).split(/[\s-]+/).filter(Boolean)
    if (!teile.length) return {treffer:[],anzahl:0}
    const exakt=[],wort=[],anfang=[],teil=[]
    for (const p of personen) {
      if (auswahl.has(p.name)) continue
      if (p.klein===wert) exakt.push(p)
      else if (teile.every(t=>p.woerter.includes(t))) wort.push(p)
      else if (teile.every(t=>p.woerter.some(w=>w.startsWith(t)))) anfang.push(p)
      else if (teile.every(t=>p.woerter.some(w=>w.includes(t)))) teil.push(p)
    }
    return {treffer:exakt.concat(wort,anfang,teil),anzahl:0}
  }
}

function empfangVerbinden(feld,auswahl,waehlen,merken) {
  const liste=document.getElementById('empfangsliste')
  const ich=profil().name
  const suchen=namenssuche(teamnamen().filter(n=>n!==ich),daten.nachrichten,ich)
  let treffer,anzahl,geladen,index,ende
  function schliessen() {
    ende?.abort()
    ende=null
    liste.hidden=true
    if (liste.isConnected) liste.hidePopover?.()
    feld.setAttribute('aria-expanded','false')
    feld.removeAttribute('aria-activedescendant')
  }
  function ausrichten() {
    const {left,top,bottom}=feld.getBoundingClientRect()
    vorschlaegeAusrichten(liste,{links:left,oben:top,unten:bottom})
  }
  // Große Verzeichnisse lassen sich auch ohne Suchwort durchblättern.
  function mehr() {
    let html=''
    for (const {name} of treffer.slice(geladen,geladen+12)) {
      if (anzahl && (!geladen || geladen===anzahl)) {
        html+='<div class="verweisgruppe" role="presentation">'+(geladen?'Mitglieder':'Letzte Kontakte')+'</div>'
      }
      html+='<div role="option" aria-selected="false" id="empfang-'+geladen+'" data-index="'+geladen+
        '" aria-posinset="'+(geladen+1)+'" aria-setsize="'+treffer.length+'">'+bild(name)+'<strong>'+text(name)+'</strong></div>'
      geladen++
    }
    liste.insertAdjacentHTML('beforeend',html)
  }
  function markieren(i,scrollen=true) {
    liste.querySelector('[aria-selected=true]')?.setAttribute('aria-selected','false')
    if (i>=geladen) mehr()
    index=i
    const aktiv=liste.querySelector('#empfang-'+i)
    aktiv.setAttribute('aria-selected','true')
    feld.setAttribute('aria-activedescendant',aktiv.id)
    if (scrollen) aktiv.scrollIntoView({block:'nearest'})
  }
  function anzeigen() {
    if (!ende) {
      ende=new AbortController()
      const {signal}=ende
      window.addEventListener('scroll',e=>{if (e.target!==liste) ausrichten()},{capture:true,signal})
      for (const art of ['resize','scroll']) window.visualViewport?.addEventListener(art,ausrichten,{signal})
      liste.hidden=false
      liste.showPopover?.()
      feld.setAttribute('aria-expanded','true')
    }
    ;({treffer,anzahl}=suchen(feld.value,auswahl))
    geladen=0
    index=-1
    feld.removeAttribute('aria-activedescendant')
    liste.replaceChildren()
    if (treffer.length) mehr()
    else liste.innerHTML='<div class="verweisgruppe" role="status">Keine passenden Mitglieder gefunden.</div>'
    liste.scrollTop=0
    ausrichten()
    if (feld.value.trim() && treffer.length) markieren(0)
  }
  function auswaehlen(i) {
    if (liste.hidden || !treffer[i]) return
    schliessen()
    feld.value=''
    waehlen(treffer[i].name)
  }
  feld.oninput=feld.onfocus=anzeigen
  feld.onclick=()=>{if (liste.hidden) anzeigen()}
  feld.onblur=schliessen
  feld.onkeydown=e=>{
    if (e.isComposing || !['ArrowUp','ArrowDown','Enter','Escape'].includes(e.key)) return
    e.preventDefault()
    e.stopPropagation()
    if (e.key==='Escape') {
      feld.value=''
      schliessen()
      merken()
      return
    }
    if (e.key==='Enter') return auswaehlen(index)
    if (liste.hidden) anzeigen()
    if (treffer.length) markieren(Math.max(0,Math.min(index+(e.key==='ArrowDown'?1:-1),treffer.length-1)))
  }
  liste.onscroll=()=>{
    if (geladen<treffer.length && liste.scrollHeight-liste.scrollTop-liste.clientHeight<80) mehr()
  }
  liste.onmousedown=e=>e.preventDefault()
  liste.onpointermove=e=>{
    const option=e.target.closest('[role=option]')
    if (e.pointerType==='mouse' && option && Number(option.dataset.index)!==index) markieren(Number(option.dataset.index),false)
  }
  liste.onclick=e=>{
    const option=e.target.closest('[role=option]')
    if (option) auswaehlen(Number(option.dataset.index))
  }
  return schliessen
}
