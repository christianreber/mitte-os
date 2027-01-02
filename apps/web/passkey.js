// The same file serves the sign-in page and "Sicherheit". Verification happens only in the
// service.
const passkeyDevice=(() => {
  const available=!!window.PublicKeyCredential && !!navigator.credentials
  const bytes=value=>Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')),z=>z.charCodeAt(0))
  const encode=value=>btoa(Array.from(new Uint8Array(value),b=>String.fromCharCode(b)).join(''))
    .replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')
  const identifiers=list=>list?.map(p=>({...p,id:bytes(p.id)}))
  function reply(p,fields) {
    const response={}
    for (const field of fields) if (p.response[field]) response[field]=encode(p.response[field])
    return {id:p.id,rawId:encode(p.rawId),type:p.type,clientExtensionResults:{},response}
  }
  async function setUp(options) {
    const p=await navigator.credentials.create({publicKey:{...options,challenge:bytes(options.challenge),
      user:{...options.user,id:bytes(options.user.id)},excludeCredentials:identifiers(options.excludeCredentials)}})
    const result=reply(p,['clientDataJSON','attestationObject'])
    result.response.transports=p.response.getTransports?.()||[]
    return result
  }
  async function use(options,{signal,vorschlag: suggestion=false}={}) {
    const p=await navigator.credentials.get({signal,...(suggestion?{mediation:'conditional'}:{}),publicKey:{...options,challenge:bytes(options.challenge),
      allowCredentials:identifiers(options.allowCredentials)}})
    return reply(p,['clientDataJSON','authenticatorData','signature','userHandle'])
  }
  // The browser deliberately reports cancellation, timeout, and missing passkeys the same
  // way.
  const aborted=e=>e?.name==='NotAllowedError' || e?.name==='AbortError'
  return {verfuegbar: available,einrichten: setUp,verwenden: use,abgebrochen: aborted}
})()

;(() => {
  const button=document.querySelector('#passkey-anmelden'),signIn=document.querySelector('#anmeldung')
  if (!button || !signIn || !passkeyDevice.verfuegbar) return
  const iphone=button.dataset.iphone==='ja'?signIn.elements.weiter.value:null
  button.hidden=false
  const statusMessage=document.createElement('p')
  statusMessage.setAttribute('role','alert')
  button.after(statusMessage)
  let run,offer,until=0,selection=false,sent=false,expiry

  function stop() {
    clearTimeout(expiry)
    run?.abort()
    run=null
  }

  // Suggestion and button share the same request, even on an immediate click.
  async function prepare() {
    const r=await fetch('/api/passkeys/anmelden',{method:'PUT',...(iphone?{
      headers:{'Content-Type':'application/json'},body:JSON.stringify({iphone})}:{})})
    if (r.status===429) throw Object.assign(new Error(),{text:await r.text()})
    if (!r.ok) throw new Error()
    return r.json()
  }
  function submit(passkey) {
    const form=document.createElement('form')
    form.method='post'
    form.action='/zweiter-faktor'
    const fields=[['passkey',JSON.stringify(passkey)],['weiter',iphone||signIn.elements.weiter.value]]
    if (iphone) fields.push(['iphone','verbinden'])
    for (const [name,value] of fields) {
      const field=document.createElement('input')
      field.type='hidden'
      field.name=name
      field.value=value
      form.append(field)
    }
    document.body.append(form)
    form.submit()
  }
  function focusMailField() {
    // Leave ongoing input alone and do not open a keyboard on mobile.
    if (!document.hidden && document.activeElement===document.body &&
        matchMedia('(pointer: fine)').matches && !document.getElementById('fehler') &&
        !signIn.elements.mail.value && !signIn.elements.passwort.value) {
      signIn.elements.mail.focus({preventScroll:true})
    }
  }
  async function launch(occasion) {
    const suggestion=occasion!=='knopf'
    if (sent || (suggestion && (iphone || run || !selection || document.hidden))) return
    stop()
    const operation=run=new AbortController()
    const {signal}=operation
    button.disabled=!suggestion
    if (!suggestion) statusMessage.textContent=''
    try {
      if (!offer || Date.now()>=until) {
        until=Date.now()+285000
        offer={anfrage:prepare()}
      }
      // With a prepared offer, open the picker while still within the click on
      // the button.
      const options=offer.optionen??await offer.anfrage
      if (signal.aborted) return
      offer.optionen=options
      // Browsers may keep the suggestion open longer than the five minutes of the service.
      if (suggestion) expiry=setTimeout(stop,Math.max(0,until-Date.now()))
      const selectionWindow=passkeyDevice.verwenden(options,{signal,vorschlag: suggestion})
      // Only now can the password manager also offer passkeys on first focus.
      if (occasion==='laden') requestAnimationFrame(()=>{
        if (run===operation) focusMailField()
      })
      const passkey=await selectionWindow
      if (signal.aborted || sent) return
      sent=true
      submit(passkey)
    } catch (e) {
      if (signal.aborted) return
      offer=null
      if (!suggestion) statusMessage.textContent=e.text||(passkeyDevice.abgebrochen(e)?
        'Es wurde kein Passkey verwendet. Versuche es erneut oder melde dich mit Passwort und Code an.':
        'Die Anmeldung mit Passkey ist gerade nicht möglich. Melde dich mit Passwort und Code an.')
    } finally {
      if (run===operation) {
        clearTimeout(expiry)
        run=null
        button.disabled=sent
      }
    }
  }
  button.onclick=()=>launch('knopf')
  signIn.addEventListener('submit',()=>{
    sent=true
    stop()
  })
  addEventListener('pagehide',stop)
  addEventListener('pageshow',e=>{
    if (!e.persisted) return
    sent=button.disabled=false
    offer=null
    void launch('vorschlag')
  })
  signIn.elements.mail.addEventListener('focus',()=>launch('vorschlag'))
  document.addEventListener('visibilitychange',()=>launch('vorschlag'))

  // The browser offers saved passkeys together with the login.
  ;(async()=>{
    // A device approval requires explicitly choosing the button.
    if (iphone) return
    // In the Mac app, the automatic suggestion alone already occupies the
    // system dialog. There, only the explicit click starts the passkey picker.
    if (navigator.userAgent.includes('Electron/') && navigator.userAgent.includes('Macintosh')) return
    try { selection=await PublicKeyCredential.isConditionalMediationAvailable?.() } catch {}
    if (selection) await launch('laden')
  })()
})()
