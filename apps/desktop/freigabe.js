const formular = document.querySelector('form')
const liste = document.querySelector('#quellen')
const teilen = document.querySelector('[type=submit]')

freigabe.bereit(quellen => {
  liste.replaceChildren(...quellen.map(({id, name, bild}) => {
    const feld = document.createElement('label')
    const wahl = document.createElement('input')
    wahl.type = 'radio'
    wahl.name = 'quelle'
    wahl.value = id
    const vorschau = document.createElement(bild ? 'img' : 'div')
    if (bild) {
      vorschau.src = bild
      vorschau.alt = ''
    } else vorschau.className = 'leer'
    const titel = document.createElement('span')
    titel.textContent = titel.title = name
    feld.append(wahl, vorschau, titel)
    feld.ondblclick = () => freigabe.teilen(id)
    return feld
  }))
  liste.querySelector('input')?.focus()
})
liste.onchange = () => { teilen.disabled = false }
formular.onsubmit = e => {
  e.preventDefault()
  const id = new FormData(formular).get('quelle')
  if (id) freigabe.teilen(id)
}
document.querySelector('#abbrechen').onclick = () => freigabe.abbrechen()
addEventListener('keydown', e => { if (e.key === 'Escape') freigabe.abbrechen() })
