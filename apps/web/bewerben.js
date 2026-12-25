;(()=>{
  const form=document.querySelector('#bewerben'),daten=form.elements
  const status=document.querySelector('#status'),weiter=form.querySelector('button.weiter')
  const angaben=document.querySelector('#angaben'),id=crypto.randomUUID()
  const pruefung=document.querySelector('#pruefung')
  let beleg
  function schritt(pruefen,bereit) {
    pruefung.hidden=!pruefen
    angaben.hidden=!bereit
    daten.code.required=pruefen
    daten.code.disabled=!pruefen
    daten.namedItem('name').required=daten.inhalt.required=bereit
    daten.mail.readOnly=pruefen||bereit
    document.querySelector('#adresse-aendern').hidden=!daten.mail.readOnly
    weiter.textContent=bereit?'Bewerbung einreichen':pruefen?'Code prüfen':'Bestätigungscode anfordern'
  }
  const token=location.hash.slice(1)
  if (!angaben) {
    history.replaceState(null,'',location.pathname)
    if (!/^[a-f0-9]{48}$/.test(token)) {
      status.textContent='Öffne den vollständigen Link aus der E-Mail erneut.'
      weiter.disabled=true
      return
    }
  }
  async function senden(art) {
    if (weiter.disabled) return
    if (angaben && !daten.mail.reportValidity()) return
    const code=art==='code'
    const body=art==='einreichen'?new FormData(form):JSON.stringify(code?{mail:daten.mail.value}:art==='pruefen'?{mail:daten.mail.value,code:daten.code.value}:{token,id,text:daten.text.value})
    weiter.disabled=true
    if (angaben) document.querySelector('#adresse-aendern').disabled=true
    status.classList.remove('fehler')
    status.textContent='Wird gesendet …'
    try {
      const r=await fetch('/api/bewerben/'+art,{method:'POST',body,headers:body instanceof FormData?{'X-Mitte-Bewerbung':beleg}:{'Content-Type':'application/json'}})
      if (!r.ok) {
        const fehler={400:'Bitte prüfe deine Angaben und die Links zu deinen Profilen.',401:'Der Code stimmt nicht oder ist abgelaufen. Prüfe ihn oder fordere einen neuen an.',
          404:'Dieser Link ist abgelaufen. Bitte melde dich bei der Verwaltung.',409:'Für diese Adresse ist bereits eine Bewerbung offen.',
          413:'Bitte wähle ein kleineres Foto.',415:'Bitte wähle ein gültiges JPEG, PNG oder WebP bis 10 MB.',422:'Für diese Adresse ist der Versand in der Vorschau gesperrt.',
          429:'Bitte warte vor dem nächsten Versuch. Einen neuen Code gibt es nach einer Minute.'}
        if (r.status===401 && angaben) {
          if (art==='einreichen') {
            beleg=null
            schritt(true,false)
            fehler[401]='Bitte fordere einen neuen Code an. Deine Angaben bleiben erhalten.'
          }
          daten.code.value=''
          daten.code.focus()
        }
        status.classList.add('fehler')
        status.textContent=fehler[r.status]||'Das hat nicht geklappt. Prüfe deine Verbindung und versuche es erneut.'
        return
      }
      if (code) {
        schritt(true,false)
        daten.code.value=''
        daten.code.focus()
        status.textContent='Der Code ist unterwegs und gilt zehn Minuten.'
        return
      }
      if (art==='pruefen') {
        beleg=(await r.json()).beleg
        schritt(false,true)
        daten.code.value=''
        status.textContent='Deine Adresse ist bestätigt. Du hast jetzt 60 Minuten für deine Bewerbung.'
        daten.namedItem('name').focus()
        return
      }
      form.replaceChildren(status)
      status.textContent=angaben?'Danke für deine Bewerbung! Wir melden uns per E-Mail. Ein Konto entsteht erst nach einer Einladung.':'Danke! Deine Antwort steht jetzt bei deiner Bewerbung.'
    } catch { status.textContent='Keine Verbindung. Dein Text ist noch da. Versuche es erneut.' }
    finally { weiter.disabled=false; if (angaben && form.contains(angaben)) document.querySelector('#adresse-aendern').disabled=false }
  }
  if (angaben) {
    schritt(false,false)
    daten.code.addEventListener('input',()=>{
      if (/^[0-9]{6}$/.test(daten.code.value)) void senden('pruefen')
    })
    document.querySelector('#nochmal').onclick=()=>senden('code')
    document.querySelector('#adresse-aendern').onclick=e=>{
      schritt(false,false)
      beleg=null
      daten.code.value=''
      status.textContent=''
      weiter.textContent='Bestätigungscode anfordern'
      daten.mail.focus()
    }
  }
  form.onsubmit=e=>{
    e.preventDefault()
    void senden(angaben?(!pruefung.hidden?'pruefen':angaben.hidden?'code':'einreichen'):'antwort')
  }
})()
