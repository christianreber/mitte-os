// Direkte Anrufe zwischen zwei Mitgliedern. Das Gespräch selbst läuft auf der Raumseite
// in einem eigenen Tab oder Fenster, damit der Arbeitsbereich benutzbar bleibt.
const anrufe=(()=>{
  const kanal='BroadcastChannel' in window?new BroadcastChannel('mitte-anrufe'):null
  let konto,lauf,naechsterVersuch=0,startet=false
  let eingang=null,karte,still,ablauf,titel
  const moeglich=()=>['lokal','cloud'].includes(profil().konferenz)
  const kopfzeilen=()=>({'X-Mitte-Profil':String(konto)})
  const raum=id=>'/os/konferenz/'+id+'#direkt'
  const beenden=id=>fetch('/api/anrufe/'+id+'/beenden',{method:'POST',headers:kopfzeilen(),keepalive:true}).catch(()=>{})

  function taste(nummer,name,klein=false) {
    if (!moeglich() || !nummer || nummer===profil().id || daten.konten.find(k=>k.konto===nummer)?.bot) return ''
    return `<button type="button" class="${klein?'symbol':'zeile sekundaer'}" data-aktion="anrufen" data-wert="${Number(nummer)}"
      aria-label="${text(name)} anrufen" title="${text(name)} anrufen">${icon('telefon',klein?18:16)}${klein?'':'Anrufen'}</button>`
  }

  async function starten(nummer) {
    if (startet) return
    const app=inDesktopApp()
    if (!videoMoeglich()) return hinweis('Aktualisiere die Mitte App, um hier anzurufen. Im Browser geht es sofort.')
    // Der Tab muss direkt beim Klick entstehen, sonst blockiert ihn der Browser.
    const fenster=app?null:window.open('about:blank')
    if (!app && !fenster) return hinweis('Bitte erlaube MITTE im Browser, neue Tabs zu öffnen.')
    startet=true
    schliessen()
    try {
      const antwort=await fetch('/api/anrufe',{method:'POST',headers:{...kopfzeilen(),'Content-Type':'application/json'},
        body:JSON.stringify({an:nummer})})
      if (antwort.status===429) throw new Error('Zu viele Anrufe in kurzer Zeit. Bitte warte einen Moment.')
      if (!antwort.ok) throw new Error()
      const {id,status}=await antwort.json()
      if (status==='besetzt') throw new Error('Dieses Mitglied ist gerade in einem anderen Anruf.')
      if (status==='belegt') throw new Error('Du bist schon in einem Anruf.')
      if (app) window.open(raum(id))
      else if (fenster.closed) void beenden(id)
      else fenster.location.replace(raum(id))
    } catch (fehler) {
      fenster?.close()
      hinweis(fehler instanceof TypeError || !fehler.message?'Der Anruf ist gerade nicht möglich. Bitte prüfe die Verbindung.':fehler.message)
    } finally { startet=false }
  }

  function schliessen() {
    clearTimeout(ablauf)
    still?.()
    karte?.remove()
    if (titel && document.title===titel.neu) document.title=titel.alt
    still=karte=titel=undefined
    delete document.body.dataset.anruf
  }
  function zeigen(anruf,verpasst=false) {
    schliessen()
    const kann=videoMoeglich()
    const person=daten.konten.find(k=>k.konto===anruf.von)
    const name=person?.name??anruf.name
    // Die Karte nimmt beim Schreiben keinen Fokus weg. Nur über einem offenen Dialog
    // muss sie selbst einer sein, weil sie sonst nicht bedienbar wäre.
    const vorrang=!!document.querySelector('dialog:modal')
    karte=document.createElement(vorrang?'dialog':'div')
    karte.className='anrufkarte'
    karte.setAttribute('role','alertdialog')
    karte.setAttribute('aria-labelledby','anrufname')
    karte.setAttribute('aria-describedby','anruftext')
    karte.innerHTML=`<div class="zeile">${mitgliedsbild(name,person?.foto)}
        <p${vorrang?' tabindex="-1" autofocus':''}><strong id="anrufname">${text(name)}</strong><span id="anruftext">${verpasst?'Verpasster Anruf':kann?'ruft dich an':'ruft dich an. Aktualisiere die Mitte App oder nimm im Browser an.'}</span></p></div>
      <div class="anrufwahl"></div>`
    const wahl=karte.querySelector('.anrufwahl')
    const knopf=(inhalt,stil,aktion)=>{
      const b=document.createElement('button')
      b.type='button'
      b.className=stil
      b.innerHTML=inhalt
      b.onclick=aktion
      wahl.append(b)
    }
    if (verpasst) {
      knopf('Schließen','sekundaer',()=>{
        kanal?.postMessage({konto,gelesen:anruf.id})
        schliessen()
      })
      if (kann) knopf(icon('telefon',16)+'Zurückrufen','primaer',()=>{
        kanal?.postMessage({konto,gelesen:anruf.id})
        void starten(anruf.von)
      })
    } else {
      knopf('Ablehnen','ablehnen',()=>{
        schliessen()
        void beenden(anruf.id)
      })
      if (kann) knopf(icon('telefon',16)+'Annehmen','primaer',()=>{
        const fenster=window.open(raum(anruf.id))
        if (!fenster && !inDesktopApp()) return hinweis('Bitte erlaube MITTE im Browser, neue Tabs zu öffnen.')
        schliessen()
      })
    }
    karte.verpasst=verpasst?anruf.id:undefined
    karte.oncancel=e=>e.preventDefault()
    document.body.append(karte)
    if (vorrang) karte.showModal()
    else {
      karte.popover='manual'
      karte.showPopover()
    }
    if (verpasst) return
    // Die Desktop-App beobachtet nur diese Kennung und meldet den Anruf im System.
    document.body.dataset.anruf=anruf.id
    titel={alt:document.title,neu:name+' ruft an'}
    document.title=titel.neu
    still=klingelton(true)
    // Bei einem Netzausfall fehlt sonst die Nachricht, dass es nicht mehr klingelt.
    ablauf=setTimeout(schliessen,50000)
  }

  async function empfangen(anruf) {
    const vorher=eingang
    eingang=anruf
    if (anruf) return zeigen(anruf)
    if (!vorher) return
    schliessen()
    try {
      const antwort=await fetch('/api/anrufe/'+vorher.id,{headers:kopfzeilen()})
      if (!antwort.ok || (await antwort.json()).grund!=='verpasst') return
      // Der Dienst hat ihn inzwischen auch als Nachricht im Chat vermerkt.
      planen(500)
      if (!eingang) zeigen(vorher,true)
    } catch { /* Ohne Verbindung bleibt der Hinweis auf den verpassten Anruf aus. */ }
  }
  kanal?.addEventListener('message',({data})=>{
    if (data?.konto!==konto || !lauf) return
    if (data.gelesen) {
      if (karte?.verpasst===data.gelesen) schliessen()
    } else if ((data.anruf?.id??'')!==(eingang?.id??'')) void empfangen(data.anruf)
  })

  async function abhoeren(nr,signal) {
    let fehler=0
    while (!signal.aborted) {
      const beginn=Date.now(),bekannt=eingang?.id??''
      let pause=0
      try {
        const antwort=await fetch('/api/anrufe?kennt='+bekannt,{headers:{'X-Mitte-Profil':String(nr)},cache:'no-store',signal})
        if ([401,403,404].includes(antwort.status)) return
        if (!antwort.ok) throw new Error()
        const {anruf}=await antwort.json()
        if (signal.aborted) return
        fehler=0
        if ((anruf?.id??'')!==bekannt) {
          kanal?.postMessage({konto:nr,anruf})
          void empfangen(anruf)
        } else pause=Math.max(0,1000-(Date.now()-beginn))
      } catch {
        if (signal.aborted) return
        pause=Math.min(30000,2000*2**fehler++)
      }
      if (pause) await new Promise(resolve=>setTimeout(resolve,pause))
    }
  }
  // Nur ein Tab je Browser wartet auf Anrufe und gibt sie an die übrigen weiter.
  async function verbinden() {
    const eigener=lauf=new AbortController()
    const nr=konto
    try {
      if (navigator.locks) await navigator.locks.request('mitte-anrufe-'+nr,{signal:eigener.signal},()=>abhoeren(nr,eigener.signal))
      else await abhoeren(nr,eigener.signal)
    } catch { /* Ein Kontowechsel bricht das Warten ab. */ }
    if (lauf===eigener) {
      lauf=undefined
      naechsterVersuch=Date.now()+30000
    }
  }
  function aktualisieren() {
    if (konto!==profil().id) {
      lauf?.abort()
      lauf=undefined
      schliessen()
      eingang=null
      konto=profil().id
      naechsterVersuch=0
    }
    if (konto && !lauf && moeglich() && Date.now()>=naechsterVersuch) void verbinden()
  }
  return {taste,starten,aktualisieren}
})()
