{
  const choice=document.querySelector('.fotowahl')
  const field=choice.querySelector('input')
  const preview=choice.querySelector('img')
  const label=choice.querySelector('strong')
  field.addEventListener('change',()=>{
    if (preview.src) URL.revokeObjectURL(preview.src)
    const file=field.files[0]
    preview.hidden=true
    label.textContent='Profilbild auswählen'
    field.setCustomValidity('')
    if (!file) return
    const error=text=>{
      field.setCustomValidity(text)
      field.reportValidity()
    }
    if (file.size>10*1024*1024) return error('Das Bild darf höchstens 10 MB groß sein.')
    preview.onerror=()=>error('Bitte wähle ein lesbares Bild aus.')
    preview.onload=()=>{
      preview.hidden=false
      label.textContent='Profilbild ändern'
    }
    preview.src=URL.createObjectURL(file)
  })
}
