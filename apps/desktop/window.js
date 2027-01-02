const findIn = query => document.querySelector(query)
const images = {2: 'Gipfel mit Schrift', 3: 'Abendrot', 4: 'Lichtkante', 5: 'Gipfel', 6: 'Aussicht'}
document.body.classList.toggle('windows', window.mitte.windows)
const path = number => window.mitte.windows ? 'media/Windows-' + number + '.ico' : 'media/macOS-' + number + '.webp'
const selection = findIn('form')
const onlyStatusMessage = location.hash === '#meldung'
document.body.classList.toggle('meldung', onlyStatusMessage)
let view, statusMessage, required

// No preview images are needed on a normal start or in the update window.
function loadMotifs() {
  const row = findIn('.motive')
  if (row.childElementCount) return
  findIn('.wortmarke').src = 'media/Wordmark.svg'
  for (const [number, title] of Object.entries(images)) {
    const field = document.createElement('label')
    const input = document.createElement('input')
    input.type = 'radio'
    input.name = 'symbol'
    input.value = number
    const image = new Image()
    image.src = path(number)
    image.alt = ''
    input.setAttribute('aria-label', title)
    field.append(input, image)
    row.append(field)
  }
}
selection.onchange = () => {
  const number = selection.elements.symbol.value
  window.mitte.vorschau(number)
}
selection.onsubmit = event => {
  event.preventDefault()
  window.mitte.auswahl(selection.elements.symbol.value)
}
for (const action of ['abbrechen', 'wiederholen', 'neustart']) {
  findIn('#' + action).onclick = window.mitte[action]
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && view === 'auswahl') window.mitte.abbrechen()
})

window.mitte.bereit(value => {
  const {seite: page, symbol: icon, update, hinweis: notice} = value
  if (!onlyStatusMessage && (view !== page || required !== value.ersteAuswahl)) {
    required = value.ersteAuswahl
    view = page
    findIn('main').hidden = page === 'web'
    selection.hidden = page !== 'auswahl'
    findIn('#abbrechen').hidden = !icon || value.ersteAuswahl
    findIn('#laden').hidden = page !== 'laden'
    findIn('#fehler').hidden = page !== 'fehler'
    if (!selection.hidden) {
      loadMotifs()
      selection.elements.symbol.value = icon || '6'
      findIn(':checked').focus({focusVisible: false})
    } else if (page === 'laden' || page === 'fehler') {
      findIn('#' + page + ' .gross').src = path(icon || '6')
    }
  }
  findIn('aside').hidden = !onlyStatusMessage && page === 'web'
  findIn('#neustart').hidden = !update.bereit
  findIn('#neustart').title = ('Mitte ' + update.version).trim() + ' installieren und neu starten'
  if (statusMessage !== notice) {
    statusMessage = notice
    findIn('#status').textContent = notice
  }
})
