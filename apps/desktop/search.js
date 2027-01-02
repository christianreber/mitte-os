const findIn = query => document.querySelector(query)
document.body.classList.toggle('windows', window.suche.windows)

const bar = findIn('.leiste')
const field = findIn('#feld')
const state = findIn('#stand')
const announcement = findIn('#ansage')
const back = findIn('#zurueck')
const next = findIn('#weiter')
const closeEntry = findIn('#schliessen')

field.addEventListener('input', () => window.suche.suchen(field.value))
back.addEventListener('click', () => window.suche.weiter(false))
next.addEventListener('click', () => window.suche.weiter(true))
closeEntry.addEventListener('click', () => window.suche.schliessen())

document.addEventListener('keydown', e => {
  if (e.isComposing) return
  if (e.key === 'Escape') {
    e.preventDefault()
    return window.suche.schliessen()
  }
  if (e.key === 'Enter' && e.target === field) {
    e.preventDefault()
    return window.suche.weiter(!e.shiftKey)
  }
  if (e.key === 'F3') {
    e.preventDefault()
    return window.suche.weiter(!e.shiftKey)
  }
  const command = (e.metaKey || e.ctrlKey) && !e.altKey
  if (command && e.key.toLowerCase() === 'f') {
    e.preventDefault()
    field.focus()
    field.select()
  } else if (command && e.key.toLowerCase() === 'g') {
    e.preventDefault()
    window.suche.weiter(!e.shiftKey)
  }
})

window.suche.bereit(({offen: isOpen, begriff: term, aktiv: active, treffer: match, fertig: done, fokus: focus}) => {
  if (field.value !== term) field.value = term
  if (!term) {
    state.textContent = ''
    announcement.textContent = ''
    bar.classList.remove('leer')
    back.disabled = next.disabled = true
  } else if (match > 0) {
    state.textContent = active + ' / ' + match
    announcement.textContent = match === 1 ? '1 Treffer' : active + ' von ' + match + ' Treffern'
    bar.classList.remove('leer')
    back.disabled = next.disabled = false
  } else if (done) {
    state.textContent = '0 / 0'
    announcement.textContent = 'Keine Treffer'
    bar.classList.add('leer')
    back.disabled = next.disabled = true
  } else {
    state.textContent = ''
    announcement.textContent = ''
    bar.classList.remove('leer')
    back.disabled = next.disabled = true
  }
  if (isOpen && focus) {
    field.focus()
    field.select()
  }
})
