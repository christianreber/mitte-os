;(()=>{
  const form=document.querySelector('#bewerben'),data=form.elements
  const status=document.querySelector('#status'),next=form.querySelector('button.weiter')
  const details=document.querySelector('#angaben'),id=crypto.randomUUID()
  const check=document.querySelector('#pruefung')
  let receipt
  function step(verify,ready) {
    check.hidden=!verify
    details.hidden=!ready
    data.code.required=verify
    data.code.disabled=!verify
    data.namedItem('name').required=data.inhalt.required=ready
    data.mail.readOnly=verify||ready
    document.querySelector('#adresse-aendern').hidden=!data.mail.readOnly
    next.textContent=ready?'Bewerbung einreichen':verify?'Code prüfen':'Bestätigungscode anfordern'
  }
  const token=location.hash.slice(1)
  if (!details) {
    history.replaceState(null,'',location.pathname)
    if (!/^[a-f0-9]{48}$/.test(token)) {
      status.textContent='Öffne den vollständigen Link aus der E-Mail erneut.'
      next.disabled=true
      return
    }
  }
  async function send(kind) {
    if (next.disabled) return
    if (details && !data.mail.reportValidity()) return
    const code=kind==='code'
    const body=kind==='einreichen'?new FormData(form):JSON.stringify(code?{mail:data.mail.value}:kind==='pruefen'?{mail:data.mail.value,code:data.code.value}:{token,id,text:data.text.value})
    next.disabled=true
    if (details) document.querySelector('#adresse-aendern').disabled=true
    status.classList.remove('fehler')
    status.textContent='Wird gesendet …'
    try {
      const r=await fetch('/api/bewerben/'+kind,{method:'POST',body,headers:body instanceof FormData?{'X-Mitte-Bewerbung':receipt}:{'Content-Type':'application/json'}})
      if (!r.ok) {
        const error={400:'Bitte prüfe deine Angaben und die Links zu deinen Profilen.',401:'Der Code stimmt nicht oder ist abgelaufen. Prüfe ihn oder fordere einen neuen an.',
          404:'Dieser Link ist abgelaufen. Bitte melde dich bei der Verwaltung.',409:'Für diese Adresse ist bereits eine Bewerbung offen.',
          413:'Bitte wähle ein kleineres Foto.',415:'Bitte wähle ein gültiges JPEG, PNG oder WebP bis 10 MB.',422:'Für diese Adresse ist der Versand in der Vorschau gesperrt.',
          429:'Bitte warte vor dem nächsten Versuch. Einen neuen Code gibt es nach einer Minute.'}
        if (r.status===401 && details) {
          if (kind==='einreichen') {
            receipt=null
            step(true,false)
            error[401]='Bitte fordere einen neuen Code an. Deine Angaben bleiben erhalten.'
          }
          data.code.value=''
          data.code.focus()
        }
        status.classList.add('fehler')
        status.textContent=error[r.status]||'Das hat nicht geklappt. Prüfe deine Verbindung und versuche es erneut.'
        return
      }
      if (code) {
        step(true,false)
        data.code.value=''
        data.code.focus()
        status.textContent='Der Code ist unterwegs und gilt zehn Minuten.'
        return
      }
      if (kind==='pruefen') {
        receipt=(await r.json()).beleg
        step(false,true)
        data.code.value=''
        status.textContent='Deine Adresse ist bestätigt. Du hast jetzt 60 Minuten für deine Bewerbung.'
        data.namedItem('name').focus()
        return
      }
      form.replaceChildren(status)
      status.textContent=details?'Danke für deine Bewerbung! Wir melden uns per E-Mail. Ein Konto entsteht erst nach einer Einladung.':'Danke! Deine Antwort steht jetzt bei deiner Bewerbung.'
    } catch { status.textContent='Keine Verbindung. Dein Text ist noch da. Versuche es erneut.' }
    finally { next.disabled=false; if (details && form.contains(details)) document.querySelector('#adresse-aendern').disabled=false }
  }
  if (details) {
    step(false,false)
    data.code.addEventListener('input',()=>{
      if (/^[0-9]{6}$/.test(data.code.value)) void send('pruefen')
    })
    document.querySelector('#nochmal').onclick=()=>send('code')
    document.querySelector('#adresse-aendern').onclick=e=>{
      step(false,false)
      receipt=null
      data.code.value=''
      status.textContent=''
      next.textContent='Bestätigungscode anfordern'
      data.mail.focus()
    }
  }
  form.onsubmit=e=>{
    e.preventDefault()
    void send(details?(!check.hidden?'pruefen':details.hidden?'code':'einreichen'):'antwort')
  }
})()
