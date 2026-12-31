// A draft belongs to the profile and the page until the person confirms or discards it.
const objectDrafts = new Map()
const draftKey = () => JSON.stringify([profile().name,route()+location.search])
const template = () => objectDrafts.get(draftKey())?.inhalt
const titleField = (title,value='',length=160) =>
  `<input class="objekttitel" name="titel" aria-label="${title}" placeholder="${title}" required data-grenze="${length}" autocomplete="off" value="${text(value)}">`
const editorActions = title => `<div class="entwurfsfehler" role="alert" hidden></div>
<div class="aktionen">
  ${buttonElement('verwerfen','Abbrechen','','weiter')}
  <button type="submit" class="primaer"><span>${title}</span> ${icon('pfeil',15)}</button>
</div>`
let sizeObserver
function editorStart() {
  sizeObserver?.disconnect()
  const form=$('form[data-editor]')
  if (!form) return
  if (page==='frage') polls.verbinden(form)
  if (page==='projekt') projectInput(form)
  if (form.elements.hilfe) {
    const toggle=form.elements.hilfe
    toggle.onchange=()=>{
      const fields=form.querySelector('.hilfefelder')
      fields.disabled=fields.hidden=!toggle.checked
      form.dispatchEvent(new Event('input'))
    }
  }
  const key=draftKey()
  const task=tasks.find(a=>a.id===id)
  const source=()=>page==='aufgabe'?task:page==='beschluss'?question?.verlauf:page==='projekt'?findProject(id):
    page==='frage' && question?[question.titel,question.grund]:null
  const state=objectDrafts.get(key)?.stand ?? JSON.stringify(source())
  function values() {
    const data=Object.fromEntries(new FormData(form))
    // Disabled fields would otherwise be missing from the form data and the
    // draft.
    for (const field of form.querySelectorAll('select:disabled')) data[field.name]=field.value
    if (page==='frage') polls.entwurf(form,data)
    if (form.elements.hilfe) data.hilfe=form.elements.hilfe.checked
    if (form.elements.bezug) data.bezug=form.elements.bezug.checked
    return data
  }
  const draft=objectDrafts.get(key) || {stand: state}
  form.entwurfsbilder=draft.bilder??=new Set()
  form.oninput=e=>{
    if (e?.target.type==='file') return
    const beginning=!draft.inhalt
    draft.inhalt=values()
    if (form.id==='fragen-editor') {
      draft.frageId??=question?.id || newId()
      if (beginning) editorStatus(form,draft)
    }
    objectDrafts.set(key,draft)
  }
  if (page==='frage') connectQuestion(form,draft)
  else if (page==='projekt' || page==='beschluss') editorStatus(form,draft)
  form.onkeydown=e=>{
    if (e.isComposing) return
    if (e.key==='Enter' && e.target.name==='titel' && !(e.metaKey||e.ctrlKey)) {
      e.preventDefault()
      const field=page==='projekt'?form.elements.ziel:form.querySelector('textarea')
      writingView.focus(field)
    } else if ((e.ctrlKey||e.metaKey) && (e.key==='Enter'||e.key.toLowerCase()==='s')) {
      e.preventDefault()
      form.requestSubmit()
    }
  }
  form.onsubmit=e=>{
    e.preventDefault()
    if (form.inert || draft.sendet) return
    if (form.querySelector('.schreibfeld[aria-busy=true]')) return notice('Die Dateien werden noch eingefügt. Bitte warte kurz.')
    if (state!==JSON.stringify(source())) return notice('Der Inhalt hat sich inzwischen geändert. Prüfe die aktuelle Fassung, bevor du speicherst.')
    for (const field of form.querySelectorAll('[required]')) {
      if (!field.value.trim()) {
        writingView.focus(field)
        return notice('Bitte fülle das Feld aus.')
      }
    }
    if (!pollAttachments.pruefen(form)) return
    const content=values()
    const poll=pollAttachments.holen(form)
    if (poll) content.umfrage=poll
    for (const key of Object.keys(content)) if (typeof content[key]==='string' && key!=='ziel') content[key]=['inhalt','grund'].includes(key)?content[key].trimEnd():content[key].trim()
    if (page==='frage') {
      form.oninput()
      return saveQuestion(content,form,key,draft)
    }
    if (page==='projekt' || page==='beschluss') {
      form.oninput()
      const change=page==='projekt'?prepareProject(content,draft):prepareResolution(content)
      if (change) return saveDraft(change,form,key,draft)
      return
    }
    const target=({feedback:saveTicket,aufgabe:saveTask})[page](content)
    if (!target) return
    backUp()
    pollAttachments.entfernen(form)
    // Discard files that were inserted and then removed again.
    posts.bestaetigen([...draft.bilder].filter(b=>!Object.values(content).some(w=>typeof w==='string' && posts.used(w,b.id))))
    objectDrafts.delete(key)
    replacePage(target)
  }
  if ([document.body,mainPart].includes(document.activeElement)) {
    form.querySelector('.objekttitel,textarea,button[type=submit]')?.focus({preventScroll:true})
  }
}
function discard() {
  const back=$('form[data-editor]')?.dataset.zurueck
  if (!back) return
  const form=$('form[data-editor]')
  pollAttachments.entfernen(form)
  posts.bestaetigen(form.entwurfsbilder)
  objectDrafts.delete(draftKey())
  replacePage(back)
}

function projectReturnPath(identifier) {
  const source=onboarding()
  return source.startsWith('projekt/'+identifier+'/')?source:withOnboarding('projekt/'+identifier)
}

function connectProjectStatus(form) {
  const {team,person,phase}=form.elements
  const help=form.querySelector('#status-hinweis')
  const old=findProject(id)
  let selection=phase.value
  function check() {
    const withTeam=!!team.value
    const withPerson=teamNames().includes(person.value)
    phase.disabled=!withTeam || !withPerson
    help.hidden=!phase.disabled
    if (!phase.disabled) {
      phase.value=selection
      phase.removeAttribute('aria-describedby')
      return
    }
    const unchanged=old && old.team===team.value && old.person===person.value
    phase.value=String(unchanged?old.phase:planned)
    const missing=!withTeam && !withPerson?'ein Team und eine verantwortliche Person':!withTeam?'ein Team':'eine verantwortliche Person'
    help.textContent=old && old.phase!==planned && !unchanged
      ? 'Ohne vollständige Zuordnung wird das Projekt beim Speichern auf „Geplant“ zurückgesetzt.'
      : 'Wähle noch '+missing+', um den Status zu ändern.'
    phase.setAttribute('aria-describedby',help.id)
  }
  for (const field of [team,person]) {
    field.addEventListener('input',check)
    field.addEventListener('change',check)
  }
  phase.addEventListener('change',()=>{selection=phase.value})
  check()
}

function projectInput(form) {
  connectProjectStatus(form)

  // Older browsers need a height calculation for the name while typing and when the width changes.
  if (CSS.supports('field-sizing','content')) return
  const field=form.elements.titel
  let width
  function adjust() {
    field.style.height='auto'
    field.style.height=field.scrollHeight+(field.offsetHeight-field.clientHeight)+'px'
  }
  sizeObserver=new ResizeObserver(([{contentRect}])=>{
    if (width===contentRect.width) return
    width=contentRect.width
    // Set the new height only after the current size measurement.
    requestAnimationFrame(()=>{if (field.isConnected) adjust()})
  })
  field.addEventListener('input',adjust)
  sizeObserver.observe(field)
  adjust()
}

function projectEditor() {
  const old=findProject(id)
  const p=template() || old || {phase:planned,team:'',person:''}
  const motif=projectMotif(p)
  const teams=data.teams.filter(t=>profile().verwaltung || t.mitglieder.includes(profile().name) || old?.team===t.id)
  const provenance=old?null:findQuestion(tabBar)
  const target=old?projectReturnPath(id):onboarding() || (provenance?'entscheidung/'+provenance.id:'projekte')
  return `<form class="objekt-editor" data-editor id="projekt-editor" data-zurueck="${target}">
    <div class="projekttitel">
      <select class="symbolwahl" name="symbol" aria-label="Projektsymbol" title="Projektsymbol auswählen">
        ${[...projectIcons].map(([value,name])=>option(value,name,motif)).join('')}
      </select>
      <textarea class="objekttitel" rows="1" name="titel" aria-label="Projektname" placeholder="Projektname" required data-grenze="60" autocomplete="off">${text(p.titel||'')}</textarea>
    </div>
    <div class="metadaten eigenschaften">
      <label>Team<select name="team" ${old?.team && !profile().verwaltung?'disabled':''}>
        ${option('','Noch offen',p.team)}${teams.map(t=>option(t.id,t.name,p.team)).join('')}
      </select></label>
      ${responsible(p.person)}
      <label>Status<select name="phase">${[planned,0,1,2,3].map(i=>option(i,phaseTitle[i],Number(p.phase))).join('')}</select></label>
    </div>
    <p id="status-hinweis" role="status" hidden></p>
    ${posts.editor({name:'ziel',bezeichnung:'Projektbeschreibung',platzhalter:'Beschreibe dein Projekt und seine Ziele …',wert:p.ziel})}
    ${provenance?`<a class="weiter" href="/os/entscheidung/${provenance.id}">${icon('entscheidung',16)}${text(provenance.titel)}</a>`:''}
    ${editorActions(old?'Speichern':'Projekt erstellen')}
  </form>`
}
function prepareProject(content,draft) {
  const old=findProject(id)
  const unchanged=old && old.team===content.team && old.person===content.person && old.phase===Number(content.phase)
  if (!unchanged && Number(content.phase)!==planned && (!teamOf(content) || !teamNames().includes(content.person))) {
    return notice('Wähle ein Team und eine verantwortliche Person oder behalte „Geplant“ bei.')
  }
  // The same ID also on a retry after a dropped connection.
  draft.projektId??=old?.id || newId()
  const base=old || {id:draft.projektId,frage:findQuestion(tabBar)?.id}
  const value={...base,
    titel:content.titel,ziel:content.ziel,symbol:content.symbol,phase:Number(content.phase),person:content.person,team:content.team}
  return {bereich:'projekte',wert: value,alt: old,ziel:projectReturnPath(value.id)}
}

const property = (name,title,options) =>
  `<select name="${name}" aria-label="${title}">${options}</select>`
function taskFields(a) {
  const selection = (name,list) => Object.entries(list).map(([k,t])=>option(k,t,a[name])).join('')
  const previous=a.person && !memberAccount(a.person)?option(a.person,a.person+' (inaktiv)',a.person):''
  return property('status','Status',selection('status',taskStatus))+
    property('prioritaet','Priorität',selection('prioritaet',priorities))+
    property('person','Verantwortlich',option('','Nicht zugewiesen',a.person)+previous+teamNames().map(n=>option(n,n,a.person)).join(''))+
    property('projekt','Projekt',option('','Ohne Projekt',a.projekt)+projectOptions(a.projekt))+
    releaseField(a.projekt,a.release)
}
function chooseStartPerson(title,draft,adopt) {
  const dialog=document.createElement('dialog')
  dialog.id='aufgabenstart'
  dialog.setAttribute('aria-labelledby','starttitel')
  dialog.innerHTML=`<form>
    <h2 id="starttitel">Wer übernimmt die Aufgabe?</h2>
    <p>${text(title || 'Neue Aufgabe')}</p>
    <select name="person" aria-label="Verantwortlich" required autofocus>
      <option value="" disabled selected>Mitglied auswählen</option>
      ${teamNames().map(n=>option(n,n,'')).join('')}
    </select>
    <div class="aktionen">
      <button type="button" class="weiter">Abbrechen</button>
      <button type="submit" class="primaer" disabled>${draft?'Übernehmen':'Zuweisen und starten'}</button>
    </div>
  </form>`
  $('#seite').append(dialog)
  const form=dialog.querySelector('form'), field=form.elements.person
  styleSelection([field])
  field.onchange=()=>{form.querySelector('[type=submit]').disabled=!field.value}
  form.querySelector('.weiter').onclick=()=>dialog.close()
  dialog.onclose=()=>dialog.remove()
  form.onsubmit=e=>{
    e.preventDefault()
    if (!memberAccount(field.value)) return
    dialog.close()
    adopt(field.value)
  }
  dialog.showModal()
}

function connectTaskFields() {
  const fields=$('.eigenschaften')
  if (!fields) return
  const status=fields.querySelector('[name=status]'), person=fields.querySelector('[name=person]')
  const form=status.form, task=tasks.find(a=>a.id===id)
  let previous=status.value, who=person.value
  function apply(field) {
    previous=status.value
    who=person.value
    // In the editor, the shared selection also remains a draft until saving.
    if (field.name==='projekt') {
      const old=fields.querySelector('[name=release]')
      old.outerHTML=releaseField(field.value)
      styleSelection([fields.querySelector('[name=release]')])
      if (!form) task.release=''
    }
    if (form) return form.dispatchEvent(new Event('input'))
    task[field.name]=field.value
    task.person=who
    task.fertig=task.status==='fertig'
    const detail=$('.hilfeangabe')
    if (detail) detail.hidden=task.fertig || task.status==='abgelehnt'
    if (field===status && status.value==='abgelehnt') notice('Aufgabe abgelehnt. Du kannst den Grund als Kommentar ergänzen.')
    backUp()
    bar()
  }
  fields.onchange=({target:field})=>{
    if (field===status && status.value==='arbeit' && !memberAccount(person.value)) {
      status.value=previous
      form?.dispatchEvent(new Event('input'))
      return chooseStartPerson(form?form.elements.titel.value:task.titel,!!form,name=>{
        person.value=name
        status.value='arbeit'
        apply(status)
      })
    }
    if (field===person && !person.value && status.value==='arbeit') {
      person.value=who
      form?.dispatchEvent(new Event('input'))
      return notice('Wähle zuerst „Offen“ oder „Erledigt“, um die Zuweisung zu entfernen.')
    }
    apply(field)
  }
}
function helpFields(a) {
  const h=typeof a.hilfe==='object'?a.hilfe:a
  const to=!!a.hilfe
  const who=h.kontakt??profile().name
  const names=teamNames()
  if (who && !names.includes(who)) names.push(who)
  return `<div class="hilfewahl">
    <label class="zeile"><input type="checkbox" name="hilfe" ${to?'checked':''}> Hier wird Unterstützung gesucht</label>
    <fieldset class="hilfefelder" ${to?'':'hidden disabled'}>
      <label>Gesuchte Fähigkeiten<input name="faehigkeiten" data-grenze="120" placeholder="z. B. Design, Recherche" value="${text(h.faehigkeiten||'')}"></label>
      <label>Zeitaufwand<input name="aufwand" data-grenze="60" placeholder="z. B. 30 Minuten" value="${text(h.aufwand||'')}"></label>
      <label>Kontakt<select name="kontakt">${option('','Noch offen',who)}${names.map(n=>option(n,n,who)).join('')}</select></label>
      <label class="zeile"><input name="einstieg" type="checkbox" ${h.einstieg?'checked':''}> Für den Einstieg geeignet</label>
    </fieldset></div>`
}
function newTaskProject() {
  const p=page==='projekt'?project:page==='aufgaben' && id==='roadmap'?planProject():null
  return p?'/'+p.id:''
}
function taskEditor() {
  const old=tasks.find(a=>a.id===id)
  const source=!old && tabBar?.startsWith('aus-')?findQuestion(tabBar.slice(4)):null
  const p=old?null:findProject(tabBar)
  const filter=onboarding().split('/')
  const a=template()||old||{
    hilfe:filter[1]==='mithelfen',projekt:p?.id||source?.projekt||'',prioritaet:'normal',
    person:filter[0]==='aufgaben' && filter[1]==='meine'?profile().name:'',
    status:'offen',release:new URLSearchParams(location.search).get('release')
  }
  const target=old?withOnboarding('aufgabe/'+id):onboarding() || (p?'projekt/'+p.id+'/arbeit':source?(resolution(source)?'entscheidung/':'frage/')+source.id:'aufgaben')
  return `<form class="objekt-editor" data-editor id="aufgaben-editor" data-zurueck="${target}">
    ${titleField('Aufgabentitel',a.titel)}
    <div class="metadaten eigenschaften">${taskFields(a)}</div>
    ${posts.editor({bezeichnung:'Was möchtest du erreichen?',wert:a.inhalt})}
    ${old?.umfrage?`<p class="leise">Die Umfrage „${text(old.umfrage.titel)}“ bleibt unverändert.</p>`:''}
    ${helpFields(a)}
    ${source?`<a class="weiter ursprung" href="/os/${resolution(source)?'entscheidung':'frage'}/${source.id}">${icon('diskussion',16)}${text(source.titel)}</a>`:''}
    ${editorActions(old?'Speichern':'Aufgabe erstellen')}
  </form>`
}
function saveTask({titel: title,inhalt: content,umfrage: poll,projekt: project,release='',prioritaet: priority,status,person,hilfe: help,faehigkeiten: capabilities='',aufwand: effort='',kontakt: contact='',einstieg: onboarding}) {
  let a=tasks.find(a=>a.id===id)
  if (status==='arbeit' && !memberAccount(person) && !(person && a?.status==='arbeit' && a.person===person)) {
    return notice('Wähle für „In Arbeit“ eine verantwortliche Person aus.')
  }
  if (!a) {
    const origin=tabBar?.startsWith('aus-') && findQuestion(tabBar.slice(4))
    a={id:newId(),nummer:Math.max(0,...tasks.map(a=>a.nummer))+1,erstelltVon:profile().name,kommentare:[],frage:origin?.id}
    tasks.unshift(a)
  }
  if (poll) a.umfrage=poll
  Object.assign(a,{titel: title,inhalt: content,projekt: project,release,prioritaet: priority,status,person,fertig:status==='fertig'})
  if (help && typeof help==='boolean') {
    a.hilfe={faehigkeiten: capabilities,aufwand: effort,kontakt: contact,einstieg:!!onboarding,zeit:a.hilfe?.zeit||Date.now()}
  } else if (!help) delete a.hilfe
  return withOnboarding('aufgabe/'+a.id)
}

function newQuestion() {
  const source=page==='entwurf'?'entwurf-'+id+'-'+tabBar:
    page==='projekt'?(tabBar==='ansicht'?'ansicht':project.id):id
  navigate(fromList('frage/neu'+topicPath(source==='erstellt'?'':source)))
}
function questionSource() {
  const draft=/^entwurf-([012])-([0-3])$/.exec(tabBar)
  const reference=draft?draft[1]+'/'+draft[2]:''
  const view=tabBar==='ansicht'
  const topic=reference?'agenten':view?'werkstatt':findProject(tabBar)?.id || (['allgemein','vorstellungen'].includes(tabBar)?tabBar:'')
  const back=onboarding() || (reference?'entwurf/'+reference:view?'projekt/werkstatt/ansicht':'fragen'+topicPath(topic))
  return {bezug: reference,ansicht: view,thema: topic,zurueck: back}
}
function discussionMail(project) {
  const circle=project && project!=='allgemein'?'Projektteam und Projektleitung':'Andere Mitglieder'
  if (!profile().staging || (profile().testbetrieb && !profile().terminversand)) return 'Kein E-Mail-Versand in dieser Vorschau.'
  return circle+' erhalten je nach Einstellung eine E-Mail mit Textauszug.'+
    (profile().terminTestpost?' Nur im lokalen Testpostfach.':'')
}
function questionEditor() {
  const {bezug: reference,thema: topic,zurueck: back}=questionSource()
  const central=!question && topic!=='vorstellungen' && new URLSearchParams(location.search).has('abstimmung')
  const f=template() || question || {projekt:topic,bezug:true,mitUmfrage:central,zentral: central}
  const introduction=question?question.vorstellung:topic==='vorstellungen'
  const [g,t]=reference.split('/')
  return `<form class="objekt-editor" data-editor id="fragen-editor" data-zurueck="${question?withOnboarding('frage/'+question.id):back}">
    ${titleField(introduction?'Titel deiner Vorstellung':central?'Worüber möchtest du abstimmen?':'Was möchtest du klären?',f.titel??(introduction?'Hallo, ich bin '+profile().name:''))}
    <div class="metadaten eigenschaften">
      ${introduction?'<span>Vorstellungen · Für alle Mitglieder sichtbar</span>':question?projectName(question.projekt):property('projekt','Projekt',option('','Allgemein',f.projekt)+projectOptions(f.projekt))}
      ${introduction || question || central?'':polls.schalter(f)}
      ${reference?`<label class="zeile" ${f.projekt!=='agenten'?'hidden':''}><input type="checkbox" name="bezug" ${f.bezug?'checked':''}> Mit Entwurf „${examples[g][t][0]}“ verbinden</label>`:''}
    </div>
    ${introduction?`<section id="vorstellungsfragen">
      <h2>Schön, dass du dabei bist!</h2>
      <p>Wir wollen eine Demokratie gestalten, in der alle mitreden und mitentscheiden können. Erzähl uns, was dich zu MITTE führt. Such dir gern eine Frage aus, die dich besonders bewegt.</p>
      <ul>
        <li>Was würdest du in unserer Gesellschaft gern verändern?</li>
        <li>Wo könnten KI und Robotik uns im Alltag entlasten und mehr Zeit füreinander schaffen?</li>
        <li>Was möchtest du einbringen, damit wir als Gemeinschaft wachsen und MITTE langfristig etwas bewegt?</li>
      </ul>
    </section>`:''}
    ${posts.editor({name:'grund',wert:f.grund,...introduction
      ?{bezeichnung:'Deine Vorstellung …',pflicht:true,beschreibung:'vorstellungsfragen'}
      :{bezeichnung:'Hintergrund der Frage (optional)'}})}
    ${introduction || question?'':polls.editor(f,false,central)}
    ${introduction || question?'':'<small class="leise" data-diskussionspost role="status"></small>'}
    ${question?'':`<small class="bothinweis" role="status">${text(shared.botNotice((f.titel??'')+'\n'+(f.grund??''),[],true))}</small>`}
    <div class="entwurfsfehler" role="alert" hidden></div>
    <div class="aktionen">
      <input type="file" accept=".json,application/json" hidden aria-label="Gesicherten Entwurf auswählen" data-entwurf>
      <button type="button" class="weiter" data-oeffnen>Entwurf öffnen</button>
      <button type="button" class="weiter" data-sichern hidden>Entwurf sichern</button>
      ${buttonElement('verwerfen','Abbrechen','','weiter')}
      <button type="submit" class="primaer"><span>${question?'Änderungen speichern':introduction?'Vorstellung teilen':central?'Abstimmung starten':'Frage stellen'}</span> ${icon('pfeil',15)}</button>
    </div>
  </form>`
}
function connectQuestion(form,draft) {
  const mails=form.querySelector('[data-diskussionspost]')
  function showRecipient() {
    if (!mails) return
    mails.textContent=discussionMail(form.elements.projekt.value)
  }
  showRecipient()
  if (!question) form.addEventListener('input',()=>shared.showBotNotice(form,form.elements.titel.value+'\n'+form.elements.grund.value))
  form.elements.projekt?.addEventListener('change',showRecipient)
  const selection=form.querySelector('[data-entwurf]')
  const old=question
  form.querySelector('[data-oeffnen]').onclick=()=>selection.click()
  selection.onchange=async()=>{
    const file=selection.files[0]
    selection.value=''
    if (!file || form.inert) return
    if (draft.inhalt) return notice('Sichere oder verwirf zuerst den aktuellen Entwurf.')
    form.inert=true
    try {
      if (file.size>40*1024*1024) throw new Error()
      const {aenderungen: changes,bilder: images}=JSON.parse(await file.text())
      const parts=changes.filter(e=>e.bereich==='fragen')
      if (parts.length!==1) throw new Error()
      const {wert: value,fassung: revision,basis: base}=parts[0]
      const poll=value.umfrageEntwurf
      if (value.umfrage || (poll && (old || value.vorstellung || !polls.matchingDraft(poll)))) throw new Error()
      if (old?value.id!==old.id || !revision:revision!==0 || findQuestion(value.id)) throw new Error()
      if (old && base!==draft.stand) return notice('Der Startbeitrag hat sich geändert. Vergleiche die Sicherung mit dem aktuellen Beitrag.')
      if (typeof value.titel!=='string' || value.titel.length>160 || typeof value.grund!=='string' || value.grund.length>100000 ||
          !!value.vorstellung!==!!(old?.vorstellung || tabBar==='vorstellungen')) throw new Error()
      if (!old && value.projekt && !findProject(value.projekt)) throw new Error()
      const reason=await posts.loadDraft(value.grund,images,old?.grund,form)
      if (!form.isConnected) return
      if (!old && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(value.id)) draft.frageId=value.id
      form.elements.titel.value=value.titel
      if (form.elements.projekt) form.elements.projekt.value=value.projekt||''
      showRecipient()
      if (poll) polls.wiederherstellen(form,poll)
      form.elements.grund.value=reason
      form.elements.grund.dispatchEvent(new Event('input',{bubbles:true}))
      notice('Entwurf geöffnet. Prüfe ihn vor dem Absenden.')
    } catch { notice('Wähle die JSON-Sicherung eines passenden Diskussionsentwurfs.') }
    finally { form.inert=false }
  }
  form.querySelector('[data-sichern]').onclick=async()=>{
    if (form.querySelector('.schreibfeld[aria-busy=true]')) return notice('Die Dateien werden noch eingefügt. Bitte warte kurz.')
    const {titel: title,grund: reason,projekt: project}=draft.inhalt
    const value={id:draft.frageId,titel: title,grund: reason,projekt:old?.projekt??project,vorstellung:old?.vorstellung || tabBar==='vorstellungen'}
    if (draft.inhalt.mitUmfrage) {
      const {antworten: replies,mehrfach: multiple,ohneNamen: withoutNames,zentral: central,frist: deadline}=draft.inhalt
      value.umfrageEntwurf={antworten: replies,mehrfach: multiple,ohneNamen: withoutNames,zentral: central,frist: deadline}
    }
    const revision=old?(revisions['fragen/'+old.id]??version):0
    try {
      const images=await Promise.all(posts.imagePackage(reason))
      saveBackup({aenderungen:[{bereich:'fragen',wert: value,fassung: revision,basis:old?draft.stand:undefined}],bilder: images})
    } catch { notice('Die Sicherung ist fehlgeschlagen. Lass den Entwurf geöffnet und versuche es erneut.') }
  }
  editorStatus(form,draft)
}
function editorStatus(form,draft) {
  const error=form.querySelector('.entwurfsfehler')
  error.hidden=!draft.fehler
  error.textContent=draft.fehler||''
  if (form.id==='fragen-editor') {
    form.querySelector('[data-oeffnen]').hidden=!!draft.inhalt
    form.querySelector('[data-sichern]').hidden=!draft.inhalt
  }
  form.inert=!!draft.sendet
  form.ariaBusy=String(form.inert)
  const title=form.querySelector('[type=submit] span')
  title.dataset.titel??=title.textContent
  const label=form.inert?'Wird gespeichert …':title.dataset.titel
  if (title.textContent!==label) title.textContent=label
}
async function saveQuestion(input,form,key,draft) {
  const {titel: title,grund: reason,projekt: project,bezug: reference}=input
  const old=question
  if (old && (isCompleted(old) || !startEditable(old))) return notice('Diese Diskussion kann nicht mehr geändert werden.')
  if (old && title===old.titel && reason===old.grund) return discard()
  const source=questionSource()
  // Use the same ID even if only the response to the save was lost.
  const saved=!old && findQuestion(draft.frageId)
  const poll=!old && input.mitUmfrage?polls.vorgabe(input):undefined
  if (input.mitUmfrage && !poll) return
  if (saved) {
    if (saved.person!==profile().name || saved.titel!==title || saved.grund!==reason || saved.projekt!==(project??'') ||
        !polls.samePreset(saved.umfrage,poll))
      return notice('Die Diskussion wurde bereits mit anderem Inhalt gespeichert. Sichere deinen Entwurf und prüfe den Beitrag.')
    posts.bestaetigen(draft.bilder)
    objectDrafts.delete(key)
    return replacePage(withOnboarding('frage/'+saved.id))
  }
  const f=old?{...old,titel: title,grund: reason,bearbeitet:true}:{id:draft.frageId,titel: title,grund: reason,projekt: project,entwurf:reference && project==='agenten'?source.bezug:'',
    person:profile().name,zeit:Date.now(),beitraege:[],verlauf:[]}
  if (source.thema==='vorstellungen') { f.vorstellung=true; f.projekt='' }
  if (poll) f.umfrage=poll
  if (source.ansicht && project==='werkstatt') f.ansicht=true
  const target=withOnboarding('frage/'+f.id+(!old && toTopic(source.thema)(f)?topicPath(source.thema):''))
  return saveDraft({bereich:'fragen',wert:f,alt: old,ziel: target},form,key,draft)
}
async function saveDraft({bereich: area,wert: value,alt: old,ziel: target},form,key,draft) {
  draft.sendet=true
  draft.fehler=''
  editorStatus(form,draft)
  draft.fehler=await transferEntry(area,value,old)
  draft.sendet=false
  if (!draft.fehler) {
    posts.bestaetigen(draft.bilder)
    objectDrafts.delete(key)
  }
  if (draftKey()!==key) return
  if (!draft.fehler) return replacePage(target)
  const current=$('form[data-editor]')
  if (current) {
    editorStatus(current,draft)
    current.querySelector('.entwurfsfehler').scrollIntoView({block:'nearest'})
  }
}
function decisionEditor() {
  const b=resolution(question)
  const f=template() || {person:profile().name}
  const target=withOnboarding((b?'entscheidung/':'frage/')+question.id)
  return `<form class="objekt-editor" data-editor id="entscheidung-editor" data-zurueck="${target}">
    ${header(b?'Frage wieder öffnen':'Entscheidung festhalten')}
    <p>${text(question.titel)}</p>
    ${b?'<p>Die bisherige Entscheidung bleibt im Verlauf sichtbar.</p>':
    `<label>Was wurde entschieden?<textarea name="ergebnis" rows="2" required data-grenze="500">${text(f.ergebnis||'')}</textarea></label>
    <div class="editorfeld"><span aria-hidden="true">Warum? Welche Einwände bleiben?</span>
      ${posts.editor({name:'grund',bezeichnung:'Warum? Welche Einwände bleiben?',platzhalter:'',wert:f.grund,pflicht:true})}</div>
    <label>Entschieden von<input name="person" required data-grenze="100" value="${text(f.person)}"></label>`}
    ${editorActions(b?'Wieder öffnen':'Festhalten')}
  </form>`
}
function prepareResolution({person,grund: reason,ergebnis: result}) {
  if (!profile().verwaltung) return
  const b=resolution(question)
  const time=Date.now()
  const step=b?{zeit: time,person:profile().name}:{zeit: time,person,grund: reason,ergebnis: result}
  const value={...question,zeit: time,verlauf:[...question.verlauf,step]}
  return {bereich:'fragen',wert: value,alt:question,ziel:(b?'frage/':'entscheidung/')+question.id}
}
