// Private changes run independently of the revisions of shared posts.
const personal=()=>profile().persoenlich||{}
const remembered=f=>personal().gemerkt?.includes(f.id)??false
const subscribed=f=>!personal().stumm?.includes(f.id) && (
  personal().abos?.includes(f.id) || f.person===profile().name || f.beitraege.some(b=>b.person===profile().name)
)
// There is nothing left to read for deleted comments.
function commentRemoved(h) {
  const number=commentNumber(h)
  if (!number) return false
  const [area,identifier]=inboxTopic(h.ziel).split('/')
  const e=({frage:questions,aufgabe:tasks,wissen:data.dokumente,feedback:data.feedback})[area]?.find(e=>e.id===identifier)
  return !!(e?.beitraege??e?.kommentare)?.[number-1]?.geloescht
}
const inInbox=()=> (profile().hinweise||[]).filter(h=>h.art!=='direkt' && !commentRemoved(h)).slice(0,100)
// An article and its comments share one topic. A decision stays separate from
// the underlying question even with the same ID.
const inboxTopic=target=>target.split('?')[0].split('/').slice(0,2).join('/')
const commentNumber=h=>Number(new URLSearchParams(h.ziel.split('?')[1]).get('kommentar'))
function mentionedPlaces(notices) {
  return [...new Set(notices.filter(h=>h.art==='erwaehnung').map(commentNumber))].sort((a,b)=>a-b)
}
function isNew(h) {
  return messageRules.isNewNotice(profile(),h)
}
const newMail=()=>inInbox().filter(isNew)
let pending=0
async function savePersonal(command) {
  const account=profile().id
  pending++
  try {
    const reply=await fetch('/api/persoenlich',{
      method:'PUT',keepalive:true,body:JSON.stringify(command),
      headers:{'Content-Type':'application/json','X-Mitte-Profil':String(account)}
    })
    if (reply.status===401) return toHomePage()
    if (!reply.ok) throw new Error()
    const state=await reply.json()
    if (profile().id!==account) return false
    if ((state.stand||0)>=(personal().stand||0)) {
      synced++
      profile().persoenlich=state
      // Read status must change neither an open form nor the scroll position.
      if (['start','fragen','abgeschlossen','gespeichert'].includes(page)) draw()
      else bar()
      systemNotices.sync(shared.lesestand())
    }
    return true
  } catch {
    notice('Die persönliche Änderung konnte nicht gespeichert werden. Bitte versuche es erneut.')
    return false
  } finally { pending-- }
}

function firstUnread(f) {
  const from=personal().gelesen?.[f.id]||0
  const me=profile().name
  for (let i=from;i<f.beitraege.length;i++) if (f.beitraege[i].person!==me && !f.beitraege[i].geloescht) return i
  return -1
}

function newReplies(f,first) {
  if (first<0) return 0
  const me=profile().name
  let count=1
  for (let i=first+1;i<f.beitraege.length;i++) if (f.beitraege[i].person!==me && !f.beitraege[i].geloescht) count++
  return count
}

// Only actually visible replies count. Fast scrolling produces a single write. An
// older tab must not reset the read status.
let observer, readTimer, readMarker
let fieldSize
function reportRead() {
  clearTimeout(readTimer)
  if (!readMarker) return
  const {id,anzahl: count}=readMarker
  readMarker=null
  if (count>(personal().gelesen?.[id]||0)) void savePersonal({art:'gelesen',id,anzahl: count})
}
function observeReading() {
  observer?.disconnect()
  fieldSize?.disconnect()
  fieldSize=null
  if (readMarker && (page!=='frage' || id!==readMarker.id)) reportRead()
  if (page!=='frage' || !question || document.hidden) return
  let count=firstUnread(question)
  if (count<0) return
  // The auto-growing input field covers the lower part of the reading area.
  const field=$('#beitrag')
  const fieldHeight=field?.offsetHeight||0
  if (field) {
    fieldSize=new ResizeObserver(()=>{
      if (field.offsetHeight!==fieldHeight) requestAnimationFrame(()=>{
        if (field.isConnected && field.offsetHeight!==fieldHeight) observeReading()
      })
    })
    fieldSize.observe(field)
  }
  const entries=all('.austausch .beitragszeile')
  // A direct link to a late reply must not report skipped posts as read.
  const identifier=question.id, seen=new Set()
  observer=new IntersectionObserver(visible=>{
    if (document.hidden || page!=='frage' || id!==identifier) return
    for (const e of visible) {
      if (e.isIntersecting && e.intersectionRect.height>0 && e.target.isConnected) seen.add(e.target)
    }
    const before=count
    while (count<entries.length && (seen.has(entries[count]) || question.beitraege[count].person===profile().name || question.beitraege[count].geloescht)) count++
    if (count<=Math.max(before,readMarker?.anzahl||0,personal().gelesen?.[id]||0)) return
    readMarker={id,anzahl: count}
    clearTimeout(readTimer)
    readTimer=setTimeout(reportRead,350)
  },{root:mainPart,rootMargin:`0px 0px -${fieldHeight}px 0px`,threshold:0.001})
  entries.slice(count).forEach(el=>observer.observe(el))
}
// Confirm only the state at opening. Even a background tab must not clear
// notices that arrived in the meantime when it becomes visible.
let openMail
function targetRead() {
  openMail=null
  if (page==='neuigkeiten' && personal().neuigkeiten!==currentVersion) {
    openMail={art:'neuigkeiten',version:currentVersion}
  } else {
    if (!['aufgabe','frage','entscheidung','projekt','wissen','feedback'].includes(page) || !id || id==='neu') return
    if (tabBar==='bearbeiten' || (page==='wissen' && tabBar && tabBar!=='kommentare')) return
    const topic=page+'/'+id
    if (!targetTitle(topic)) return
    const number=new URLSearchParams(location.search).get('kommentar')
    if (number && !document.querySelectorAll('.austausch .beitragszeile')[Number(number)-1]) return
    const numbers=newMail().filter(h=>inboxTopic(h.ziel)===topic).map(h=>h.id)
    if (numbers.length) openMail={art:'post',nummern: numbers}
  }
  reportVisibleMail()
}
function reportVisibleMail() {
  if (document.hidden || !openMail) return
  const command=openMail
  openMail=null
  void savePersonal(command)
}
document.addEventListener('visibilitychange',()=>{
  if (!data) return
  if (document.hidden) reportRead()
  else reportVisibleMail()
  observeReading()
})
window.addEventListener('pagehide',reportRead)

function rememberQuestion(f) {
  const button=(kind,isSet,title,active)=>`<button type="button" class="weiter" data-privat="${kind}" aria-pressed="${isSet}" aria-label="${title}" title="${isSet?active:title}">
    ${icon(kind==='gemerkt'?'lesezeichen':'glocke',16)}<span>${isSet?active:title}</span></button>`
  return `<div class="merkaktionen">${button('gemerkt',remembered(f),'Speichern','Gespeichert')}
    ${button('abos',subscribed(f),'Abonnieren','Abonniert')}</div>`
}
function targetTitle(target) {
  const [area,identifier]=target.split('?')[0].split('/')
  if (area==='aufgabe') {
    const a=tasks.find(a=>a.id===identifier)
    if (a) return shortcut(a)+' · '+a.titel
  }
  if (area==='entscheidung') return findQuestion(identifier)?.verlauf.at(-1)?.ergebnis
  if (area==='frage') return findQuestion(identifier)?.titel
  if (area==='projekt') return findProject(identifier)?.titel
  if (area==='feedback') return data.feedback.find(t=>t.id===identifier)?.titel
  if (area==='wissen') return documentation.titel(identifier)
}
function noticeList(list) {
  return `<div class="liste postliste">${list.map(h=>{
    const title=targetTitle(h.ziel)
    const message=h.art==='direkt' && new URLSearchParams(h.ziel.split('?')[1]).get('nachricht')
    const group=message && Array.isArray(data.nachrichten.find(m=>m.id===message)?.an)
    const subject=group?'Du hast eine neue Gruppennachricht':h.art==='diskussion' && findQuestion(h.ziel.split('/')[1])?.vorstellung?'Neue Vorstellung':h.betreff
    return `<a class="reihe ${isNew(h)?'ungelesen':''}" href="/os/${text(h.ziel)}">
      ${icon(({erwaehnung:'person',zuweisung:'aufgaben',antwort:'chat',artikel:'buch',entscheidung:'entscheidung',diskussion:'diskussion',projekt:'projekte'})[h.art]||'post',17)}
      <span class="beschreibung"><strong>${text(title||subject)}</strong>${title?`<small>${text(subject)}</small>`:''}</span>
      <small>${distance(h.zeit)}</small></a>`
  }).join('')}</div>`
}
function mailSelection() {
  const {mail={}}=personal()
  function option(name,title) {
    const active=mail && typeof mail==='object' && !Array.isArray(mail) && ((name!=='morgen' && !Object.hasOwn(mail,name)) || mail[name]===true)
    return `<label><input type="checkbox" data-mail="${name}" ${active?'checked':''}>${title}</label>`
  }
  return `<section class="mailwahl"><h2>Sofort per E-Mail</h2>
    ${option('direkt','Direkt- und Gruppennachrichten')}${option('erwaehnung','Persönliche Erwähnungen')}
    ${profile().terminversand?option('termin','Einladungen, Antworten, Änderungen und Absagen zu Terminen'):''}
    ${option('diskussion','Neue Diskussionen unter „Allgemein“ und in meinen Projekten')}
    ${option('antwort','Antworten auf meine Beiträge und in abonnierten Diskussionen')}
    ${option('zuweisung','Mir zugewiesene Aufgaben')}${option('aufgabe','Änderungen an meinen Aufgaben')}
    <small>Bei Antworten und Aufgaben kommt die erste Neuigkeit sofort. Weitere sammeln wir und schicken höchstens alle 30 Minuten eine gemeinsame Mail.</small>
    ${option('entscheidung','Neue Entscheidungen')}${profile().verwaltung?option('feedback','Neues Feedback'):''}
    <h2>Rückblicke</h2>
    ${option('tag','Täglich · Diskussionen und Projektaktivität vom Vortag')}
    ${profile().staging?option('morgen','Um 8 Uhr auch neue Mitglieder, Vorstellungen und Funktionen zeigen')+'<small>Erweitert den täglichen Rückblick und schaltet ihn bei Bedarf ein. Keine zusätzliche Tagesmail. Die Zeit gilt für Berlin.</small>':''}
    ${option('woche','Montags · Wochenrückblick mit Vorstellungen, Diskussionen und Aufgaben')}
    <small>Wenn du beide wählst, ersetzt der Wochenrückblick am Montag den täglichen. So bekommst du höchstens eine Übersicht pro Tag und nur, wenn es Neuigkeiten gibt.</small>
    <small role="status" id="mailstatus"></small></section>`
}
document.addEventListener('change',async e=>{
  const field=e.target
  if (!field.dataset?.mail) return
  const info=$('#mailstatus')
  const fields=['tag','morgen'].includes(field.dataset.mail)?document.querySelectorAll('[data-mail=tag],[data-mail=morgen]'):[field]
  for (const f of fields) f.disabled=true
  info.textContent='Wird gespeichert …'
  const ok=await savePersonal({art:'mail',schalter:field.dataset.mail,aktiv:field.checked})
  if (!ok) field.checked=!field.checked
  info.textContent=ok?'Gespeichert':'Speichern fehlgeschlagen.'
  for (const f of fields) {
    if (ok) f.checked=personal().mail?.[f.dataset.mail]??(f.dataset.mail!=='morgen')
    f.disabled=false
  }
})
document.addEventListener('click',async e=>{
  const button=e.target.closest('[data-privat]')
  if (!button || !question) return
  const kind=button.dataset.privat
  const active=button.getAttribute('aria-pressed')!=='true'
  button.disabled=true
  if (await savePersonal({art: kind,id:question.id,aktiv: active}) && button.isConnected) {
    button.setAttribute('aria-pressed',String(active))
    button.title=active?(kind==='abos'?'Abonniert':'Gespeichert'):button.getAttribute('aria-label')
    button.querySelector('span').textContent=button.title
    if (active) notice(kind==='abos'?'Neue Antworten erscheinen im Posteingang.':'Unter Diskussionen → Gespeichert abgelegt.')
  }
  button.disabled=false
})
