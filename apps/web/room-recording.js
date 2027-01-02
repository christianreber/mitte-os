async function retrieve(path,headers,command) {
  const r=await fetch(path+'/aufnahme',{headers:{...headers,...command && {'Content-Type':'application/json'}},
    ...command && {method:'POST',body:JSON.stringify(command)},signal:AbortSignal.timeout(15000)})
  if (!r.ok) throw Object.assign(new Error(),{status:r.status})
  return r.json()
}

function fill(field,title,paragraphs,buttons) {
  const header=document.createElement('h2')
  header.textContent=title
  field.replaceChildren(header,...paragraphs.map(text=>{
    const p=document.createElement('p')
    p.textContent=text
    return p
  }))
  const row=document.createElement('div')
  for (const [name,action,important] of buttons) {
    const button=document.createElement('button')
    button.textContent=name
    if (important) button.className='primaer'
    button.onclick=async()=>{
      for (const b of row.children) b.disabled=true
      await action()
      for (const b of row.children) b.disabled=false
    }
    row.append(button)
  }
  if (buttons.length) field.append(row)
  field.hidden=false
}

export function roomRecording(room,path,headers,{melden: report,beenden: finish}) {
  const fetchData=id=>document.getElementById(id)
  const question=fetchData('aufnahmefrage'),start=fetchData('aufzeichnen'),stop=fetchData('aufnahmestopp')
  const info=fetchData('aufnahmeinfo').querySelector('span'),display=fetchData('aufnahme')
  const permission='Mit dem Beitritt erlaubst du Aufnahmen.'
  const now=fetchData('aufnahmestart'),activated=!!document.body.dataset.aufnahmen
  let state,connected=false,end=false,clock,shown=false,query=0,sending=false
  const visible=()=>!!state?.aktiv || !!room.isRecording

  function hide() {
    const focus=question.contains(document.activeElement)
    question.hidden=true
    start.setAttribute('aria-expanded','false')
    if (focus && !start.hidden) start.focus({preventScroll:true})
  }
  function questions() {
    shown=true
    question.hidden=false
    start.setAttribute('aria-expanded','true')
  }
  function apply(fresh) {
    const previous=state?.aktiv
    state=fresh
    const a=fresh.aktiv
    if (!connected) {
      const text=a?.status==='startet'?'Aufnahme startet. Mit dem Beitritt stimmst du zu.':
        a?.status==='laeuft'?'Aufnahme läuft. Mit dem Beitritt stimmst du zu.':permission
      if (info.textContent!==text) info.textContent=text
      return
    }
    display.hidden=!visible()
    const label=a?.status==='stoppt'?'Aufnahme wird beendet …':a?.status==='startet'?'Aufnahme startet …':'Aufnahme läuft'
    if (display.title!==label) display.title=display.firstElementChild.textContent=label
    display.classList.toggle('wartet',!!a && a.status!=='laeuft')
    stop.hidden=!a?.eigene
    if (a?.eigene) stop.textContent=a.status==='stoppt'?'Wird gestoppt …':'Aufnahme stoppen'
    stop.disabled=sending || a?.status==='stoppt'
    start.hidden=!fresh.moeglich || visible()
    if (start.hidden) {
      shown=true
      hide()
    } else if (!shown) questions()
    if (previous && !a) report(fresh.letzte?.status==='fehlgeschlagen'?'Die Aufnahme ist fehlgeschlagen.':'Aufnahme beendet.')
  }
  function plan() {
    clearTimeout(clock)
    if (!end && activated) clock=setTimeout(refresh,['startet','stoppt'].includes(state?.aktiv?.status)?1000:10000)
  }
  async function refresh() {
    if (end || !activated || sending) return
    const nr=++query
    try {
      const fresh=await retrieve(path,headers)
      if (!end && nr===query) apply(fresh)
    } catch {
      if (end || nr!==query) return
      if (room.isRecording) {
        display.hidden=false
        start.hidden=true
        hide()
      }
      if (connected) report('Aufnahmestatus wird erneut geprüft.')
    }
    plan()
  }
  async function send(command) {
    if (sending || end) return
    sending=true
    ++query
    now.disabled=stop.disabled=true
    try {
      const fresh=await retrieve(path,headers,command)
      if (end) return
      sending=false
      apply(fresh)
    } catch {
      if (end) return
      sending=false
      report('Der Aufnahmestatus ist unklar. Bitte prüfe die Anzeige.')
      await refresh()
    } finally {
      sending=false
      now.disabled=false
      stop.disabled=state?.aktiv?.status==='stoppt'
      plan()
    }
  }

  fetchData('aufnahmeausblenden').onclick=fetchData('aufnahmespaeter').onclick=hide
  start.setAttribute('aria-controls',question.id)
  start.setAttribute('aria-expanded','false')
  start.onclick=()=>{
    if (!question.hidden) return hide()
    questions()
    now.focus({preventScroll:true})
  }
  question.onkeydown=e=>{
    if (e.key==='Escape') {
      e.stopPropagation()
      hide()
    }
  }
  now.onclick=()=>send({aktion:'starten',vorher:state?.letzte?.id??null})
  stop.onclick=()=>{
    if (state?.aktiv?.eigene) void send({aktion:'beenden',aufnahme:state.aktiv.id})
  }
  const {RoomEvent}=window.LivekitClient
  room.on(RoomEvent.DataReceived,(_data,person,_kind,topic)=>{
    if (!person && topic==='mitte.aufnahme') void refresh()
  }).on(RoomEvent.RecordingStatusChanged,()=>{ if (connected) void refresh() })
    .on(RoomEvent.Reconnected,()=>void refresh())
  return {
    laeuft:()=>!!state?.aktiv,
    async vorbereiten() {
      if (!activated) return
      fetchData('aufnahmeinfo').hidden=false
      info.textContent=permission
      await refresh()
    },
    async verbinden() {
      if (!activated) return true
      clearTimeout(clock)
      ++query
      try {
        const fresh=await retrieve(path,headers,{aktion:'verbunden'})
        if (end) return false
        connected=true
        apply(fresh)
        plan()
        return true
      } catch {
        finish('Der Aufnahmestatus ließ sich nicht prüfen. Bitte tritt erneut bei.')
        return false
      }
    },
    beenden() {
      end=true
      clearTimeout(clock)
      question.hidden=start.hidden=stop.hidden=display.hidden=true
    }
  }
}

// Guests without an invitation do not see the event. They withdraw their consent via the call
// link.
export async function guestRecordings(path,headers,field) {
  async function draw(state) {
    const own=state.aufnahmen.filter(a=>a.loeschbar)
    field.hidden=!own.length
    if (!own.length) return field.replaceChildren()
    fill(field,'Du bist in einer Aufnahme zu hören',['Du kannst deine Zustimmung widerrufen. Das Video wird aus MITTE gelöscht. Bereits heruntergeladene Kopien bleiben erhalten.'],
      own.map(a=>['Aufnahme vom '+new Date(a.beginn).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'})+' löschen',async()=>{
        try { await draw(await retrieve(path,headers,{aktion:'loeschen',aufnahme:a.id})) }
        catch { field.querySelector('p').textContent='Das Löschen hat nicht geklappt. Bitte versuche es erneut.' }
      }]))
  }
  try { await draw(await retrieve(path,headers)) } catch { field.hidden=true }
}
