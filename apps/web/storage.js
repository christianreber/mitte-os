// The session applies to the browser, unsaved input stays in the tab.
let leave=false
function toHomePage(target='/') {
  leave=true
  systemNotices.zuruecksetzen()
  document.body.replaceChildren()
  location.replace(target)
}
async function signOut() {
  if (isOpen || typing) return notice('Bitte warte, bis deine Änderungen gespeichert sind.')
  try {
    const reply=await fetch('/abmelden',{method:'POST'})
    if (!reply.ok) throw new Error()
    toHomePage()
  } catch {
    notice('Abmelden fehlgeschlagen. Bitte prüfe die Verbindung.')
  }
}
// Only extend in the visible workspace. The regular polling of the
// data state must not keep an unused session alive.
let extensionRunning=false, nextExtension=0
async function extendSession() {
  if (leave || document.hidden || !profile().id || extensionRunning) return
  extensionRunning=true
  nextExtension=Date.now()+60000
  try {
    const reply=await fetch('/api/sitzung',{method:'PUT',headers:{'X-Mitte-Profil':String(profile().id)}})
    if (reply.status===401) return toHomePage()
    if (reply.ok) nextExtension=Date.now()+30*60*1000
  } catch {
    // After an interruption, try again on the next interaction.
  } finally {
    extensionRunning=false
  }
}
window.addEventListener('pageshow',e=>{ if (e.persisted) extendSession() })
document.addEventListener('visibilitychange',extendSession)
function activity(e) {
  if (e.isTrusted && data && !leave) {
    if (Date.now()-lastAction>30000) plan(0)
    lastAction=Date.now()
  }
  if (e.isTrusted && Date.now()>=nextExtension) extendSession()
}
for (const event of ['pointerdown','keydown','wheel']) {
  document.addEventListener(event,activity,{passive:true,capture:true})
}

let version=0, isOpen=false, typing=false, reads=false, conflict=false
let baseState=new Map(), revisions={}, synced=0
const departments=['teams','projekte','aufgaben','fragen','dokumente','nachrichten','feedback']
function remember(state) {
  if (!state.profil.staging) return
  revisions=state.fassungen
  baseState=new Map()
  for (const area of departments) {
    for (const value of state.daten[area]) baseState.set(area+'/'+value.id,JSON.stringify(value))
  }
}

// Otherwise an open desktop app stays on the old interface after deployments. Wait for
// two identical responses, because both versions can be running during the switch.
let offered, confirmed=false
function rememberInterface(reply) {
  const fresh=reply.headers.get('X-Mitte-Oberflaeche')
  confirmed=fresh===offered && /^[0-9a-f]{20}$/.test(fresh)
  offered=fresh
}

function refreshDesktop() {
  const here=document.documentElement.dataset.oberflaeche
  if (!confirmed || !here || here===offered) return
  if (!inDesktopApp()) return
  // Only while reading, never in the editor. Lazily loading content can shift the reading
  // place.
  if (page==='frage' && (!$('#seite .austausch') || ![mainPart,document.body].includes(document.activeElement) ||
      $('#seite [data-umfrage],#seite [data-terminbeitrag],#seite [data-bild]'))) return
  if (!['start','aufgaben','fragen','frage','abgeschlossen','gespeichert','entscheidungen','projekte'].includes(page) ||
      Date.now()-lastAction<10000 || !window.getSelection().isCollapsed ||
      document.activeElement.matches('input,textarea,select,[contenteditable]') ||
      document.querySelector('body[data-anruf],:popover-open,dialog[open],details[open],iframe,video,audio,#profilmenue:not([hidden]),body.offen,[aria-haspopup][aria-expanded="true"]')) return
  if (hasLocalDraft()) return
  try {
    // Even with stale caches, load at most once per target and window.
    const feature='mitte-oberflaeche-'+offered
    const last=Number(sessionStorage.getItem('mitte-neuladen'))
    if (sessionStorage.getItem(feature) || Date.now()-last<120000) return
    if (page==='frage') history.replaceState({...history.state,nachAktualisierung:readingPosition()},'')
    sessionStorage.setItem(feature,'1')
    sessionStorage.setItem('mitte-neuladen',String(Date.now()))
  } catch { return }
  location.reload()
  return true
}

function hasLocalDraft() {
  return objectDrafts.size || [...notes.values()].some(e=>e.wert || e.antwortAuf!==undefined) ||
    shared.hasDraft() || posts.hasDraft() || documentation.hasDraft() || applications.hasDraft() ||
    document.querySelector('[data-geaendert]')
}

async function load(since) {
  const headers=profile().id?{'X-Mitte-Profil':String(profile().id)}:{}
  const path=since===undefined?'/api/stand?abgleich=1':'/api/stand?seit='+since+'&abgleich=1&privat='+(profile().persoenlich?.stand||0)
  const reply=await fetch(path,{headers})
  if (reply.status===401) {
    toHomePage()
    return null
  }
  if (reply.status===412) {
    const {nurKonto: onlyAccount}=await reply.json()
    if (!onlyAccount) throw new Error('Kontozugriff nicht verfügbar')
    if (!profile().id) await toastRegion.einstieg(onlyAccount)
    else if (isOpen || typing || hasLocalDraft()) {
      showError('Arbeitsbereich gesperrt. Sichere deinen Entwurf vor dem Neuladen.',()=>location.reload(),'Neu laden')
    } else location.reload()
    return false
  }
  if (!reply.ok) throw new Error('Daten nicht verfügbar')
  rememberInterface(reply)
  if (reply.status===204) return null
  const state=await reply.json()
  if (state.basis!==undefined) {
    if (state.basis!==since || state.profil.id!==profile().id) return load()
    for (const area of departments) {
      const list=state.daten[area]
      for (const [i,value] of list.entries()) {
        if (typeof value!=='string') continue
        const key=area+'/'+value
        if (!baseState.has(key) || revisions[key]!==state.fassungen[key]) return load()
        list[i]=JSON.parse(baseState.get(key))
      }
    }
  }
  return state
}

async function write(pkg) {
  const headers={'Content-Type':'application/json','X-Mitte-Profil':String(profile().id)}
  const check=profile().virenpruefung && pkg.bilder?.some(b=>!b.format.startsWith('image/'))
  const text=profile().virenpruefung==='lokal'?'Lokaler Test der Dateiprüfung …':'Dateien werden auf Schadsoftware geprüft …'
  const timer=check?setTimeout(()=>notice(text),800):null
  try {
    return await fetch('/api/stand',{
      method:'PUT',headers,body:JSON.stringify(pkg)
    })
  } finally {
    clearTimeout(timer)
    if (check && $('#meldung').textContent===text) $('#meldung').textContent=''
  }
}

function fileError(reply) {
  switch (reply.headers?.get('X-Mitte-Dateipruefung')) {
    case 'fund': return 'Eine Datei wurde als möglicherweise schädlich erkannt. Entferne sie.'
    case 'format': return 'Eine Datei ließ sich nicht vollständig prüfen. Entferne oder ersetze sie.'
    case 'fehlt': return 'Die Virenprüfung ist noch nicht eingerichtet. Du kannst vorerst nur Bilder hochladen.'
    case 'unterbrochen': return 'Die Virenprüfung konnte nicht abgeschlossen werden. Bitte versuche es erneut.'
  }
}

async function saveProfile(fields) {
  if (typing || isOpen || conflict) return 'Bitte warte, bis deine anderen Änderungen gespeichert sind.'
  typing=true
  try {
    const reply=await fetch('/api/profil',{
      method:'PUT',headers:{'X-Mitte-Profil':String(profile().id)},body:fields
    })
    if (reply.status===401) return toHomePage()
    if (reply.status===400) return await reply.text() || 'Bitte überprüfe deine Angaben.'
    if (reply.status===413) return 'Das Foto darf höchstens 10 MB groß sein.'
    if (reply.status===409) return 'Dein Profil wurde inzwischen geändert. Lade die Seite neu und prüfe die aktuellen Angaben.'
    if (!reply.ok) throw new Error()
    const result=await reply.json()
    synced++
    const person=data.konten.find(k=>k.konto===profile().id)
    person.ort=result.ort
    person.beitrag=result.beitrag
    person.foto=result.foto
    person.kontakt=result.kontakt
    if (!profile().staging && result.version===version+1) version=result.version
  } catch {
    return 'Das Profil konnte nicht gespeichert werden. Bitte versuche es erneut.'
  } finally {
    typing=false
    if (isOpen && !conflict) save()
  }
}

async function buildPackage() {
  if (profile().staging) {
    const changes=[]
    for (const area of departments) {
      for (const value of data[area]) {
        const key=area+'/'+value.id, content=JSON.stringify(value)
        if (baseState.get(key)!==content) changes.push({bereich: area,wert:JSON.parse(content),fassung:revisions[key]||0})
      }
    }
    const images=await Promise.all(posts.imagePackage(JSON.stringify(changes)))
    return {aenderungen: changes,bilder: images}
  }
  const content=JSON.stringify(data)
  return {version,daten:JSON.parse(content),bilder:await Promise.all(posts.imagePackage(content))}
}

function showError(text,action,label) {
  $('#speicherhinweis').hidden=false
  $('#speicherhinweis span').textContent=text
  $('#erneut').textContent=label
  $('#erneut').onclick=()=>action()
  $('#sicherung').hidden=!isOpen
}

async function launch() {
  try {
    let state=await load()
    if (!state) return
    if (!state.daten) {
      data=initialState()
      ;({projekte: projects,fragen: questions,aufgaben: tasks}=data)
      loadAccounts(data,state.profil,state.mitglieder)
      prepare()
      const reply=await write(await buildPackage())
      // On first start, two tabs can create the examples at the same time.
      if (reply.status===409) state=await load()
      else if (reply.ok) state={profil:state.profil,daten: data,version:(await reply.json()).version}
      else throw new Error('Arbeitsbereich konnte nicht angelegt werden')
    }
    data=state.daten
    ;({projekte: projects,fragen: questions,aufgaben: tasks}=data)
    version=state.version
    remember(state)
    loadAccounts(data,state.profil)
  } catch {
    if (leave) return
    data=null
    $('#seite').textContent='Der Arbeitsbereich konnte nicht geladen werden.'
    showError('Bitte prüfe die Verbindung.',()=>location.reload(),'Erneut versuchen')
    return
  }
  $('#seite').removeAttribute('aria-busy')
  changePage()
  void extendSession()
  plan(2000)
  document.addEventListener('visibilitychange',backInTab)
  window.addEventListener('pageshow',e=>{ if (e.persisted) backInTab() })
  window.addEventListener('online',backInTab)
}

let timer, lastAction=Date.now(), errorPause=0
function plan(ms) {
  clearTimeout(timer)
  timer=undefined
  if (!document.hidden && !leave) timer=setTimeout(()=>{
    timer=undefined
    void refresh()
  },ms)
}
function backInTab() {
  lastAction=Date.now()
  errorPause=0
  plan(0)
}
function waitTime() {
  const quiet=Date.now()-lastAction
  return errorPause || (quiet<30000?2000:quiet<120000?10000:30000)
}

function backUp(voteBack) {
  isOpen=true
  if (!typing && !conflict) save(voteBack)
}

// Comments can arrive at the same time as other comments or an article revision. Two competing
// article revisions or corrections to the same comment remain a conflict.
async function syncArticle(pkg) {
  if (isOpen || pkg.aenderungen?.length!==1) return false
  const {bereich: area,wert: value,fassung: revision}=pkg.aenderungen[0]
  if (area!=='dokumente' || !revision) return false
  const key='dokumente/'+value.id
  const base=JSON.parse(baseState.get(key))
  const state=await load()
  if (isOpen || !state || state.profil.id!==profile().id || !(state.fassungen[key]>revision)) return false
  const current=state.daten.dokumente.find(d=>d.id===value.id)
  const fresh=value.fassungen.slice(base.fassungen.length)
  if (fresh.length && current.fassungen.length!==base.fassungen.length) return false
  const count=base.kommentare?.length||0
  const own=(value.kommentare||[]).slice(count)
  const foreign=(current.kommentare||[]).slice(count)
  if (own.some(k=>foreign.some(f=>f.person===k.person && f.zeit===k.zeit))) return false
  const comments=[...(current.kommentare||[]),...own]
  const unchanged=(a,b)=>a.inhalt===b.inhalt && a.geloescht===b.geloescht
  for (let i=0;i<count;i++) {
    if (unchanged(value.kommentare[i],base.kommentare[i])) continue
    if (!unchanged(comments[i],base.kommentare[i])) return false
    comments[i]=value.kommentare[i]
  }

  const article=data.dokumente.find(d=>d.id===value.id)
  article.fassungen=[...current.fassungen,...fresh]
  article.kommentare=comments
  baseState.set(key,JSON.stringify(current))
  revisions[key]=state.fassungen[key]
  return true
}

// New replies never change earlier ones. If they cross with posts by others or a bot, they follow them.
// If only the confirmation is lost, the own post is already in the state. It is not sent again.
async function syncReplies(pkg,attempts) {
  if (attempts>=5 || pkg.aenderungen?.length!==1) return false
  const {bereich: area,wert: value,fassung: revision}=pkg.aenderungen[0]
  if (area!=='fragen' || !revision) return false
  const key='fragen/'+value.id
  const base=JSON.parse(baseState.get(key)), count=base.beitraege.length
  const onlyNew=f=>JSON.stringify({...f,zeit:0,beitraege:f.beitraege.slice(0,count)})===JSON.stringify({...base,zeit:0})
  if (value.beitraege.length<=count || !onlyNew(value)) return false
  const state=await load()
  if (!state || state.profil.id!==profile().id || !(state.fassungen[key]>revision)) return false
  const current=state.daten.fragen.find(f=>f.id===value.id), local=findQuestion(value.id)
  if (!current || isCompleted(current) || !onlyNew(local)) return false
  const foreign=current.beitraege.slice(count), own=local.beitraege.slice(count)
  if (own.some(b=>foreign.some(f=>f.person===b.person && f.inhalt===b.inhalt))) return false
  for (const b of own) if (b.antwortAuf>count) b.antwortAuf+=foreign.length
  const time=local.zeit
  Object.assign(local,structuredClone(current),{zeit: time})
  local.beitraege.push(...own)
  baseState.set(key,JSON.stringify(current))
  revisions[key]=state.fassungen[key]
  // The own reply now stands further down. Only the history changes, a new draft stays.
  if (question?.id===value.id) draw(true)
  return true
}

// A reply corrected later also keeps its position. Only carry your own changed wish over
// to the new state, never toggle again.
async function syncVotes(pkg,attempts) {
  if (pkg.aenderungen?.length!==1) return false
  const {bereich: area,wert: value,fassung: revision}=pkg.aenderungen[0]
  if (area!=='fragen' || !revision) return false
  const key='fragen/'+value.id
  const state=await load()
  if (!state || state.profil.id!==profile().id || !(state.fassungen[key]>revision)) return false
  const current=state.daten.fragen.find(f=>f.id===value.id)
  const local=findQuestion(value.id)
  const base=JSON.parse(baseState.get(key))
  const voteFields=['zustimmung','ablehnung']
  const withoutVotes=f=>JSON.stringify(f,(k,v)=>voteFields.includes(k)?undefined:v)
  const before=withoutVotes(base)
  const onlyVotes=withoutVotes(local)===before
  // Content conflicts stay visible. A new reply may cross with other people's votes.
  if (!onlyVotes && (attempts>=3 || withoutVotes(current)!==before)) return false
  const fresh=onlyVotes?structuredClone(current):local
  if (onlyVotes && (isCompleted(current) || attempts>=3)) {
    notice(isCompleted(current)?'Die Diskussion wurde inzwischen abgeschlossen.':'Die Stimme konnte nicht gespeichert werden. Bitte versuche es erneut.')
  } else {
    const me=profile().name
    function sync(old,own,server,target) {
      // Both lists form exactly one choice. On a switch, also remove the
      // opposite direction coming from another window of the same account.
      const choice=ownVote(own)
      const changed=choice!==ownVote(old) && choice!==ownVote(server)
      for (const field of voteFields) {
        const list=server[field]
        if (changed && own[field]?.includes(me)) target[field]=[...(list??[]),me]
        else if (list) target[field]=changed?list.filter(n=>n!==me):list
        else delete target[field]
      }
    }
    sync(base,local,current,fresh)
    // A post deleted here or elsewhere no longer accepts votes.
    base.beitraege.forEach((b,i)=>{
      if (!fresh.beitraege[i].geloescht) sync(b,local.beitraege[i],current.beitraege[i],fresh.beitraege[i])
    })
  }
  // A question closed before the first vote has no list yet.
  for (const field of voteFields) if (!fresh[field]) delete local[field]
  Object.assign(local,fresh)
  baseState.set(key,JSON.stringify(current))
  revisions[key]=state.fassungen[key]
  return true
}

// Discussions, decisions and projects stay in the editor until confirmed. This way a
// rejected file can be removed without blocking other changes.
async function transferEntry(area,value,old) {
  if (isOpen || typing || conflict) return 'Bitte warte, bis deine anderen Änderungen gespeichert sind.'
  typing=true
  try {
    const key=area+'/'+value.id
    const list=data[area]
    const text=area==='projekte'?value.ziel:old && value.verlauf.length>old.verlauf.length?value.verlauf.at(-1).grund:value.grund
    const images=await Promise.all(posts.imagePackage(text||''))
    const pkg=profile().staging
      ? {aenderungen:[{bereich: area,wert: value,fassung:old?revisions[key]:0}],bilder: images}
      : {version,daten:{...data,[area]:old?list.map(e=>e.id===value.id?value:e):[value,...list]},bilder: images}
    const reply=await write(pkg)
    const noticeFile=fileError(reply)
    if (noticeFile) return noticeFile
    if (reply.status===412) return 'Nicht gesendet. Dein Entwurf bleibt hier. Bitte prüfe deine Einstellungen unter „Sicherheit“.'
    if (reply.status===429) return 'Zu viele Versuche. Bitte warte zehn Minuten und versuche es erneut.'
    if (reply.status===413) return 'Die Anhänge sind nach der Verarbeitung zu groß. Entferne oder verkleinere ein Bild und versuche es erneut.'
    if (reply.status===409) return 'Der Stand hat sich geändert. Prüfe den aktuellen Eintrag vor einem weiteren Versuch.'
    if (reply.status===401) return 'Deine Sitzung ist abgelaufen. Sichere deinen Entwurf vor der erneuten Anmeldung.'
    if (reply.status===403) return 'Du kannst diesen Eintrag gerade nicht ändern.'
    if ([400,415,422].includes(reply.status)) return 'Bitte prüfe deine Eingaben und die Dateien.'
    if (!reply.ok) throw new Error()
    const result=await reply.json()
    if (profile().staging) {
      if (!result.fassungen?.[key]) throw new Error()
      for (const [field,i,,time] of result.zeiten?.[key]||[]) {
        const entry=field?value[field][i]:value
        entry.zeit=time
      }
      revisions[key]=result.fassungen[key]
      baseState.set(key,JSON.stringify(value))
    } else version=result.version
    synced++
    if (old) Object.assign(old,value)
    else {
      list.unshift(value)
      if (area==='projekte') profile().eigeneProjekte?.push(value.id)
    }
    posts.bestaetigen(images)
  } catch {
    return 'Keine Bestätigung erhalten. Prüfe deine Verbindung und versuche es erneut.'
  } finally {
    typing=false
    if (isOpen && !conflict) save()
    else plan(300)
  }
}

// Changes in quick succession are confirmed one after another.
async function save(voteBack) {
  let attempts=0
  typing=true
  try {
    while (isOpen) {
      isOpen=false
      const pkg=await buildPackage()
      if (pkg.aenderungen?.length===0) {
        $('#speicherhinweis').hidden=true
        continue
      }
      const back=voteBack
      voteBack=undefined
      const reply=await write(pkg)
      if (reply.status===401) return toHomePage()
      if (reply.status===412) {
        if (!isOpen && back) {
          back()
          notice('Deine Einstellungen haben sich geändert. Bitte versuche es erneut.')
          continue
        }
        isOpen=true
        // A revocation in a second window must neither delete the draft nor
        // send it automatically with the new setting.
        conflict=true
        showError('Arbeitsbereich gesperrt. Sichere deine Änderungen vor dem Neuladen.',()=>{
          isOpen=false
          location.reload()
        },'Neu laden')
        return
      }
      if (reply.status===409 && ((!attempts && await syncArticle(pkg)) || await syncReplies(pkg,attempts) || await syncVotes(pkg,attempts))) {
        attempts++
        isOpen=true
        continue
      }
      const noticeFile=fileError(reply)
      if ((noticeFile && reply.status===503) || reply.status===429) {
        isOpen=true
        showError(noticeFile||'Zu viele Versuche. Bitte warte zehn Minuten.',backUp,'Erneut versuchen')
        return
      }
      if ([400,403,409,413,422].includes(reply.status)) {
        conflict=true
        isOpen=true
        const reason=reply.status===413?'Die Übertragung ist zu groß. Insgesamt sind 40 MB möglich, davon bis zu 25 MB für Anhänge und 10 MB je Datei.':
          reply.status===409?'Eine neuere Fassung liegt vor.':reply.status===403?'Die Berechtigung fehlt.':'Bitte prüfe deine Eingaben und Anhänge.'
        showError((noticeFile||reason)+' Deine Änderungen wurden nicht gespeichert. Sichere sie vor dem Neuladen.',()=>{
          isOpen=false
          location.reload()
        },'Neu laden')
        return
      }
      if (reply.status===503 && reply.headers?.get('X-Mitte-Referenz')) {
        isOpen=true
        showError('Änderungen noch nicht gespeichert. Referenz '+reply.headers.get('X-Mitte-Referenz'),backUp,'Erneut versuchen')
        return
      }
      if (!reply.ok) throw new Error('Speichern fehlgeschlagen')
      const result=await reply.json()
      synced++
      if (profile().staging) {
        Object.assign(revisions,result.fassungen)
        for (const {bereich: area,wert: value} of pkg.aenderungen) {
          if (area==='aufgaben' && result.nummern[value.id]) {
            value.nummer=result.nummern[value.id]
            tasks.find(a=>a.id===value.id).nummer=value.nummer
          }
          // Further input during the transfer must not get lost.
          const key=area+'/'+value.id
          const times=result.zeiten?.[key]
          if (times) {
            const local=data[area].find(e=>e.id===value.id)
            for (const [field,i,before,time] of times) for (const entry of [value,local]) {
              const target=!field?entry:field==='hilfe'?entry?.hilfe:entry?.[field]?.[i]
              if (target?.zeit===before) target.zeit=time
            }
          }
          baseState.set(key,JSON.stringify(value))
        }
        // Parallel changes are only visible after the next full read.
      } else version=result.version
      posts.bestaetigen(pkg.bilder)
      $('#speicherhinweis').hidden=true
    }
  } catch {
    isOpen=true
    showError('Lokale Änderungen sind noch nicht gespeichert.',backUp,'Erneut versuchen')
  } finally {
    typing=false
    if (!isOpen) plan(attempts?0:300)
  }
}

function syncPossible() {
  return !leave && !document.hidden && !pending && !typing && !isOpen && !conflict &&
    !document.querySelector('.schreibfeld[aria-busy="true"], #passkeybereich[aria-busy="true"], #passkeybereich[data-bereit]') &&
    !document.querySelector('.termin-dialog[open], [data-terminantwort][data-eingabe], .umfragedialog[open], .anhangmenue:popover-open, :is(select:open), #aufgabenstart[open], #release-editor[open]') &&
    !document.querySelector('#nachweis:not(:empty), #einladungslink, #passkey-bestaetigung:not([hidden]), #konto-formular[data-geaendert], [data-abbruch]:not([hidden])') && !document.activeElement.closest('#konto-formular input:not([type=checkbox]), #passkeybereich input')
}

function refresh() {
  // A click on a notification also waits for a sync already in progress.
  if (reads) return reads
  if (!syncPossible()) return plan(waitTime())
  reads=refreshState()
  return reads
}

async function refreshState() {
  const before=version
  const operation=synced
  try {
    const state=await load(before)
    // A locked session keeps the notice about saving the draft.
    if (state===false) return
    errorPause=0
    if (!syncPossible() || before!==version || operation!==synced) return
    if (refreshDesktop()) return
    $('#speicherhinweis').hidden=true
    if (state && (state.version>version || (state.profil.persoenlich?.stand||0)>(profile().persoenlich?.stand||0))) {
      version=state.version
      remember(state)
      adopt(state.daten,state.profil)
    }
  } catch {
    errorPause=Math.min(30000,errorPause*2 || 4000)
    if (syncPossible()) showError('Der Dienst ist nicht erreichbar.',backInTab,'Erneut versuchen')
  } finally {
    reads=false
    if (timer===undefined) plan(operation!==synced?300:waitTime())
  }
}

window.addEventListener('beforeunload',e=>{
  if (!leave && (typing || isOpen || [...objectDrafts.values()].some(e=>e.frageId || e.projektId || e.fehler))) {
    e.preventDefault()
    e.returnValue=true
  }
})

function saveBackup(pkg) {
  const link=document.createElement('a')
  link.download='mitte-ungespeicherte-aenderungen.json'
  link.href=URL.createObjectURL(new Blob([JSON.stringify(pkg,null,2)],{type:'application/json'}))
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
document.querySelector('#sicherung').onclick=async()=>saveBackup(await buildPackage())
