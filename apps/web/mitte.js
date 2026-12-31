const $ = s => document.querySelector(s)
const all = s => [...document.querySelectorAll(s)]
const text = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

let data, projects, questions, tasks
const findProject = id => projects.find(p=>p.id===id)
const findQuestion = id => questions.find(f=>f.id===id)
const toWorkshop = f => f.ansicht || f.id==='kommentar'
const resolution = f => f.verlauf.at(-1)?.ergebnis ? f.verlauf.at(-1) : null
const projectName = id => text(findProject(id)?.titel || 'Allgemein')
// A question can be settled even without a formal decision.
const isCompleted = f => !!(resolution(f) || f.verlauf.at(-1)?.abgeschlossen)
const postTime = f => deletions.vorhandene(f.beitraege).at(-1)?.zeit??f.zeit
const openItems = () => questions.filter(f=>!isCompleted(f)).sort((a,b)=>postTime(b)-postTime(a))
const completed = () => questions.filter(isCompleted).sort((a,b)=>b.verlauf.at(-1).zeit-a.verlauf.at(-1).zeit)
const decided = () => questions.filter(resolution).sort((a,b)=>resolution(b).zeit-resolution(a).zeit)
const newId = () => crypto.randomUUID()
const notes = new Map()
let newFrom=-1
let inboxJumps=[]
const mainPart = $('main')
let project, page, id, tabBar, question, statusMessage, accountAction
function notice(content) {
  const field = $('#meldung')
  field.textContent = content
  clearTimeout(statusMessage)
  statusMessage = setTimeout(()=>field.textContent='',3600)
}
function accountContent(title, html, onSubmit) {
  accountAction = onSubmit
  return `<form id="konto-formular">${header(text(title))}${html}</form>`
}

function button(action,symbolIcon,title,value='') {
  return `<button type="button" class="symbol" data-aktion="${action}" data-wert="${text(value)}" title="${title}" aria-label="${title}">${icon(symbolIcon)}</button>`
}
function buttonElement(action,content,value='',style='sekundaer') {
  return `<button type="button" class="${style}" data-aktion="${action}" data-wert="${text(value)}">${content}</button>`
}
function image(name) {
  return memberImage(name,data?.konten?.find(p=>p.name===name && p.status==='aktiv')?.foto)
}
function memberImage(name,photo) {
  if (/^[a-f0-9]{16}$/.test(photo)) return `<img class="person" src="/api/bilder/${photo}" alt="">`
  const person = people.find(p=>p[1]===name)
  const initials=name?.trim().split(/\s+/).slice(0,2).map(s=>Array.from(s)[0]).join('').toUpperCase()
  return `<span class="person" aria-hidden="true" data-profil="${person?.[0] || ''}">${text(initials || '?')}</span>`
}
const botBadge='<span class="botmarke">Bot</span>'
// Earlier posts by a blocked bot keep their mark as well.
const botMark=name=>memberAccount(name)?.bot || profile().botnamen?.includes(name)?botBadge:''
// A shared link target for image and name, also with keyboard navigation.
function profileReference(name,label=text(name),person=memberAccount(name)) {
  const account=person?.konto
  const content=memberImage(name,person?.foto)+'<span class="anzeigename">'+label+'</span>'+botMark(name)
  return account?`<a class="profilverweis" href="/os/mitglieder/${text(account)}">${content}</a>`
    :`<span class="profilverweis">${content}</span>`
}
function date(time) {
  return new Date(time).toLocaleDateString('de-DE',{day:'numeric', month:'short',year:'numeric'})
}
function distance(time) {
  const min = Math.max(0,Math.floor((Date.now()-time)/60000))
  if (min<1) return 'Gerade eben'
  if (min<60) return `Vor ${min} Min.`
  if (min<1440) return `Vor ${Math.floor(min/60)} Std.`
  if (min<2880) return 'Gestern'
  if (min<10080) return `Vor ${Math.floor(min/1440)} Tagen`
  return date(time)
}
const point = '<span class="trenner">·</span>'
const header = (title,right='') => `<div class="verteilt kopf"><h1>${title}</h1>${right}</div>`
const section = (title,right='') => `<div class="verteilt abschnitt"><h2>${title}</h2>${right}</div>`

const toTopic = topic => f=>topic==='vorstellungen'?!!f.vorstellung:!f.vorstellung && (!topic || (topic==='allgemein'?!f.projekt:f.projekt===topic))
const topicPath = topic => topic?'/'+encodeURIComponent(topic):''
// Votes for count one point, votes against subtract one.
const voteCount = a=>(a.anzahl||0)+(a.zustimmung?.length||0)-(a.ablehnung?.length||0)
const ownVote = a=>a.zustimmung?.includes(profile().name)?1:a.ablehnung?.includes(profile().name)?-1:0
const score = number=>number<0?'−'+-number:String(number)
const points = number=>`${score(number)} ${Math.abs(number)===1?'Punkt':'Punkte'}`
// Karma is the sum of the points on one's own posts and from merged pull requests. One's own vote does not count.
function karmaState() {
  const state=new Map()
  for (const f of questions) for (const e of [f,...f.beitraege]) {
    const foreign=list=>list?.filter(n=>n!==e.person).length||0
    state.set(e.person,(state.get(e.person)||0)+(e.anzahl||0)+foreign(e.zustimmung)-foreign(e.ablehnung))
  }
  for (const {name,prKarma} of data?.konten??[]) if (prKarma) state.set(name,(state.get(name)||0)+prKarma.punkte)
  return state
}
const karma = name=>karmaState().get(name)||0
function questionList(list,empty='Keine offenen Fragen',topic='') {
  return `<div class="liste">${list.map(f=>{
    const done=isCompleted(f)
    const replies=deletions.vorhandene(f.beitraege)
    const count=replies.length
    const last=replies.at(-1)
    const who=last?.person||f.person
    const unread=firstUnread(f)
    const fresh=newReplies(f,unread)
    const time=done?f.verlauf.at(-1).zeit:postTime(f)
    const activity=done?(resolution(f)?'Mit Entscheidung':'Abgeschlossen'):
      last?'Antwort von '+text(who)+botMark(who):'Von '+text(who)+(f.vorstellung?'':' '+point+' Noch keine Antwort')
    const target=fromList('frage/'+f.id+topicPath(topic))
    const jump=unread<0?'':(target.includes('?')?'&amp;':'?')+'kommentar='+(unread+1)
    return `<div class="fragenzeile"><a data-leseziel="frage-${text(f.id)}" class="reihe${unread<0?'':' ungelesen'}" href="/os/${target}${jump}">
      ${done?`<span class="ergebnis">${icon('haken',19)}</span>`:image(f.vorstellung?f.person:who)}
      <span class="beschreibung">
        <span class="fragentitel"><strong>${text(f.titel)}</strong>
          ${fresh?`<span class="neue-antworten" aria-hidden="true">${fresh} neu</span><span class="nur-vorlesen">${fresh} ${fresh===1?'neue Antwort':'neue Antworten'}</span>`:''}
        </span>
        <small class="frageninfo">${f.umfrage?`<span class="umfrage-marke">Umfrage ${point} </span>`:''}<span${!f.vorstellung && !f.projekt?' class="allgemein"':''}>${f.vorstellung?'Vorstellungen':projectName(f.projekt)} ${point} </span>${activity} <span class="wann">${point} ${distance(time)}</span></small>
      </span>
    </a>
    <div class="fragenleiste">${voteButtons(f,done,'',f.id)}
      <a class="pille" href="/os/${target}${jump}" aria-label="${count} ${count===1?'Antwort':'Antworten'}">${icon('chat',16)} ${count}</a>
    </div></div>`
  }).join('')||`<p class="leer">${empty}</p>`}</div>`
}
function topicFilter(title) {
  return `<select id="filter" aria-label="${title} filtern"><option value="">Alle Themen</option>${option('allgemein','Allgemein',id)}${projectOptions(id)}</select>`
}
function createdFilter(area,person) {
  const account=profile().id
  const own=person?.konto===account
  const link=`<a class="erstelltfilter" href="/os/${area}/erstellt/${account}" ${own?'aria-current="page"':''}>Von mir erstellt</a>`
  if (!person || own) return link
  return link+`<a class="profilfilter" href="/os/${area}/erstellt/${person.konto}" aria-current="page">Erstellt von ${text(person.name)}</a>`
}
function discussions() {
  const archive=page==='abgeschlossen', saved=page==='gespeichert'
  const introductions=id==='vorstellungen'
  const person=id==='erstellt'?shared.mitglied(tabBar):null
  const topic=introductions || person?'':id
  const isOpen=openItems().filter(toTopic(topic))
  const filter=topicPath(topic)
  const title=header('Diskussionen',buttonElement('frage',icon('plus',16)+(introductions?' Vorstellen':' Neue Frage'),'','primaer'))
  const selection=`<div class="reiter listenfilter">
      <a href="/os/fragen${filter}" ${archive||saved||introductions||person?'':'aria-current="page"'}>Offene Fragen${isOpen.length>0?` <span class="offen-zahl">${isOpen.length}</span>`:''}</a>
      ${createdFilter('fragen',person)}
      <a href="/os/abgeschlossen${filter}" ${archive?'aria-current="page"':''}>Abgeschlossen</a>
      <a href="/os/gespeichert${filter}" ${saved?'aria-current="page"':''}>Gespeichert</a>
      <a href="/os/fragen/vorstellungen" ${introductions?'aria-current="page"':''}>Vorstellungen</a>
      ${introductions||person?'':topicFilter('Diskussionen')}
    </div>`
  if (person) return title+selection+questionList(questions.filter(f=>!f.vorstellung && f.person===person.name)
    .sort((a,b)=>postTime(b)-postTime(a)),'Noch keine Diskussionen erstellt.')
  return title+selection+(introductions?questionList(openItems().filter(toTopic(id)),'Hier kannst du dich als erste Person vorstellen.',id)
      :saved?questionList([...openItems(),...completed()].filter(remembered).filter(f=>!id || toTopic(id)(f)),'Keine gespeicherten Diskussionen',id)
      :archive?questionList(completed().filter(toTopic(id)),'Noch keine abgeschlossenen Fragen',id)
      :questionList(isOpen,'Keine offenen Fragen',id))
}
function decisionList(list) {
  return `<div class="liste">${list.map(f=>{
    const b=resolution(f)
    return `<a class="reihe" href="/os/${fromList('entscheidung/'+f.id)}">
      <span class="ergebnis">${icon('entscheidung',18)}</span>
      <span class="beschreibung"><strong>${text(b.ergebnis)}</strong>
        <small>${projectName(f.projekt)} ${point} ${date(b.zeit)}</small>
      </span>
    </a>`
  }).join('')||'<p class="leer">Noch keine Entscheidungen</p>'}</div>`
}
function decisions() {
  return ballots.kopf()+topicFilter('Entscheidungen')+decisionList(decided().filter(toTopic(id)))
}
function mayChangeProject(p) {
  const me=profile()
  if (!me.staging || me.verwaltung) return true
  return p?.team ? teamOf(p)?.mitglieder.includes(me.name) : me.eigeneProjekte?.includes(p?.id)
}
function projectPage() {
  if (id==='neu' || tabBar==='bearbeiten') return projectEditor()
  const team=teamOf(project)
  const base = 'projekt/'+project.id
  const filter = f=>f.projekt===project.id
  const parts = {arbeit:'Aufgaben',fragen:'Fragen',entscheidungen:'Entscheidungen'}
  if (project.id==='agenten') parts.entwuerfe='Entwürfe'
  if (project.id==='werkstatt') parts.ansicht='Entwurf'
  const current=Object.hasOwn(parts,tabBar)?tabBar:'arbeit'
  let content
  if (current==='fragen') {
    const count=completed().filter(filter).length
    content=questionList(openItems().filter(filter),'Keine offenen Fragen',project.id)+`<div class="verteilt fragenoptionen">
      ${buttonElement('frage','Frage zum Projekt stellen')}
      ${count?`<a class="weiter" href="/os/abgeschlossen/${project.id}">Abgeschlossen (${count}) ${icon('rechts',16)}</a>`:''}
    </div>`
  }
  else if (current==='entscheidungen') content = decisionList(decided().filter(filter))
  else if (current==='ansicht' && project.id==='werkstatt') {
    content = '<h3>Die erste Ansicht</h3><p>Die Projektliste zeigt den Fortschritt und die zuständigen Personen. Welche Angaben brauchst du, um direkt mitzuarbeiten?</p>'
      + '<a href="/os/projekte" class="weiter">Zu den Projekten '+icon('rechts',16)+'</a>'
      + questionList(questions.filter(toWorkshop))
      + buttonElement('frage','Frage zum Entwurf stellen')
  }
  else if (current==='entwuerfe' && project.id==='agenten') content = chapter.map((title,g)=>section(title)+
    `<div class="liste">${examples[g].map(([name,symbolIcon],t)=>`<a href="/os/entwurf/${g}/${t}" class="reihe">${g===1?thumbnail(t):icon(symbolIcon,26)}<span class="beschreibung"><strong>${name}</strong>${g===2?`<small>${alternatives[t].join(' oder ')}</small>`:''}</span>${icon('rechts',18)}</a>`).join('')}</div>`).join('')
  else content = taskList(tasks.filter(a=>filter(a) && a.status!=='abgelehnt'))+buttonElement('aufgabe',icon('plus',16)+' Neue Aufgabe')
  return header(`<span class="projektname">${sign(project,27)}${text(project.titel)}</span>`,toastRegion.gruppe(mayChangeProject(project)?button('projekt','stift','Projekt bearbeiten',project.id):'',toastRegion.flag('projekte',project.id,project.person)))+
    `${project.ziel.trim()?`<div class="projektbeschreibung">${posts.beschreibung(project.ziel)}</div>`:''}<div class="metadaten">
      <span>${stateIcon(project.phase)}${phaseTitle[project.phase]}</span>
      ${team?`<a href="/os/teams/${team.id}">${teamImage(team,16)} ${text(team.name)}</a>`:`<span>${icon('team',16)} Team noch offen</span>`}
      ${project.person?profileReference(project.person):`<span>${icon('person',16)} Verantwortung noch offen</span>`}
    </div>
    ${project.frage?`<a class="weiter" href="/os/entscheidung/${project.frage}">Zur Begründung ${icon('rechts',16)}</a>`:''}
    <div class="reiter">${Object.entries(parts).map(([part,title])=>`<a href="/os/${withOnboarding(base+'/'+part)}" ${part===current?'aria-current="page"':''}>${title}</a>`).join('')}</div>${content}`
}
function draft() {
  const [title,symbolIcon,content,idea,check] = examples[id][tabBar]
  const selection = f=>f.entwurf===id+'/'+tabBar
  const archive = completed().filter(selection)
  return header(title,icon(symbolIcon,28))+`<p>${content}</p>${id==='1'?thumbnail(tabBar):''}
    ${id==='0'?`<div class="architektur">${systemIcon(Number(tabBar))}
      <div>${examples[0].map(([name],i)=>`<a href="/os/entwurf/0/${i}" ${i===Number(tabBar)?'aria-current="page"':''}>${name}</a>`).join('')}</div></div>`:''}
    <h3>Vorschlag</h3><p>${idea}</p>
    <h3>Prüffrage</h3><p>${check}</p>`+
    section('Offene Fragen',buttonElement('frage',icon('plus',18)+' Frage'))+questionList(openItems().filter(selection))+
    (archive.length?section('Abgeschlossen')+questionList(archive):'')
}
function implementation(f) {
  const job = tasks.filter(a=>a.frage===f.id && a.status!=='abgelehnt')
  const sequence = projects.filter(p=>p.frage===f.id)
  if (!job.length && !sequence.length) return ''
  return section('Umsetzung')+sequence.map(p=>`<a class="weiter" href="/os/${fromList('projekt/'+p.id)}">${text(p.titel)} ${icon('rechts',17)}</a>`).join('')+
    (job.length?taskList(job):'')
}
function decisionPage() {
  const b=resolution(question)
  return header(posts.withLinks(b.ergebnis),toastRegion.flag('fragen',question.id,b.person,-question.verlauf.length))+`<div class="autor">${profileReference(b.person)} ${point} ${date(b.zeit)}</div>
    ${section('Begründung')}${posts.beschreibung(b.grund)}
    <a class="weiter ursprung" href="/os/${fromList('frage/'+question.id)}">${icon('diskussion',16)}${text(question.titel)} ${icon('rechts',15)}</a>
    ${implementation(question)}
    <div class="optionen">
      ${buttonElement('aufgabe',icon('plus',16)+' Aufgabe')+buttonElement('projekt',icon('plus',16)+' Projekt','entscheidung')}
      ${profile().verwaltung?buttonElement('beschluss','Wieder öffnen','','dezent'):''}
    </div>`
}
function questionHistory(e) {
  const detail=`${text(e.person)} ${point} ${date(e.zeit)}`
  if (e.ergebnis) return `<section class="beschluss"><h3>${icon('entscheidung')} Entscheidung ${toastRegion.flag('fragen',question.id,e.person,-(question.verlauf.indexOf(e)+1))}</h3>
    <p><strong>${posts.withLinks(e.ergebnis)}</strong></p>${posts.beschreibung(e.grund)}<small>${detail}</small></section>`
  return `<small>${e.abgeschlossen?'Abgeschlossen':'Wieder geöffnet'} von ${detail}</small>`
}
function mayCloseQuestion(f) {
  return (!profile().staging && !f.umfrage && !f.beitraege.some(b=>b.umfrage)) || profile().verwaltung || f.person===profile().name
}
function startEditable(f) {
  return !toastRegion.gesperrt('fragen',f.id) && f.person===profile().name && !f.umfrage && !f.beitraege.some(b=>b.umfrage)
}
function conversation() {
  const f=question, b=resolution(f)
  const done=isCompleted(f)
  const old=done?f.verlauf.slice(0,-1):f.verlauf
  const next=done && openItems().find(toTopic(tabBar))
  const status=done&&!b?questionHistory(f.verlauf.at(-1)):''
  const action=(kind,title,motif,style='sekundaer')=>`<button type="button" class="${style}" data-aktion="${kind}" title="${title}" aria-label="${title}">
    ${icon(motif,16)}<span>${title}</span></button>`
  const edit=!done && startEditable(f)?button('frage-bearbeiten','stift','Startbeitrag bearbeiten'):''
  return `${header(text(f.titel),toastRegion.gruppe(edit,toastRegion.flag('fragen',f.id,f.person)))}
    <div class="autor fragenkopf">
      <span class="urheber">${profileReference(f.person)}<span>${point} ${f.vorstellung?'<a href="/os/fragen/vorstellungen">Vorstellungen</a>':f.projekt?`<a href="/os/projekt/${f.projekt}/fragen">${projectName(f.projekt)}</a>`:'Allgemein'}</span>
        ${f.bearbeitet?`<span class="bearbeitet">${point} bearbeitet</span>`:''}</span>
      ${rememberQuestion(f)}
    </div>
    ${toastRegion.stelle('fragen',f.id)}
    ${f.grund && !toastRegion.gesperrt('fragen',f.id)?posts.lesen(f.grund):''}
    ${polls.rahmen(f)}
    <div class="fragenaktionen">
      <div class="ausgang">${voteButtons(f,done)}</div>
      ${f.vorstellung || b?'':`<div class="optionen">
        ${mayCloseQuestion(f)?
          (done?action('frage-status','Wieder öffnen','verlauf'):action('frage-status','Abschließen','haken','primaer')):''}
        ${profile().verwaltung?action('beschluss','Entscheidung festhalten','beschluss'):''}
        ${action('aufgabe','Aufgabe','plus')}
      </div>`}
    </div>
    ${b?`<a class="beschluss verweis" href="/os/${fromList('entscheidung/'+f.id)}">
      <strong>${icon('entscheidung',16)} Entscheidung ansehen ${icon('rechts',15)}</strong>${text(b.ergebnis)}</a>`:status}
    ${old.length?`<details><summary>Verlauf</summary>${old.map(questionHistory).join('')}</details>`:''}
    ${next && !f.vorstellung?`<a class="weiter" href="/os/frage/${next.id}${topicPath(tabBar)}">Nächste offene Frage ${icon('pfeil',16)}</a>`:''}
    ${f.vorstellung?'':implementation(f)}

    ${discussionHistory(f.beitraege,true,done)}`
}

// Drafts stay separate even with identical IDs in different areas.
const noteKey = ()=>JSON.stringify([profile().name,page,id])
// Without a number, the opening post is meant. Older discussions have no lists for this yet. In
// the list, the rating always applies to the question, even after a new answer.
function voteButtons(a,closed,number='',inList='') {
  const own=ownVote(a), figure=voteCount(a)
  const reference=inList?` data-frage="${text(inList)}"`:''
  const button=(action,name,motif,chosen)=>`<button data-aktion="${action}" data-wert="${number}"${reference} aria-label="${name}" title="${closed?'Diskussion abgeschlossen':chosen?'Stimme zurücknehmen':name}" aria-pressed="${chosen}" ${closed?'disabled':''}>${icon(motif,16)}</button>`
  return `<span class="stimmen${inList?' pille':''}" role="group" aria-label="Bewertung${inList?' des Ausgangsbeitrags':''}">
    ${button('zustimmen','Dafür stimmen','hoch',own>0)}
    <span class="punkte" aria-label="${points(figure)}">${score(figure)}</span>
    ${button('dagegen','Dagegen stimmen','runter',own<0)}
  </span>`
}
// A quote refers to the current post. Even multiple replies store no
// second copy of the text or images.
function quoteText(original) {
  const short=posts.kurz(original.inhalt)||'Beitrag ansehen'
  return text(short.length>160?short.slice(0,159)+'…':short)
}
function replyPreview(number) {
  const original=question.beitraege[number-1]
  if (!original) return ''
  return `<div class="zitat">
    <div><strong>${original.geloescht?'Antwort':'Antwort an '+text(original.person)+botMark(original.person)}</strong><span>${quoteText(original)}</span></div>
    <button type="button" data-aktion="antwort-entfernen" aria-label="Antwortbezug entfernen" title="Antwortbezug entfernen">${icon('schliessen',15)}</button>
  </div>`
}
// Short runs by the same person share a header.
function mentionNext(number) {
  if (inboxJumps.length<2) return ''
  const index=inboxJumps.indexOf(number)
  if (index<0) return ''
  const next=inboxJumps[index+1]
  return buttonElement('post-sprung',next?'Nächste Erwähnung '+icon('unten',14):'Erste Erwähnung '+icon('hoch',14),
    next??inboxJumps[0],'zum-antworttext')
}
function discussionHistory(entries,discussion=false,closed=false) {
  const ticket=page==='feedback'
  const type=discussion?'beitrag':'kommentar'
  const {wert: value='',antwortAuf: replyTo}=notes.get(noteKey())||{}
  const quotes=new Map()
  const path=discussion?withOnboarding(route()):''
  function quote(number,from) {
    if (!quotes.has(number)) {
      const original=entries[number-1]
      quotes.set(number,`<div>${original.geloescht?'':`<strong>${text(original.person)}${botMark(original.person)}</strong>`}<span>${quoteText(original)}</span></div>`)
    }
    const target=text(path)+(path.includes('?')?'&amp;':'?')+'kommentar='+number
    return `<a class="zitat" data-antwort="${from}" href="/os/${target}" title="Zum ursprünglichen Beitrag">
      ${quotes.get(number)}${icon('hoch',15)}
    </a>`
  }
  const from=discussion && entries[history.state?.antwort-1]
  const back=from && from.antwortAuf===Number(new URLSearchParams(location.search).get('kommentar'))
  // The divider stays for this visit even as the read state advances.
  if (discussion && newFrom<0) newFrom=firstUnread(question)
  const lines=entries.map((a,i)=>{
    const before=entries[i-1]
    const sequence=!discussion && before && !before.geloescht && !a.geloescht && a.person===before.person && a.zeit-before.zeit<300000
    const time=`<time datetime="${new Date(a.zeit).toISOString()}" title="${date(a.zeit)} · ${new Date(a.zeit).toLocaleTimeString('de-DE')}">${distance(a.zeit)}</time>`
    const area=discussion?'fragen':ticket?'feedback':page==='wissen'?'dokumente':'aufgaben'
    const locked=toastRegion.gesperrt(area,id,i+1)
    const {stift: pencil,inhalt: content}=locked?{stift:'',inhalt:''}:posts.korrektur(a,i,closed)
    const flag=a.geloescht?'':toastRegion.flag(area,id,a.person,i+1)
    const marking=a.bearbeitet?'<small class="bearbeitet">bearbeitet</small>':''
    const reactions=discussion && !locked && !a.geloescht?`
      ${voteButtons(a,closed,i)}
      ${closed?'':buttonElement('antwort',icon('chat',15)+' Antworten',i,'antwort')}
    `:''
    // The trash icon is always on the right, for own and others' comments.
    const actions=pencil||flag?`<div class="reaktionen">${flag}${pencil}</div>`:''
    const details=sequence || a.geloescht?'':profileReference(a.person,`<strong>${text(a.person)}</strong>`)+time
    const line=discussion && i===newFrom?'<div class="leselinie">Ab hier neu</div>':''
    return `${line}<article data-verlauf-zeit="${Number(a.zeit)}" data-leseziel="beitrag-${i}" class="beitragszeile${sequence?' fortsetzung':''}" aria-label="${a.geloescht?'Gelöschter Kommentar':text(a.person)}">
      <div class="wortlaut">
        ${details || marking || actions?`<div class="beitragskopf">${details}${marking}${actions}</div>`:''}
        ${back && from.antwortAuf===i+1?`<button class="zum-antworttext" data-aktion="antwort-zurueck">${icon('unten',14)} Zurück zur Antwort von ${text(from.person)}</button>`:''}
        ${discussion && a.antwortAuf>0 && a.antwortAuf<=i?quote(a.antwortAuf,i+1):''}
        ${content}
        ${toastRegion.stelle(area,id,i+1)}
        ${a.umfrage?polls.rahmen(a,(discussion?'fragen/':'aufgaben/')+id+'/'+(i+1)):''}
        ${mentionNext(i+1)}
        ${reactions?`<div class="reaktionen unten">${reactions}</div>`:''}
      </div>
    </article>`
  }).join('')
  const kind=discussion?'Beitrag':ticket?'Antwort':'Kommentar'
  const field={bezeichnung:discussion?'Dein Beitrag':kind,platzhalter:kind+' schreiben …',wert: value,pflicht:true}
  const count=deletions.vorhandene(entries).length
  const send=`<button type="submit" class="primaer" aria-label="${discussion?'Beitrag senden':ticket?'Antwort senden':'Kommentar senden'}" title="Senden (⌘ oder Strg + Eingabe)" ${value.trim()?'':'disabled'}>${icon('hoch',17)}</button>`
  return `${mentionNext(0)}<section class="austausch">
    <h2>${discussion?'Diskussion':ticket?'Antworten':'Kommentare'}${count?`<span>${count}</span>`:''}</h2>
    ${lines}
    ${ticket?'':events.verlauf(page,id)}
    ${closed?'':`<form id="${type}">${discussion?`<div class="antwortziel" aria-live="polite">${replyPreview(replyTo)}</div><div class="botbereich">${shared.discussionBots(id)}</div>`:''}${posts.editor({...field,senden: send})}${
      discussion?`<small class="bothinweis" role="status">${text(shared.botNotice(value,[],true))}</small>`:''}</form>`}
  </section>`
}
function toggleQuestion() {
  if (!question || resolution(question) || !mayCloseQuestion(question)) return
  const completed=!isCompleted(question)
  question.zeit=Date.now()
  question.verlauf.push({person:profile().name,zeit:question.zeit,abgeschlossen: completed})
  backUp()
  changePage()
}
function determinePage() {
  [page,id,tabBar] = route().split('/')
  if (['architektur','funktionen','technologien'].includes(page)) {
    id = String(['architektur','funktionen','technologien'].indexOf(page))
    tabBar = id==='0'?'1':'0'
    page = 'entwurf'
  }

  if (!page || page==='start') { page='start'; id='' }
  if (page==='agenten') { page='aufgaben'; id='' }
  if (page==='entwurf' && profile().staging) page='projekte'
  if (page==='projekt' && tabBar==='bearbeiten' && !mayChangeProject(findProject(id))) tabBar='arbeit'
  if (page==='projekt' && id!=='neu' && ((tabBar==='ansicht' && id!=='werkstatt') || (tabBar==='entwuerfe' && id!=='agenten'))) tabBar='arbeit'
  if (!signedIn() && page!=='konto') { page='konto'; id='start'; tabBar='' }
  question = ['frage','entscheidung','beschluss'].includes(page)?findQuestion(id):null
  if ((page==='entscheidung' && (!question || !resolution(question))) || (page==='beschluss' && (!question || question.vorstellung || !profile().verwaltung))) page='frage'
  if (page==='frage' && id!=='neu' && !question) { page='fragen'; id='' }
  if (page==='aufgabe' && id!=='neu' && !tasks.some(a=>a.id===id)) { page='aufgaben'; id='' }
  if (page==='projekt' && id!=='neu' && !findProject(id) ||
    page==='entwurf' && !(/^[012]$/.test(id) && /^[0-3]$/.test(tabBar))) page='projekte'
  const correction=page==='frage' && question && tabBar==='bearbeiten' && startEditable(question) &&
    (!isCompleted(question) || template())
  const views = {
    start:homePage,abstimmungen:ballots.seite,termine:events.seite,neuigkeiten: news,gespeichert:discussions,
    projekte:projectOverview,projekt:projectPage,frage:id==='neu' || correction?questionEditor:conversation,entwurf: draft,
    fragen:discussions,abgeschlossen:discussions,entscheidungen: decisions,entscheidung:decisionPage,beschluss:decisionEditor,
    aufgaben:taskListPage,aufgabe:taskPage,teams:()=>shared.teams(id,tabBar),mitglieder:shared.mitglieder,feedback:feedbackPage,
    nachrichten:()=>shared.nachrichten(id),wissen:()=>documentation.seite(id,tabBar),
    konto:()=>accountPage(id,tabBar),info
  }
  const created=['fragen','aufgaben'].includes(page) && id==='erstellt' && shared.mitglied(tabBar)
  if (!Object.hasOwn(views,page) || (page==='aufgaben' && !created && !Object.hasOwn(taskFilter,id))) {
    page='aufgaben'; id=''
  }
  if (id==='vorstellungen' && ['abgeschlossen','gespeichert','entscheidungen'].includes(page)) id=''
  if (!created && ['fragen','abgeschlossen','gespeichert','entscheidungen'].includes(page) && id!=='allgemein' && id!=='vorstellungen' && !findProject(id)) id=''
  if (page==='wissen' && /^v\d+$/.test(tabBar) && !data.dokumente.find(a=>a.id===id)?.fassungen[Number(tabBar.slice(1))-1]) tabBar='historie'
  if (page==='frage' && id!=='neu' && !correction && tabBar!=='allgemein' && tabBar!=='vorstellungen' && !findProject(tabBar)) tabBar=''
  project=page==='projekt'?findProject(id):page==='entwurf'?findProject('agenten'):findProject(question?.projekt)
  return views[page]
}
// In a conversation, the first visible post counts. In lists, a question with a
// new answer moves up. Two neighboring rows then hold the viewport.
function readingPosition() {
  if (!['fragen','abgeschlossen','gespeichert','frage'].includes(page) && !(page==='mitglieder' && !id)) return
  const top=mainPart.scrollTop, targets=[]
  if (top>0) {
    const edge=mainPart.getBoundingClientRect()
    for (const el of all('#seite [data-leseziel]')) {
      const rectangle=el.getBoundingClientRect()
      if (rectangle.bottom<edge.top+6) continue
      if (rectangle.top>=edge.bottom) break
      targets.push({ziel:el.dataset.leseziel,versatz:rectangle.top-edge.top})
      if (page==='frage' || targets.length===3) break
    }
  }
  return {oben: top,ziele: targets}
}
function continueReading({oben: top,ziele: targets}) {
  if (!targets.length) { mainPart.scrollTop=top; return }
  const edge=mainPart.getBoundingClientRect().top
  const places=[]
  for (const el of all('#seite [data-leseziel]')) {
    const place=targets.find(e=>e.ziel===el.dataset.leseziel)
    if (place) places.push(mainPart.scrollTop+el.getBoundingClientRect().top-edge-place.versatz)
    if (places.length===targets.length) break
  }
  places.sort((a,b)=>a-b)
  mainPart.scrollTop=places[Math.floor(places.length/2)]??top
}
// Keyboard, undo history, and preview stay open while writing. Only the content
// above the reply field is replaced, as long as replies are allowed.
function syncDiscussion(html) {
  const field=$('.austausch > #beitrag')
  if (!field) return false
  const template=document.createElement('template')
  template.innerHTML=html
  const fresh=template.content.querySelector('.austausch > #beitrag')
  if (!fresh) return false
  function replaceBefore(old,fresh) {
    while (old.previousSibling) old.previousSibling.remove()
    while (fresh.previousSibling) old.before(fresh.parentNode.firstChild)
  }
  replaceBefore(field.parentNode,fresh.parentNode)
  replaceBefore(field,fresh)
  for (const part of ['.antwortziel','.botbereich','.bothinweis']) {
    const target=field.querySelector(part), state=fresh.querySelector(part)
    if (!target.isEqualNode(state)) target.replaceWith(state)
  }
  return true
}
function draw(sync=false) {
  const place=readingPosition()
  const content=determinePage()
  document.body.dataset.seite=page
  document.body.classList.toggle('gast',!signedIn())
  if (signedIn()) bar()
  else {
    pageSearch.zuruecksetzen()
    bell.schliessen()
    $('#navigation').replaceChildren()
    $('header').replaceChildren()
  }
  accountAction=null
  const html=content()
  const stays=sync && page==='frage' && syncDiscussion(html)
  if (!stays) $('#seite').innerHTML=html
  toastRegion.nachher()
  styleSelection()
  if (page==='aufgabe') connectTaskFields()
  if (page==='aufgaben' && id==='roadmap') connectRoadmap()
  if (page==='aufgaben') {
    const active=$('.reiter [aria-current]')
    if (active) active.parentNode.scrollLeft=Math.max(0,active.getBoundingClientRect().right-active.parentNode.getBoundingClientRect().right+12)
  }
  checkInputs(mainPart)
  if (page==='konto') connectProfile()
  const h1=$('#seite>.kopf h1, #seite>:is(form,.kontosicherheit)>.kopf h1, .doku-artikel>.kopf h1')
  const replacement=id==='neu'?{projekt:'Neues Projekt',teams:'Neues Team'}[page]:null
  document.title=(h1?.textContent || navigationPath().at(-1)?.[0] || replacement || 'Aufgaben')+' · MITTE OS'
  shared.nachher()
  documentation.nachher()
  editorStart()
  polls.anzeigen()
  events.anzeigen()
  recordings.anzeigen()
  posts.nachher(stays)
  if (place) continueReading(place)
  observeReading()
  pageSearch.aktualisieren()
  $('#seite [autofocus]')?.focus({preventScroll:true})
}
function changePage(back=false) {
  if (!data) return
  quote.schliessen()
  $('#release-editor')?.close()
  const place=switchReadingPlace(back)
  const parameter=new URLSearchParams(location.search)
  const message=parameter.get('nachricht')
  if (route()==='nachrichten' && message) {
    // A link contains only the ID. The conversation is resolved in one's own mailbox.
    const room=shared.gespraeche().find(g=>g.verlauf.some(m=>m.id===message))
    if (room) history.replaceState(null,'','/os/'+room.ziel+location.search)
  }
  commandPalette.schliessen()
  pageSearch.schliessen(false)
  bell.schliessen()
  // Old direct links open the palette over the task list.
  const searchLink=route()==='suche'
  if (searchLink) history.replaceState(null,'','/os/aufgaben')
  document.body.classList.remove('offen')
  mainPart.focus({preventScroll:true})
  mainPart.scrollTop = 0
  newFrom=-1
  // After opening, the notices disappear. The jump targets remain for this visit.
  const topic=inboxTopic(route())
  inboxJumps=mentionedPlaces(newMail().filter(h=>inboxTopic(h.ziel)===topic))
  draw()
  // Corrected comments also keep their position and their direct links.
  const number=Number(parameter.get('kommentar'))
  const match=page==='nachrichten' && message?
    Array.from(document.querySelectorAll('[data-nachricht]')).find(e=>e.dataset.nachricht===message):
    document.querySelectorAll('.austausch .beitragszeile')[number-1]
  if (place) continueReading(place)
  else if (match) showPost(match)
  else if (page==='wissen' && tabBar==='kommentare') {
    const field=$('.doku-artikel #kommentar textarea')
    if (field) {
      if (!$('.doku-artikel .beitragszeile')) writingView.focus(field,{preventScroll:true})
      mainPart.scrollTop=mainPart.scrollHeight
    }
  }
  targetRead()
  systemNotices.sync(shared.lesestand())
  if (searchLink && signedIn()) commandPalette.toggle()
}
let markingTimer
function showPost(match) {
  clearTimeout(markingTimer)
  $('.mailziel')?.classList.remove('mailziel')
  match.classList.add('mailziel')
  if (match.matches('.beitragszeile')) {
    // Center short posts above the input field, show long ones from the
    // start.
    const space=mainPart.clientHeight-($('.austausch > form')?.offsetHeight||0)
    const before=match.previousElementSibling
    const edge=Math.max(before?.matches('.leselinie')?before.offsetHeight+6:16,(space-match.offsetHeight)/2)
    mainPart.scrollTop+=match.getBoundingClientRect().top-mainPart.getBoundingClientRect().top-edge
  } else match.scrollIntoView({block:'center'})
  markingTimer=setTimeout(()=>match.classList.remove('mailziel'),4000)
}

function option(value,title,selection) {
  return `<option value="${text(value)}" ${value===selection?'selected':''}>${text(title)}</option>`
}
const projectOptions = selection=>projects.map(p=>option(p.id,p.titel,selection)).join('')
function responsible(who) {
  const names=teamNames()
  const previous=who && !names.includes(who)?option(who,who+' (inaktiv)',who):''
  return `<label>Verantwortlich<select name="person">${option('','Noch offen',who)}${previous}${names.map(n=>option(n,n,who)).join('')}</select></label>`
}

function info() {
  const libraries = [
    ['PDF.js', 'Zeigt PDF-Seiten direkt im Arbeitsbereich.', 'Apache-Lizenz 2.0', 'mozilla/pdf.js'],
    ['markdown-it', 'Formatiert Beiträge und erkennt Links.', 'MIT-Lizenz', 'markdown-it/markdown-it'],
    ['Supabase JS', 'Ermöglicht die Anmeldung und den Zugriff auf Dateien.', 'MIT-Lizenz', 'supabase/supabase-js'],
    ['node-postgres', 'Liest und speichert Daten in PostgreSQL.', 'MIT-Lizenz', 'brianc/node-postgres'],
    ['qrcode', 'Erzeugt den QR-Code für die Zwei-Faktor-Anmeldung.', 'MIT-Lizenz', 'soldair/node-qrcode'],
    ['Zod', 'Prüft Eingaben vor dem Speichern.', 'MIT-Lizenz', 'colinhacks/zod'],
    ['file-type', 'Erkennt das Format hochgeladener Dateien.', 'MIT-Lizenz', 'sindresorhus/file-type'],
    ['sharp', 'Schneidet Profilbilder zu und verkleinert sie.', 'Apache 2.0', 'lovell/sharp'],
    ['AWS SDK', 'Verschickt E-Mails und überträgt die täglichen Sicherungen.', 'Apache 2.0', 'aws/aws-sdk-js-v3'],
    ['Playwright', 'Testet die Bedienung im Browser.', 'Apache 2.0', 'microsoft/playwright']
  ]
  const styling = [
    ['Geist', 'Schrift für die Wortmarke und die Anmeldung.', 'SIL OFL 1.1', 'vercel/geist-font'],
    ['Hugeicons', 'Symbole aus der Reihe Stroke Rounded.', 'MIT-Lizenz', 'hugeicons/hugeicons']
  ]
  const list = (title,entries) => `<section class="quellenliste">
    <h2>${title}</h2>
    <ul class="liste">${entries.map(([name,purpose,license,source])=>`
      <li><a href="https://github.com/${source}" target="_blank" rel="noopener noreferrer">${name} ${icon('pfeil',14)}</a>
        <span class="zweck">${purpose}</span><span class="leise">${license}</span></li>`).join('')}
    </ul>
  </section>`
  return header('Über MITTE OS','<span class="leise">Version '+currentVersion+'</span>')+`
    <section class="mission">
      <h2>Unsere Mission</h2>
      <p>Wir wollen, dass mehr Menschen die Zukunft Deutschlands mitgestalten können. In MITTE OS entwickeln wir gemeinsam Vorschläge, diskutieren Einwände und halten fest, wer welche Entscheidung getroffen hat und warum.</p>
      <div class="aktionen">
        <a class="zeile primaer" href="https://github.com/christianreber/mitte-os" target="_blank" rel="noopener noreferrer">${icon('code',17)} Quellcode auf GitHub</a>
        <a class="zeile sekundaer" href="/os/neuigkeiten">${icon('verlauf',16)} Changelog</a>
        <a class="zeile sekundaer" href="/os/wissen">${icon('buch',16)} Dokumentation</a>
      </div>
    </section>
    ${list('Open-Source-Bibliotheken',libraries)}
    ${list('Schrift und Symbole',styling)}
    ${profile().staging?'':'<p class="leise">In der lokalen Version teilen alle Konten auf diesem Rechner dieselbe Datenbank. Bitte verwende hier keine vertraulichen Inhalte.</p>'}`
}
document.addEventListener('input',e=>{
  if(e.target.matches('.austausch > form textarea')) {
    const key=noteKey()
    notes.set(key,{...notes.get(key),wert:e.target.value})
    e.target.form.querySelector('[type=submit]').disabled=!e.target.value.trim() && !pollAttachments.holen(e.target.form)
    if (page==='frage') shared.showBotNotice(e.target.form,e.target.value)
  }
})
document.addEventListener('change',e=>{
  if(e.target.matches('#filter')) navigate(page+(e.target.value?'/'+e.target.value:''))
  if(e.target.matches('#fragen-editor select[name=projekt]')) {
    const reference=$('input[name="bezug"]')
    if (reference) reference.parentElement.hidden=e.target.value!=='agenten'
  }
})
mainPart.addEventListener('submit',e=>{
  e.preventDefault()
  const form=e.target
  if (form.id==='konto-formular') {
    for(const field of form.querySelectorAll('[required]')) {
      if(!field.value.trim()) { field.focus(); return notice('Bitte fülle das Feld aus.') }
    }
    return accountAction?.(new FormData(form,e.submitter))
  }
  if (!form.closest('.austausch') || form.closest('.umfrage')) return
  if (form.hasAttribute('data-korrektur')) return posts.speichern(form)
  if (!pollAttachments.pruefen(form)) return
  const poll=pollAttachments.holen(form)
  const person=profile().name, content=form.elements.inhalt.value.trimEnd() || poll?.titel || ''
  if (!content.trim()) return
  const time=Date.now()
  if (form.id==='kommentar') {
    const list={aufgabe:tasks,feedback:data.feedback,wissen:data.dokumente}[page]
    const entry=list?.find(a=>a.id===id)
    if (!entry) return notice('Der Eintrag ist nicht mehr verfügbar.')
    entry.kommentare??=[]
    entry.kommentare.push({zeit: time,person,inhalt: content,...poll && {umfrage: poll}})
  } else {
    if (!question || isCompleted(question)) return
    question.zeit=time
    const replyTo=notes.get(noteKey())?.antwortAuf
    const post={person,inhalt: content,zeit: time,anzahl:0,zustimmung:[],...poll && {umfrage: poll}}
    if (replyTo) post.antwortAuf=replyTo
    question.beitraege.push(post)
  }
  pollAttachments.entfernen(form)
  notes.delete(noteKey())
  backUp()
  draw()
  mainPart.scrollTop=mainPart.scrollHeight
  $('.austausch > form textarea')?.focus({preventScroll:true})
})
function menu() {
  document.body.classList.toggle(matchMedia('(max-width:760px)').matches?'offen':'schmal')
}
document.addEventListener('keydown',e=>{
  if (!data || !signedIn()) return
  if ($('#app-laden')?.open || $('#release-editor')?.open) return
  if ((e.metaKey||e.ctrlKey) && e.key.toLowerCase()==='k' && !e.isComposing) {
    e.preventDefault()
    pageSearch.schliessen(false)
    if (!e.repeat) commandPalette.toggle()
    return
  }
  if (document.querySelector('dialog[open]')) return
  if (pageSearch.taste(e)) return
  if ((e.ctrlKey || e.metaKey) && e.key==='Enter' && !e.isComposing && e.target.closest('.austausch form:not([data-fall])')) {
    e.preventDefault()
    return e.target.closest('form').requestSubmit()
  }
  if (e.key==='Escape') {
    if (!$('#profilmenue').hidden) {
      closeProfile()
      $('#profilknopf').focus()
    } else document.body.classList.remove('offen')
  }
})
document.addEventListener('click',e=>{
  if(!e.target.closest('#profilknopf') && $('#profilmenue') && !$('#profilmenue').hidden) closeProfile()
  if(e.target.closest('#navigation a')) document.body.classList.remove('offen')
  if (shared.profilvorschau(e) || internalLink(e)) return
  const target=e.target.closest('[data-aktion], [data-teil]')
  if (!target) return
  if (target.dataset.teil) return navigate('entwurf/0/'+target.dataset.teil)
  const {aktion: action,wert: value}=target.dataset
  if(action==='rubrik') return toggleCategory(target)
  if(action!=='menue' && action!=='profil') document.body.classList.remove('offen')
  if(documentation.aktion(action,value)) return
  if(access(action,value)||shared.aktion(action,value)) return
  switch(action) {
    case 'profil': $('#profilmenue').hidden?openProfile():closeProfile(); break
    case 'versionsfilm': {
      const film=target.closest('.versionsfilm')
      const player=film.querySelector('template').content.querySelector('iframe')
      film.replaceWith(player)
      player.focus()
      break
    }
    case 'anrufen': void calls.starten(Number(value)); break
    case 'einstieg-fertig': closeOnboarding(); break
    case 'post-sprung': {
      if (value==='0') {
        mainPart.focus({preventScroll:true})
        mainPart.scrollTop=0
        $('.mailziel')?.classList.remove('mailziel')
        break
      }
      const match=all('.austausch .beitragszeile')[Number(value)-1]
      if (match) {
        match.tabIndex=-1
        match.focus({preventScroll:true})
        showPost(match)
      }
      break
    }
    case 'post-mehr': {
      const first=inboxLimit
      inboxLimit+=inboxStep
      draw()
      all('.eingang a.reihe')[first]?.focus({preventScroll:true})
      break
    }
    case 'post-lesen': void savePersonal({art:'post',nummern:newMail().map(h=>h.id)}); break
    case 'post-alle': navigate('start'); $('.eingang')?.scrollIntoView(); break
    case 'info': navigate('info'); break
    case 'release': releaseDialog(value); break
    case 'app-laden': loadApp(); break
    case 'mcp-kopieren': void copyMcpAddress(target.querySelector('span')); break
    case 'suche': commandPalette.toggle(); break
    case 'menue': menu(); break
    case 'ticket-status': toggleTicket(); break
    case 'frage': newQuestion(); break
    case 'projekt':
      if (value==='entscheidung') navigate(fromList('projekt/neu/'+question.id))
      else if (value) {
        const target='projekt/'+value+'/bearbeiten'
        navigate(tabBar && tabBar!=='arbeit'?fromList(target):withOnboarding(target))
      }
      else navigate(page==='projekte'?'projekt/neu?aus=projekte':'projekt/neu')
      break
    case 'verwerfen': discard(); break
    case 'kommentar-aendern': posts.bearbeiten(value); break
    case 'kommentar-verwerfen': posts.beenden(value); break
    case 'kommentar-loeschen': posts.loeschen(value); break
    case 'aufgabe': {
      const reference=question?'/aus-'+question.id:newTaskProject()
      navigate(value?withOnboarding('aufgabe/'+value+'/bearbeiten'):fromList('aufgabe/neu'+reference))
      break
    }
    case 'frage-bearbeiten': navigate(withOnboarding('frage/'+question.id+'/bearbeiten')); break
    case 'frage-status': toggleQuestion(); break
    case 'beschluss': navigate(withOnboarding('beschluss/'+question.id)); break
    case 'fertig': {
      const a=tasks.find(a=>a.id===value)
      const switchTo=person=>{
        a.person=person
        a.status=({offen:'arbeit',arbeit:'fertig',fertig:'offen',abgelehnt:'offen'})[a.status]
        a.fertig=a.status==='fertig'
        backUp()
        draw()
      }
      if (assignmentNeeded(a)) chooseStartPerson(a.titel,false,switchTo)
      else switchTo(a.person)
      break
    }
    case 'zustimmen':
    case 'dagegen': {
      const inList=target.dataset.frage
      const a=inList?findQuestion(inList):value?question.beitraege[value]:question, me=profile().name
      const [field,opposite]=action==='zustimmen'?['zustimmung','ablehnung']:['ablehnung','zustimmung']
      const previous=a[field]||[], back=previous.includes(me)
      const group=target.closest('.stimmen'), frame=group.parentElement
      if (isOpen || typing || conflict) return notice('Bitte warte, bis deine Änderungen gespeichert sind.')
      function show() {
        if (!frame.isConnected) return
        frame.querySelector('.stimmen').outerHTML=voteButtons(a,false,value,inList)
        frame.querySelector(`[data-aktion="${action}"]`).focus({preventScroll:true})
      }
      // A revocation in another window can also arrive while sending.
      const before=[a[field],a[opposite]]
      const voteBack=()=>{
        for (const [i,key] of [field,opposite].entries()) {
          if (before[i]) a[key]=before[i]
          else delete a[key]
        }
        show()
      }
      a[field]=back?previous.filter(n=>n!==me):[...previous,me]
      // Changing direction withdraws the previous vote.
      if (a[opposite]?.includes(me)) a[opposite]=a[opposite].filter(n=>n!==me)
      backUp(voteBack)
      show()
      break
    }
    case 'antwort-zurueck': history.back(); break
    case 'antwort-entfernen':
    case 'antwort': {
      const field=$('#beitrag textarea')
      if (field.hidden) $('#beitrag [data-format=vorschau]').click()
      const replyTo=action==='antwort'?Number(value)+1:undefined
      notes.set(noteKey(),{wert:field.value,antwortAuf: replyTo})
      $('#beitrag .antwortziel').innerHTML=replyPreview(replyTo)
      field.editor.fokus({preventScroll:true})
      break
    }
  }
})

// Open forms keep their references to edited objects during sync.
function sync(old,fresh) {
  const known=new Map(old.map(entry=>[entry.id,entry]))
  return fresh.map(entry=>{
    const old=known.get(entry.id)
    if (!old) return entry
    if (old.hilfe && !entry.hilfe) delete old.hilfe
    if (old.release!==undefined && entry.release===undefined) delete old.release
    return Object.assign(old,entry)
  })
}
// After a sync, the original field may have been replaced by a new one.
function rememberFocus(active) {
  if (!(active instanceof HTMLElement) || active === document.body) return ()=>null
  // The formatted view has focus, the associated text field knows content and selection.
  const focus=active.matches('.schreibansicht')?active.closest('.schreibfeld').querySelector('textarea'):active
  const formElement=focus.closest('main form')?.id
  const position=focus.selectionStart, end=focus.selectionEnd, direction=focus.selectionDirection
  const fieldPosition=active.scrollTop
  return ()=>{
    let input=focus
    if (!focus.isConnected) {
      if (!formElement || !focus.matches('textarea,input,select')) return
      const form=document.getElementById(formElement)
      const name=focus.id || focus.name
      input=focus.dataset.mail?form?.querySelector('[data-mail="'+CSS.escape(focus.dataset.mail)+'"]'):
        name?form?.elements.namedItem(name):form?.querySelector('textarea')
      // With several fields of the same name, focus the specific option again.
      if (input instanceof RadioNodeList) input=Array.from(input).find(f=>f.value===focus.value)
      if (!input || input.type!==focus.type) return
    }
    const replaced=input!==focus && position!=null
    if (replaced) input.setSelectionRange(position,end,direction)
    writingView.focus(input,{preventScroll:true})
    const view=input.editor?.ansicht
    if (view && !view.hidden) view.scrollTop=fieldPosition
    else if (replaced) input.scrollTop=fieldPosition
    return input
  }
}
function adopt(state,account) {
  loadAccounts(state,account)
  const focus=document.activeElement
  const restore=rememberFocus(focus)
  const reference=references.offen()
  const details=$('.gruppenmitglieder, .mithelfenhinweis')
  for(const key of ['aufgaben','projekte','fragen','teams','dokumente','feedback']) if(state[key]) state[key]=sync(data[key],state[key])
  Object.assign(data,state)
  projects=data.projekte
  tasks=data.aufgaben
  questions=data.fragen
  // A sync must not interrupt running playback in the changelog.
  if (page==='neuigkeiten' && signedIn() && $('.versionsliste iframe')) {
    bar()
    systemNotices.sync(shared.lesestand())
    return
  }
  draw(true)
  systemNotices.sync(shared.lesestand())
  if (details) {
    const fresh=$('.gruppenmitglieder, .mithelfenhinweis')
    if (fresh) fresh.open=details.open
  }
  if (!focus?.isConnected) {
    const input=restore()
    if (reference && input) references.resume(input,reference)
  }
}

launch()
