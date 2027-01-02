// Recordings are below the event details. A running video stays untouched during sync.
const recordings=(()=>{
  let query=0,clock
  function length(s) {
    if (s<60) return s+' Sek.'
    const minutes=Math.round(s/60)
    if (minutes<60) return minutes+' Min.'
    return Math.floor(minutes/60)+' Std.'+(minutes%60?' '+minutes%60+' Min.':'')
  }
  function size(bytes) {
    const [divider,unit]=bytes>=1e9?[1e9,'GB']:bytes>=1e6?[1e6,'MB']:[1e3,'KB']
    return (bytes/divider).toLocaleString('de-DE',{maximumFractionDigits:1})+' '+unit
  }
  const day=t=>new Date(t).toLocaleString('de-DE',{day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'})
  const headerLine=a=>`<strong>Aufnahme vom ${day(a.beginn)}</strong><small>${[
    a.dauer!==null && length(a.dauer),
    a.groesse>0 && size(a.groesse),
    a.status==='fehlgeschlagen' && 'Fehlgeschlagen',
    a.status==='pruefung' && 'In Prüfung',
    a.status==='geloescht' && 'Gelöscht'
  ].filter(Boolean).join(' · ')}</small>`
  function draw(field,event,{aufnahmen:list,aktiv: active}) {
    field.hidden=!list.length && !active
    if (!field.firstChild) field.innerHTML=section('Aufnahmen')+'<small role="status"></small>'
    const state=field.querySelector('[role=status]')
    const statusMessage={startet:'Die Aufnahme startet …',laeuft:'Die Aufnahme läuft.',stoppt:'Die Aufnahme wird verarbeitet …'}[active?.status] || ''
    if (state.textContent!==statusMessage) state.textContent=statusMessage
    const old=new Map([...field.querySelectorAll('article')].map(e=>[e.dataset.aufnahme,e]))
    for (const a of list) {
      let e=old.get(a.id)
      old.delete(a.id)
      if (e?.dataset.status!==a.status) {
        const fresh=document.createElement('article')
        fresh.dataset.aufnahme=a.id
        fresh.dataset.status=a.status
        const file=`/api/termine/${event}/aufnahme/${a.id}.mp4`
        fresh.innerHTML=`<div class="aufnahme-kopf"><div>${headerLine(a)}</div>
          ${a.abspielbar?`<div class="aufnahme-aktionen">
            ${toastRegion.flag('aufnahmen',a.id,null,0,0)}
            <a class="weiter" href="${file}?download=1" download aria-label="Aufnahme vom ${day(a.beginn)} herunterladen">${icon('herunterladen',16)} Herunterladen</a>
            ${a.loeschbar?'<button type="button" class="weiter" data-loeschen>Löschen</button>':''}
          </div>`:a.loeschbar?'<button type="button" class="weiter" data-loeschen>Löschen</button>':''}</div>
          ${a.abspielbar?`<video controls preload="metadata" playsinline src="${file}" aria-label="Aufnahme vom ${day(a.beginn)}"></video>`:''}`
        if (e) e.replaceWith(fresh)
        else state.after(fresh)
        e=fresh
        const button=e.querySelector('[data-loeschen]')
        if (button) button.onclick=()=>remove(field,event,a.id)
      }
    }
    for (const e of old.values()) e.remove()
  }
  async function retrieve(event,command) {
    const r=await fetch('/api/termine/'+event+'/aufnahme',{method:command?'POST':'GET',body:JSON.stringify(command),
      headers:{'X-Mitte-Profil':String(profile().id),'Content-Type':'application/json'}})
    if (!r.ok) throw Object.assign(new Error(),{status:r.status})
    return r.json()
  }
  function remove(field,event,recording) {
    const form=events.dialog('Aufnahme löschen?','<p>Das Video wird für alle aus MITTE gelöscht. Bereits heruntergeladene Kopien bleiben erhalten.</p>','Für alle löschen')
    form.onsubmit=async e=>{
      e.preventDefault()
      const button=form.querySelector('[type=submit]')
      if (button.disabled) return
      button.disabled=true
      try {
        const fresh=await retrieve(event,{aktion:'loeschen',aufnahme: recording})
        form.closest('dialog').close()
        if (field.isConnected) {
          ++query
          draw(field,event,fresh)
          plan(fresh.aktiv)
        }
        notice('Aufnahme gelöscht.')
      } catch {
        form.querySelector('.termin-fehler').textContent='Löschen nicht möglich. Bitte versuche es erneut.'
        button.disabled=false
      }
    }
  }
  function plan(active) {
    clearTimeout(clock)
    clock=setTimeout(show,document.hidden?60000:active?2000:15000)
  }
  async function show() {
    clearTimeout(clock)
    const field=$('[data-aufnahmen]'),nr=++query,account=profile().id
    if (!field || !profile().aufnahmen) return
    const event=field.dataset.aufnahmen
    let fresh
    try {
      fresh=await retrieve(event)
      if (nr!==query || !field.isConnected || account!==profile().id) return
      draw(field,event,fresh)
    } catch (e) {
      // Anyone no longer invited also does not keep an opened recording.
      if (nr===query && [401,403,404].includes(e.status)) {
        field.hidden=true
        return field.replaceChildren()
      }
    }
    if (nr===query) plan(fresh?.aktiv)
  }
  // A call opens in its own tab. Check immediately on return.
  document.addEventListener('visibilitychange',()=>{
    if (!document.hidden && $('[data-aufnahmen]')) void show()
  })
  return {anzeigen: show}
})()
