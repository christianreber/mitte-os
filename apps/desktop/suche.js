const finde = abfrage => document.querySelector(abfrage)
document.body.classList.toggle('windows', window.suche.windows)

const leiste = finde('.leiste')
const feld = finde('#feld')
const stand = finde('#stand')
const ansage = finde('#ansage')
const zurueck = finde('#zurueck')
const weiter = finde('#weiter')
const schliessen = finde('#schliessen')

feld.addEventListener('input', () => window.suche.suchen(feld.value))
zurueck.addEventListener('click', () => window.suche.weiter(false))
weiter.addEventListener('click', () => window.suche.weiter(true))
schliessen.addEventListener('click', () => window.suche.schliessen())

document.addEventListener('keydown', e => {
  if (e.isComposing) return
  if (e.key === 'Escape') {
    e.preventDefault()
    return window.suche.schliessen()
  }
  if (e.key === 'Enter' && e.target === feld) {
    e.preventDefault()
    return window.suche.weiter(!e.shiftKey)
  }
  if (e.key === 'F3') {
    e.preventDefault()
    return window.suche.weiter(!e.shiftKey)
  }
  const befehl = (e.metaKey || e.ctrlKey) && !e.altKey
  if (befehl && e.key.toLowerCase() === 'f') {
    e.preventDefault()
    feld.focus()
    feld.select()
  } else if (befehl && e.key.toLowerCase() === 'g') {
    e.preventDefault()
    window.suche.weiter(!e.shiftKey)
  }
})

window.suche.bereit(({offen, begriff, aktiv, treffer, fertig, fokus}) => {
  if (feld.value !== begriff) feld.value = begriff
  if (!begriff) {
    stand.textContent = ''
    ansage.textContent = ''
    leiste.classList.remove('leer')
    zurueck.disabled = weiter.disabled = true
  } else if (treffer > 0) {
    stand.textContent = aktiv + ' / ' + treffer
    ansage.textContent = treffer === 1 ? '1 Treffer' : aktiv + ' von ' + treffer + ' Treffern'
    leiste.classList.remove('leer')
    zurueck.disabled = weiter.disabled = false
  } else if (fertig) {
    stand.textContent = '0 / 0'
    ansage.textContent = 'Keine Treffer'
    leiste.classList.add('leer')
    zurueck.disabled = weiter.disabled = true
  } else {
    stand.textContent = ''
    ansage.textContent = ''
    leiste.classList.remove('leer')
    zurueck.disabled = weiter.disabled = true
  }
  if (offen && fokus) {
    feld.focus()
    feld.select()
  }
})
