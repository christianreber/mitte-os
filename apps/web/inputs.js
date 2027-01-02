// Longer inputs are fully preserved when typing and pasting.
let noticeNumber=0
function checkLength(field,content=field.value,limit=Number(field.dataset.grenze)) {
  const tooMany=content.length-limit
  const anchor=field.closest('.schreibfeld, .kennwort, .projekttitel')||field
  const previous=field.getAttribute('aria-errormessage')
  let notice=previous && document.getElementById(previous)
  if (tooMany<=0) {
    if (notice) {
      notice.remove()
      field.removeAttribute('aria-errormessage')
      field.removeAttribute('aria-invalid')
      field.setCustomValidity('')
    }
    return true
  }
  if (!notice) {
    notice=document.createElement('span')
    notice.className='laengenhinweis'
    notice.id='laenge-'+(++noticeNumber)
    notice.setAttribute('role','alert')
    anchor.after(notice)
    field.setAttribute('aria-errormessage',notice.id)
    field.setAttribute('aria-invalid','true')
  }
  const statusMessage=`${tooMany.toLocaleString('de-DE')} Zeichen zu viel. Bitte kürze die Eingabe auf ${limit.toLocaleString('de-DE')} Zeichen.`
  notice.textContent=statusMessage
  field.setCustomValidity(statusMessage)
  return false
}

function checkInputs(area) {
  let first
  for (const field of area.querySelectorAll('[data-grenze]')) {
    if (!checkLength(field)) first??=field
  }
  return first
}

for (const event of ['input','change']) {
  document.addEventListener(event,({target})=>{
    if (target.matches?.('[data-grenze]')) checkLength(target)
  },true)
}
document.addEventListener('submit',e=>{
  const field=checkInputs(e.target)
  if (!field) return
  e.preventDefault()
  e.stopImmediatePropagation()
  field.focus()
},true)
checkInputs(document)

// Keep the password masked until a deliberate click, including after a history restore.
for (const toggle of document.querySelectorAll('.zugang .kennwort button[aria-controls]')) {
  const field=document.getElementById(toggle.getAttribute('aria-controls'))
  function reveal(visible) {
    field.type=visible?'text':'password'
    toggle.setAttribute('aria-label',visible?'Passwort verbergen':'Passwort anzeigen')
  }
  toggle.hidden=false
  toggle.addEventListener('click',()=>reveal(field.type==='password'))
  window.addEventListener('pagehide',()=>reveal(false))
}
