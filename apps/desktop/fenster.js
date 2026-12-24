const finde = abfrage => document.querySelector(abfrage)
const bilder = {2: 'Gipfel mit Schrift', 3: 'Abendrot', 4: 'Lichtkante', 5: 'Gipfel', 6: 'Aussicht'}
document.body.classList.toggle('windows', window.mitte.windows)
const pfad = nummer => window.mitte.windows ? 'medien/Windows-' + nummer + '.ico' : 'medien/macOS-' + nummer + '.webp'
const auswahl = finde('form')
const nurMeldung = location.hash === '#meldung'
document.body.classList.toggle('meldung', nurMeldung)
let ansicht, meldung

// Bei normalem Start und im Update-Fenster werden keine Vorschaubilder benötigt.
function motiveLaden() {
  const reihe = finde('.motive')
  if (reihe.childElementCount) return
  finde('.wortmarke').src = 'medien/Wortmarke.svg'
  for (const [nummer, titel] of Object.entries(bilder)) {
    const feld = document.createElement('label')
    const eingabe = document.createElement('input')
    eingabe.type = 'radio'
    eingabe.name = 'symbol'
    eingabe.value = nummer
    const bild = new Image()
    bild.src = pfad(nummer)
    bild.alt = ''
    eingabe.setAttribute('aria-label', titel)
    feld.append(eingabe, bild)
    reihe.append(feld)
  }
}
auswahl.onchange = () => {
  const nummer = auswahl.elements.symbol.value
  window.mitte.vorschau(nummer)
}
auswahl.onsubmit = ereignis => {
  ereignis.preventDefault()
  window.mitte.auswahl(auswahl.elements.symbol.value)
}
for (const aktion of ['abbrechen', 'wiederholen', 'neustart']) {
  finde('#' + aktion).onclick = window.mitte[aktion]
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && ansicht === 'auswahl') window.mitte.abbrechen()
})

window.mitte.bereit(wert => {
  const {seite, symbol, update, hinweis} = wert
  if (!nurMeldung && ansicht !== seite) {
    ansicht = seite
    finde('main').hidden = seite === 'web'
    auswahl.hidden = seite !== 'auswahl'
    finde('#abbrechen').hidden = !symbol
    finde('#laden').hidden = seite !== 'laden'
    finde('#fehler').hidden = seite !== 'fehler'
    if (!auswahl.hidden) {
      motiveLaden()
      auswahl.elements.symbol.value = symbol || '6'
      finde(':checked').focus({focusVisible: false})
    } else if (seite === 'laden' || seite === 'fehler') {
      finde('#' + seite + ' .gross').src = pfad(symbol || '6')
    }
  }
  finde('aside').hidden = !nurMeldung && seite === 'web'
  finde('#neustart').hidden = !update.bereit
  finde('#neustart').title = ('Mitte ' + update.version).trim() + ' installieren und neu starten'
  if (meldung !== hinweis) {
    meldung = hinweis
    finde('#status').textContent = hinweis
  }
})
