// Dieselbe Datei dient der Anmeldeseite und „Sicherheit“. Geprüft wird ausschließlich im Dienst.
const passkeygeraet=(() => {
  const verfuegbar=!!window.PublicKeyCredential && !!navigator.credentials
  const bytes=wert=>Uint8Array.from(atob(wert.replace(/-/g,'+').replace(/_/g,'/')),z=>z.charCodeAt(0))
  const kodieren=wert=>btoa(Array.from(new Uint8Array(wert),b=>String.fromCharCode(b)).join(''))
    .replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')
  const kennungen=liste=>liste?.map(p=>({...p,id:bytes(p.id)}))
  function antwort(p,felder) {
    const response={}
    for (const feld of felder) if (p.response[feld]) response[feld]=kodieren(p.response[feld])
    return {id:p.id,rawId:kodieren(p.rawId),type:p.type,clientExtensionResults:{},response}
  }
  async function einrichten(optionen) {
    const p=await navigator.credentials.create({publicKey:{...optionen,challenge:bytes(optionen.challenge),
      user:{...optionen.user,id:bytes(optionen.user.id)},excludeCredentials:kennungen(optionen.excludeCredentials)}})
    const ergebnis=antwort(p,['clientDataJSON','attestationObject'])
    ergebnis.response.transports=p.response.getTransports?.()||[]
    return ergebnis
  }
  async function verwenden(optionen,{signal,vorschlag=false}={}) {
    const p=await navigator.credentials.get({signal,...(vorschlag?{mediation:'conditional'}:{}),publicKey:{...optionen,challenge:bytes(optionen.challenge),
      allowCredentials:kennungen(optionen.allowCredentials)}})
    return antwort(p,['clientDataJSON','authenticatorData','signature','userHandle'])
  }
  // Der Browser nennt Abbruch, Zeitüberschreitung und fehlende Passkeys absichtlich gleich.
  const abgebrochen=e=>e?.name==='NotAllowedError' || e?.name==='AbortError'
  return {verfuegbar,einrichten,verwenden,abgebrochen}
})()

;(() => {
  const knopf=document.querySelector('#passkey-anmelden'),anmeldung=document.querySelector('#anmeldung')
  if (!knopf || !anmeldung || !passkeygeraet.verfuegbar) return
  const iphone=knopf.dataset.iphone==='ja'?anmeldung.elements.weiter.value:null
  knopf.hidden=false
  const meldung=document.createElement('p')
  meldung.setAttribute('role','alert')
  knopf.after(meldung)
  let lauf,angebot,bis=0,auswahl=false,gesendet=false,ablauf

  function stoppen() {
    clearTimeout(ablauf)
    lauf?.abort()
    lauf=null
  }

  // Vorschlag und Knopf teilen dieselbe Anfrage, auch bei einem sofortigen Klick.
  async function vorbereiten() {
    const r=await fetch('/api/passkeys/anmelden',{method:'PUT',...(iphone?{
      headers:{'Content-Type':'application/json'},body:JSON.stringify({iphone})}:{})})
    if (r.status===429) throw Object.assign(new Error(),{text:await r.text()})
    if (!r.ok) throw new Error()
    return r.json()
  }
  function abschicken(passkey) {
    const form=document.createElement('form')
    form.method='post'
    form.action='/zweiter-faktor'
    const felder=[['passkey',JSON.stringify(passkey)],['weiter',iphone||anmeldung.elements.weiter.value]]
    if (iphone) felder.push(['iphone','verbinden'])
    for (const [name,wert] of felder) {
      const feld=document.createElement('input')
      feld.type='hidden'
      feld.name=name
      feld.value=wert
      form.append(feld)
    }
    document.body.append(form)
    form.submit()
  }
  function mailfeldFokussieren() {
    // Laufende Eingaben in Ruhe lassen und mobil keine Tastatur öffnen.
    if (!document.hidden && document.activeElement===document.body &&
        matchMedia('(pointer: fine)').matches && !document.getElementById('fehler') &&
        !anmeldung.elements.mail.value && !anmeldung.elements.passwort.value) {
      anmeldung.elements.mail.focus({preventScroll:true})
    }
  }
  async function starten(anlass) {
    const vorschlag=anlass!=='knopf'
    if (gesendet || (vorschlag && (iphone || lauf || !auswahl || document.hidden))) return
    stoppen()
    const vorgang=lauf=new AbortController()
    const {signal}=vorgang
    knopf.disabled=!vorschlag
    if (!vorschlag) meldung.textContent=''
    try {
      if (!angebot || Date.now()>=bis) {
        bis=Date.now()+285000
        angebot={anfrage:vorbereiten()}
      }
      // Bei vorbereitetem Angebot die Auswahl noch im Klick auf den Knopf öffnen.
      const optionen=angebot.optionen??await angebot.anfrage
      if (signal.aborted) return
      angebot.optionen=optionen
      // Browser dürfen den Vorschlag länger offenhalten als die fünf Minuten des Dienstes.
      if (vorschlag) ablauf=setTimeout(stoppen,Math.max(0,bis-Date.now()))
      const auswahlfenster=passkeygeraet.verwenden(optionen,{signal,vorschlag})
      // Erst jetzt kann der Passwortmanager beim ersten Fokus auch Passkeys anbieten.
      if (anlass==='laden') requestAnimationFrame(()=>{
        if (lauf===vorgang) mailfeldFokussieren()
      })
      const passkey=await auswahlfenster
      if (signal.aborted || gesendet) return
      gesendet=true
      abschicken(passkey)
    } catch (e) {
      if (signal.aborted) return
      angebot=null
      if (!vorschlag) meldung.textContent=e.text||(passkeygeraet.abgebrochen(e)?
        'Es wurde kein Passkey verwendet. Versuche es erneut oder melde dich mit Passwort und Code an.':
        'Die Anmeldung mit Passkey ist gerade nicht möglich. Melde dich mit Passwort und Code an.')
    } finally {
      if (lauf===vorgang) {
        clearTimeout(ablauf)
        lauf=null
        knopf.disabled=gesendet
      }
    }
  }
  knopf.onclick=()=>starten('knopf')
  anmeldung.addEventListener('submit',()=>{
    gesendet=true
    stoppen()
  })
  addEventListener('pagehide',stoppen)
  addEventListener('pageshow',e=>{
    if (!e.persisted) return
    gesendet=knopf.disabled=false
    angebot=null
    void starten('vorschlag')
  })
  anmeldung.elements.mail.addEventListener('focus',()=>starten('vorschlag'))
  document.addEventListener('visibilitychange',()=>starten('vorschlag'))

  // Der Browser bietet gespeicherte Passkeys zusammen mit dem Login an.
  ;(async()=>{
    // Eine Gerätefreigabe setzt die ausdrückliche Auswahl des Knopfs voraus.
    if (iphone) return
    // In der Mac-App belegt schon der automatische Vorschlag den Systemdialog.
    // Dort startet nur der ausdrückliche Klick die Passkey-Auswahl.
    if (navigator.userAgent.includes('Electron/') && navigator.userAgent.includes('Macintosh')) return
    try { auswahl=await PublicKeyCredential.isConditionalMediationAvailable?.() } catch {}
    if (auswahl) await starten('laden')
  })()
})()
