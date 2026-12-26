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
    case 'an':
    case 'kontakt':
    case 'person': return wert ? bild(wert) : icon('person',16)
    case 'team': return wert ? teambild(daten.teams.find(t=>t.id===wert),16) : icon('team',16)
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
