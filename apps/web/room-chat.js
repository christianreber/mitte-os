// Only the current connection receives the history. LiveKit supplies the sender, never the message
// text.
export function roomChat(room,profiles) {
  const fetchData=id=>document.getElementById(id)
  const history=fetchData('verlauf'),input=fetchData('nachricht'),send=fetchData('senden')
  const error=fetchData('chatfehler'),counter=fetchData('ungelesen')
  const topic='lk.chat'
  const clock=new Intl.DateTimeFormat('de-DE',{timeStyle:'short'})
  let count=0,ended=false,pause=false
  function read() {
    count=0
    counter.hidden=true
    counter.textContent=''
    fetchData('chat').setAttribute('aria-label','Chat')
  }
  function message(text) {
    const p=document.createElement('p')
    // Link only visible web addresses. The rest of the content stays plain text.
    for (const part of text.split(/(https?:\/\/[^\s<>"']+)/i)) {
      if (!/^https?:\/\//i.test(part) || !URL.canParse(part)) {
        p.append(part)
        continue
      }
      const link=document.createElement('a')
      link.href=link.textContent=part
      link.target='_blank'
      link.rel='noopener noreferrer'
      p.append(link)
    }
    return p
  }
  function show(name,text,own=false) {
    if (ended || !text) return
    const bottom=history.scrollHeight-history.scrollTop-history.clientHeight<32
    const line=document.createElement('div')
    const author=document.createElement('b'),time=document.createElement('time')
    author.textContent=name
    time.textContent=clock.format(new Date())
    line.append(author,time,message(text))
    history.append(line)
    if (history.childElementCount>500) history.firstElementChild.remove()
    if (!own && fetchData('raumchat').hidden) {
      count++
      counter.hidden=false
      counter.textContent=count>99?'99+':String(count)
      fetchData('chat').setAttribute('aria-label','Chat · '+count+' ungelesen')
    } else if (bottom || own) history.scrollTop=history.scrollHeight
  }
  room.registerTextStreamHandler(topic,async(reader,{identity})=>{
    if (identity===room.localParticipant.identity) return
    const profile=/^mitglied-(\d+)$/.exec(identity)
    // People admitted afterward are not on the private guest list.
    const name=profile && (profiles.get(Number(profile[1]))?.name || room.remoteParticipants.get(identity)?.name)
    if (!name) return
    let text=''
    try {
      for await (const part of reader) {
        if (ended || text.length+part.length>input.maxLength) return
        text+=part
      }
      show(name,text.trim())
    } catch {
      if (!ended) error.textContent='Eine Nachricht kam nicht vollständig an.'
    }
  })
  input.oninput=()=>{send.disabled=pause || input.readOnly || !input.value.trim()}
  input.onkeydown=e=>{
    if (e.key==='Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault()
      if (!send.disabled) fetchData('schreiben').requestSubmit()
    }
  }
  fetchData('schreiben').onsubmit=async e=>{
    e.preventDefault()
    const text=input.value.trim()
    if (ended || !text || send.disabled) return
    send.disabled=input.readOnly=true
    error.textContent=''
    input.focus()
    try {
      await room.localParticipant.sendText(text,{topic:topic})
      show('Du',text,true)
      input.value=''
    } catch {
      if (!ended) error.textContent='Senden fehlgeschlagen. Versuche es erneut.'
    } finally {
      input.readOnly=false
      input.oninput()
    }
  }
  return {
    pause(active) {
      pause=active
      input.oninput()
    },
    oeffnen() {
      if (count) history.scrollTop=history.scrollHeight
      read()
      input.focus()
    },
    beenden() {
      ended=true
      room.unregisterTextStreamHandler(topic)
      read()
      history.replaceChildren()
      input.value=error.textContent=''
    }
  }
}
