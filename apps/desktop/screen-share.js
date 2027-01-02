const form = document.querySelector('form')
const list = document.querySelector('#quellen')
const share = document.querySelector('[type=submit]')

freigabe.bereit(sources => {
  list.replaceChildren(...sources.map(({id, name, bild: image}) => {
    const field = document.createElement('label')
    const choice = document.createElement('input')
    choice.type = 'radio'
    choice.name = 'quelle'
    choice.value = id
    const preview = document.createElement(image ? 'img' : 'div')
    if (image) {
      preview.src = image
      preview.alt = ''
    } else preview.className = 'leer'
    const title = document.createElement('span')
    title.textContent = title.title = name
    field.append(choice, preview, title)
    field.ondblclick = () => freigabe.teilen(id)
    return field
  }))
  list.querySelector('input')?.focus()
})
list.onchange = () => { share.disabled = false }
form.onsubmit = e => {
  e.preventDefault()
  const id = new FormData(form).get('quelle')
  if (id) freigabe.teilen(id)
}
document.querySelector('#abbrechen').onclick = () => freigabe.abbrechen()
addEventListener('keydown', e => { if (e.key === 'Escape') freigabe.abbrechen() })
