function joinIn() {
  const capabilities=(memberAccount(profile().name)?.beitrag||'').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w=>w.length>=3)
  const matches=a=>a.hilfe.faehigkeiten.toLowerCase().split(/[^\p{L}\p{N}]+/u).some(w=>capabilities.includes(w))
  return tasks.filter(a=>a.hilfe && !a.fertig && a.status!=='abgelehnt')
    .sort((a,b)=>matches(b)-matches(a) || Number(b.hilfe.einstieg)-Number(a.hilfe.einstieg) || b.hilfe.zeit-a.hilfe.zeit)
}
function contactDetails(h) {
  const who=memberAccount(h.kontakt)
  const details=[h.faehigkeiten,h.aufwand,h.einstieg?'Für den Einstieg geeignet':''].filter(Boolean).map(text)
  if (who?.konto) details.push(`<a class="textlink" href="/os/mitglieder/${who.konto}">${text(who.name)}</a>`)
  else if (h.kontakt) details.push(text(h.kontakt))
  return details.join(' · ')
}

function helpRequests(list) {
  if (!list.length) return '<p class="leer">Gerade sucht niemand Unterstützung. <a class="textlink" href="/os/aufgaben/offen">Alle offenen Aufgaben ansehen</a></p>'
  return `<div class="liste">${list.map(a=>{
    const h=a.hilfe
    const details=[h.faehigkeiten,h.aufwand,h.einstieg?'Für den Einstieg geeignet':''].filter(Boolean).map(text)
    if (a.projekt) details.unshift(projectName(a.projekt))
    return `<a class="reihe" href="/os/${fromList('aufgabe/'+a.id)}">
      ${stateIcon(a.status==='arbeit'?0:1)}<span class="beschreibung"><strong>${text(a.titel)}</strong>
      <small>${details.join(' · ')||'Unterstützung gesucht'}</small></span>
      ${h.kontakt?`<span title="Kontakt · ${text(h.kontakt)}">${image(h.kontakt)}</span>`:icon('rechts',16)}</a>`
  }).join('')}</div>`
}

const inboxStep=10
let inboxLimit=inboxStep

// All unread notices for one target form a topic, the newest is on top.
function inboxTopics() {
  const topics=new Map()
  for (const h of newMail().sort((a,b)=>b.zeit-a.zeit)) {
    const target=inboxTopic(h.ziel)
    if (!topics.has(target)) topics.set(target,[])
    topics.get(target).push(h)
  }
  return topics
}

function inboxLine([topic,notices],intent='') {
  const [area,identifier]=topic.split('/')
  const discussion=area==='frage' && findQuestion(identifier)
  const title=targetTitle(topic)||notices[0].betreff
  const symbolIcon=({frage:'diskussion',projekt:'projekte',aufgabe:'aufgaben',wissen:'buch',entscheidung:'entscheidung',feedback:'chat'})[area]||'post'
  const places=mentionedPlaces(notices)
  const comments=new Set(notices.map(commentNumber).filter(Boolean))
  const unread=discussion?firstUnread(discussion):-1
  const first=unread>=0?unread+1:comments.size?Math.min(...comments):0
  const count=discussion?newReplies(discussion,unread):comments.size
  const infos=[]
  const direct=notices.filter(h=>!commentNumber(h))
  const kind=direct.find(h=>['zuweisung','diskussion','entscheidung','feedback'].includes(h.art))?.art
  if (kind==='zuweisung') infos.push('Dir zugewiesen')
  if (kind==='diskussion') infos.push(discussion?.vorstellung?'Neue Vorstellung':'Neue Diskussion')
  if (kind==='entscheidung') infos.push('Neue Entscheidung')
  if (kind==='feedback') infos.push('Neues Feedback')
  if (count) {
    const reply=area==='frage' || area==='feedback'
    const what=reply?(count===1?'neue Antwort':'neue Antworten'):(count===1?'neuer Kommentar':'neue Kommentare')
    infos.push(count+' '+what)
  } else if (discussion && notices.some(h=>h.art==='antwort' && commentNumber(h))) {
    // Replies that arrived since opening may already have been in view.
    infos.push(comments.size===1?'1 Antwort':comments.size+' Antworten')
  }
  const changed=direct.filter(h=>h.art!==kind && h.art!=='erwaehnung').length
  if (changed) infos.push(changed===1?'1 Änderung':changed+' Änderungen')
  function link(number) {
    const path=area==='wissen' && number?topic+'/kommentare':topic
    return '/os/'+text(path+(number?'?kommentar='+number+'&':'?')+'aus=start')
  }
  const nr=intent+text(notices[0].id)
  const marker=places.length?`<a class="postmarke" href="${link(places[0])}" aria-describedby="posttitel-${nr}" title="Zur ersten Erwähnung">
    @ ${places.length} ${places.length===1?'Erwähnung':'Erwähnungen'}</a>`:''
  return `<div class="postthema">
    ${icon(symbolIcon,18)}
    <a class="reihe" id="posttitel-${nr}" href="${link(first||places[0])}" aria-describedby="postinfo-${nr}">${text(title)}</a>
    <div class="postinfo" id="postinfo-${nr}">${infos.join(' · ')}${marker}</div>
    <small>${distance(notices[0].zeit)}</small>
  </div>`
}
function inbox(topics) {
  if (!topics.size) return ''
  const further=Math.min(inboxStep,topics.size-inboxLimit)
  const more=further===1?'Ein weiteres Thema anzeigen':further+' weitere Themen anzeigen'
  return `<section class="eingang">
    ${section('Posteingang <span>'+topics.size+'</span>',buttonElement('post-lesen','Alle als gelesen markieren','','weiter'))}
    <div class="liste">${[...topics].slice(0,inboxLimit).map(e=>inboxLine(e)).join('')}</div>
    ${further>0?buttonElement('post-mehr',more+icon('unten',14),'','weiter'):''}
  </section>`
}

function homePage() {
  const firstName=text(profile().name.trim().split(/\s+/)[0])
  const greeting=welcomeArea()
  const mails=inboxTopics()
  const shown=new Set([...mails.keys()].slice(0,inboxLimit))
  const own=myTasks().filter(a=>!shown.has('aufgabe/'+a.id))
    .sort((a,b)=>statusRank[a.status]-statusRank[b.status]).slice(0,3)
  for (const a of own) shown.add('aufgabe/'+a.id)
  const topics=openItems().filter(f=>!shown.has('frage/'+f.id))
  const current=topics.filter(f=>!f.vorstellung && !f.umfrage?.zentral)
  const questions=current.slice(0,4)
  const still=current.find(f=>!deletions.vorhandene(f.beitraege).length && f.person!==profile().name)
  if (still && !questions.includes(still)) questions.push(still)
  const help=joinIn().filter(a=>!shown.has('aufgabe/'+a.id)).slice(0,4)
  const introductions=topics.filter(f=>f.vorstellung).slice(0,2)
  const link=(title,target)=>`<a href="/os/${target}" class="weiter">${title}${icon('rechts',14)}</a>`
  return header(greeting?'Willkommen, '+firstName:'Hallo, '+firstName)+greeting+
    `<div class="startinhalt">
      ${toastRegion.zugang(profile(),true)}
      ${ballots.start()}
      ${events.start()}
      ${own.length?`<section>${section('Meine Aufgaben',link('Alle ansehen','aufgaben/meine'))}
        ${taskList(own)}</section>`:''}
      ${inbox(mails)}
      ${questions.length || !openItems().some(f=>!f.vorstellung)?`<section>${section('Aktuelle Diskussionen',link('Alle ansehen','fragen'))}
        ${questions.length?questionList(questions):'<a class="weiter" href="/os/frage/neu?aus=start">Die erste Frage stellen →</a>'}
      </section>`:''}
      <section>${section('Hier kannst du mithelfen',link('Aufgaben','aufgaben/mithelfen'))}
        ${help.length?helpRequests(help):'<a href="/os/aufgaben/offen" class="weiter">Offene Aufgaben entdecken →</a>'}
      </section>
      ${introductions.length?`<section>${section('Neu bei MITTE',link('Vorstellungen','fragen/vorstellungen'))}
        ${questionList(introductions,'','vorstellungen')}</section>`:''}
    </div>`
}

function postImage(identifier) {
  const association=contributors[identifier]
  if (!association) return '<span class="vorschauzeichen"><img src="/os/media/logo.webp" alt="MITTE OS · Vorschau"></span>'
  const github='https://github.com/'+identifier
  // A checked assignment is also preserved after a rename.
  const fixed=data?.konten?.find(k=>k.status==='aktiv' && k.beitragskonto===identifier.toLowerCase())
  const person=association.nurInitiale?null:fixed || (association.profilname && memberAccount(association.profilname)) || memberAccount(association.name)
  const profile=person?.kontakt?.github?.toLowerCase().replace(/\/$/,'')
  const matches=person && (person===fixed || (!person.beitragskonto && (!profile || profile===github)))
  const name=matches && !association.gitNameAnzeigen?person.name:association.name
  const photo=matches && person.foto
  const motif=photo?image(person.name):`<span class="person" aria-hidden="true">${text(name[0])}</span>`
  return `<a class="mitwirkend" href="${github}" target="_blank" rel="noopener noreferrer"
    aria-label="${text(name)} auf GitHub">${motif}<span>${text(name)}</span></a>`
}

async function copyMcpAddress(address) {
  try {
    await navigator.clipboard.writeText(address.textContent)
    notice('MCP-Adresse kopiert.')
  } catch {
    window.getSelection()?.selectAllChildren(address)
    notice('Bitte kopiere die markierte MCP-Adresse.')
  }
}

function news() {
  const base='https://github.com/christianreber/mitte-os/'
  const before='7520f1e327423f20dd0b17d61369b1d07040e9ce'
  const state=document.documentElement?.dataset.stand
  const link=(path,label,title)=>`<a class="quellverweis" href="${base}${path}" target="_blank" rel="noopener noreferrer" aria-label="${title}">${label}${icon('pfeil',12)}</a>`
  const comparison=/^[a-f0-9]{40}$/.test(state) && state!==before
    ?link('compare/'+before+'...'+state,'Commits auf GitHub','Alle Änderungen seit v0.3 auf GitHub'):''
  function points(entries) {
    return entries.map(([sentence,commit,identifier,{pr,zusatz: extra}={}])=>{
      let content=text(sentence)
      if (extra==='mcp') content+=' <button type="button" data-aktion="mcp-kopieren" title="MCP-Adresse kopieren"><span>https://mitte.de/mcp</span> kopieren</button> · <a href="/os/verbindungen" target="_self">Zugriff verwalten</a>'
      if (extra==='anleitung') content+=' <a href="'+base+guideMcp+'" target="_blank" rel="noopener noreferrer">Anleitung</a>'
      if (extra==='morgen') content=content.replace('Morgenüberblick','<a href="/os/konto/benachrichtigungen">Morgenüberblick</a>')
      if (pr) content+=' '+link('pull/'+pr,'PR #'+pr,'Pull Request #'+pr+' auf GitHub')
      const commits=Array.isArray(commit)?commit:[commit]
      const references=commits.filter(Boolean).map(id=>{
        const short=id.slice(0,7)
        return link('commit/'+id,short,'Commit '+short+' auf GitHub')
      })
      return `<li>${postImage(identifier)}<span>${[content,...references].join(' ')}</span></li>`
    }).join('')
  }
  function version(number,entries,reference='') {
    const film=versionFilms.get(number)
    const title='v'+number
    const youtube=film?`<a href="https://www.youtube.com/watch?v=${film.id}" rel="noopener noreferrer" target="_blank">Auf YouTube ansehen ${icon('pfeil',13)}</a>`:''
    const player=film?`<div class="versionsfilm">
      <button class="sekundaer" data-aktion="versionsfilm">YouTube-Video laden</button>
      <span>Dabei erhält Google deine IP-Adresse und Gerätedaten. <a href="/datenschutz/#abschnitt-2" target="_blank" rel="noopener noreferrer">Datenschutz</a></span>
      <template><iframe title="MITTE OS v${number} – ${text(film.titel)}"
      src="https://www.youtube-nocookie.com/embed/${film.id}?playsinline=1&amp;rel=0&amp;hl=de"
      allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen
      referrerpolicy="strict-origin-when-cross-origin"></iframe></template></div>`:''
    return `<section><h2>${title}${reference}${youtube}</h2>${player}<ul role="list">${points(entries)}</ul></section>`
  }
  const groups=versionPosts()
  const sections=versionSequence.map(({nummer: number,vorschau: preview})=>{
    const list=groups.filter(e=>e.version===number).flatMap(e=>e.eintraege)
    if (preview) return '<section class="ausblick"><h2>v'+number+' <span>In Entwicklung</span></h2><ul role="list">'+points(list)+'</ul></section>'
    return version(number,list,number===currentVersion?comparison:'')
  })
  return header('Changelog')+'<div class="versionsliste">'+sections.join('')+'</div>'
}
