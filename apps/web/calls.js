// Direct calls between two members. The conversation itself runs on the room page in
// its own tab or window, so that the workspace remains usable.
const calls=(()=>{
  const channel='BroadcastChannel' in window?new BroadcastChannel('mitte-anrufe'):null
  let account,run,nextAttempt=0,starting=false
  let inbox=null,card,still,expiry,title
  const possible=()=>['lokal','cloud'].includes(profile().konferenz)
  const headerLines=()=>({'X-Mitte-Profil':String(account)})
  const room=id=>'/os/konferenz/'+id+'#direkt'
  const finish=id=>fetch('/api/anrufe/'+id+'/beenden',{method:'POST',headers:headerLines(),keepalive:true}).catch(()=>{})

  function button(number,name,small=false) {
    if (!possible() || !number || number===profile().id || data.konten.find(k=>k.konto===number)?.bot) return ''
    return `<button type="button" class="${small?'symbol':'zeile sekundaer'}" data-aktion="anrufen" data-wert="${Number(number)}"
      aria-label="${text(name)} anrufen" title="${text(name)} anrufen">${icon('telefon',small?18:16)}${small?'':'Anrufen'}</button>`
  }

  async function launch(number) {
    if (starting) return
    const app=inDesktopApp()
    if (!videoPossible()) return notice('Aktualisiere die Mitte App, um hier anzurufen. Im Browser geht es sofort.')
    // The tab must be created directly on click, otherwise the browser blocks
    // it.
    const view=app?null:window.open('about:blank')
    if (!app && !view) return notice('Bitte erlaube MITTE im Browser, neue Tabs zu öffnen.')
    starting=true
    closeEntry()
    try {
      const reply=await fetch('/api/anrufe',{method:'POST',headers:{...headerLines(),'Content-Type':'application/json'},
        body:JSON.stringify({an:number})})
      if (reply.status===429) throw new Error('Zu viele Anrufe in kurzer Zeit. Bitte warte einen Moment.')
      if (!reply.ok) throw new Error()
      const {id,status}=await reply.json()
      if (status==='besetzt') throw new Error('Dieses Mitglied ist gerade in einem anderen Anruf.')
      if (status==='belegt') throw new Error('Du bist schon in einem Anruf.')
      if (app) window.open(room(id))
      else if (view.closed) void finish(id)
      else view.location.replace(room(id))
    } catch (error) {
      view?.close()
      notice(error instanceof TypeError || !error.message?'Der Anruf ist gerade nicht möglich. Bitte prüfe die Verbindung.':error.message)
    } finally { starting=false }
  }

  function closeEntry() {
    clearTimeout(expiry)
    still?.()
    card?.remove()
    if (title && document.title===title.neu) document.title=title.alt
    still=card=title=undefined
    delete document.body.dataset.anruf
  }
  function show(call,missed=false) {
    closeEntry()
    const can=videoPossible()
    const person=data.konten.find(k=>k.konto===call.von)
    const name=person?.name??call.name
    // The card does not take focus away while typing. Only above an open dialog must
    // it be one itself, because otherwise it could not be operated.
    const precedence=!!document.querySelector('dialog:modal')
    card=document.createElement(precedence?'dialog':'div')
    card.className='anrufkarte'
    card.setAttribute('role','alertdialog')
    card.setAttribute('aria-labelledby','anrufname')
    card.setAttribute('aria-describedby','anruftext')
    card.innerHTML=`<div class="zeile">${memberImage(name,person?.foto)}
        <p${precedence?' tabindex="-1" autofocus':''}><strong id="anrufname">${text(name)}</strong><span id="anruftext">${missed?'Verpasster Anruf':can?'ruft dich an':'ruft dich an. Aktualisiere die Mitte App oder nimm im Browser an.'}</span></p></div>
      <div class="anrufwahl"></div>`
    const choice=card.querySelector('.anrufwahl')
    const button=(content,style,action)=>{
      const b=document.createElement('button')
      b.type='button'
      b.className=style
      b.innerHTML=content
      b.onclick=action
      choice.append(b)
    }
    if (missed) {
      button('Schließen','sekundaer',()=>{
        channel?.postMessage({konto: account,gelesen:call.id})
        closeEntry()
      })
      if (can) button(icon('telefon',16)+'Zurückrufen','primaer',()=>{
        channel?.postMessage({konto: account,gelesen:call.id})
        void launch(call.von)
      })
    } else {
      button('Ablehnen','ablehnen',()=>{
        closeEntry()
        void finish(call.id)
      })
      if (can) button(icon('telefon',16)+'Annehmen','primaer',()=>{
        const view=window.open(room(call.id))
        if (!view && !inDesktopApp()) return notice('Bitte erlaube MITTE im Browser, neue Tabs zu öffnen.')
        closeEntry()
      })
    }
    card.verpasst=missed?call.id:undefined
    card.oncancel=e=>e.preventDefault()
    document.body.append(card)
    if (precedence) card.showModal()
    else {
      card.popover='manual'
      card.showPopover()
    }
    if (missed) return
    // The desktop app watches only this ID and reports the call to the system.
    document.body.dataset.anruf=call.id
    title={alt:document.title,neu:name+' ruft an'}
    document.title=title.neu
    still=ringtone(true)
    // Otherwise, in a network outage, the message that it is no longer ringing is
    // missing.
    expiry=setTimeout(closeEntry,50000)
  }

  async function receive(call) {
    const before=inbox
    inbox=call
    if (call) return show(call)
    if (!before) return
    closeEntry()
    try {
      const reply=await fetch('/api/anrufe/'+before.id,{headers:headerLines()})
      if (!reply.ok || (await reply.json()).grund!=='verpasst') return
      // The service has meanwhile also noted it as a message in the chat.
      plan(500)
      if (!inbox) show(before,true)
    } catch { /* Without a connection, the notice about the missed call does not appear. */ }
  }
  channel?.addEventListener('message',({data})=>{
    if (data?.konto!==account || !run) return
    if (data.gelesen) {
      if (card?.verpasst===data.gelesen) closeEntry()
    } else if ((data.anruf?.id??'')!==(inbox?.id??'')) void receive(data.anruf)
  })

  async function listen(nr,signal) {
    let error=0
    while (!signal.aborted) {
      const beginning=Date.now(),known=inbox?.id??''
      let pause=0
      try {
        const reply=await fetch('/api/anrufe?kennt='+known,{headers:{'X-Mitte-Profil':String(nr)},cache:'no-store',signal})
        if ([401,403,404].includes(reply.status)) return
        if (!reply.ok) throw new Error()
        const {anruf: call}=await reply.json()
        if (signal.aborted) return
        error=0
        if ((call?.id??'')!==known) {
          channel?.postMessage({konto:nr,anruf: call})
          void receive(call)
        } else pause=Math.max(0,1000-(Date.now()-beginning))
      } catch {
        if (signal.aborted) return
        pause=Math.min(30000,2000*2**error++)
      }
      if (pause) await new Promise(resolve=>setTimeout(resolve,pause))
    }
  }
  // Only one tab per browser waits for calls and passes them on to the others.
  async function connect() {
    const own=run=new AbortController()
    const nr=account
    try {
      if (navigator.locks) await navigator.locks.request('mitte-anrufe-'+nr,{signal:own.signal},()=>listen(nr,own.signal))
      else await listen(nr,own.signal)
    } catch { /* An account change aborts the waiting. */ }
    if (run===own) {
      run=undefined
      nextAttempt=Date.now()+30000
    }
  }
  function refresh() {
    if (account!==profile().id) {
      run?.abort()
      run=undefined
      closeEntry()
      inbox=null
      account=profile().id
      nextAttempt=0
    }
    if (account && !run && possible() && Date.now()>=nextAttempt) void connect()
  }
  return {taste: button,starten: launch,aktualisieren: refresh}
})()
