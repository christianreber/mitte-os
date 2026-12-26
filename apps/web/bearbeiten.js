// Ein Entwurf gehört zum Profil und zur Seite, bis die Person ihn bestätigt oder verwirft.
const objektEntwuerfe = new Map()
const entwurfSchluessel = () => JSON.stringify([profil().name,weg()+location.search])
const vorlage = () => objektEntwuerfe.get(entwurfSchluessel())?.inhalt
const titelFeld = (titel,wert='',laenge=160) =>
  `<input class="objekttitel" name="titel" aria-label="${titel}" placeholder="${titel}" required data-grenze="${laenge}" autocomplete="off" value="${text(wert)}">`
const editorAktionen = titel => `<div class="aktionen">
  ${knopf('verwerfen','Abbrechen','','weiter')}
  <button type="submit" class="primaer">${titel} ${icon('pfeil',15)}</button>
</div>`
const editorText = (name,bezeichnung,inhalt='',pflicht=false,beschreibung='') =>
  beitraege.feld(`<textarea name="${name}" aria-label="${bezeichnung}" placeholder="${bezeichnung}" ${beschreibung?'aria-describedby="'+beschreibung+'"':''} rows="5" ${pflicht?'required':''}>${text(inhalt)}</textarea>`)
let groessenbeobachter
function editorStart() {
  groessenbeobachter?.disconnect()
  const form=$('form[data-editor]')
  if (!form) return
  if (seite==='frage') umfragen.verbinden(form)
  if (seite==='projekt') projektEingabe(form)
  if (form.elements.hilfe) {
    const schalter=form.elements.hilfe
    schalter.onchange=()=>{
      const felder=form.querySelector('.hilfefelder')
      felder.disabled=felder.hidden=!schalter.checked
      form.dispatchEvent(new Event('input'))
    }
  }
  const key=entwurfSchluessel()
  const aufgabe=aufgaben.find(a=>a.id===id)
  const quelle=()=>seite==='aufgabe'?aufgabe:seite==='beschluss'?frage?.verlauf:seite==='projekt'?findeProjekt(id):null
  const stand=objektEntwuerfe.get(key)?.stand ?? JSON.stringify(quelle())
  function werte() {
    const daten=Object.fromEntries(new FormData(form))
    // Deaktivierte Felder fehlen sonst in den Formulardaten und im Entwurf.
    for (const feld of form.querySelectorAll('select:disabled')) daten[feld.name]=feld.value
    if (seite==='frage') umfragen.entwurf(form,daten)
    if (form.elements.hilfe) daten.hilfe=form.elements.hilfe.checked
    if (form.elements.bezug) daten.bezug=form.elements.bezug.checked
    return daten
  }
  form.oninput=()=>objektEntwuerfe.set(key,{stand,inhalt:werte()})
  form.onkeydown=e=>{
    if (e.isComposing) return
    if (e.key==='Enter' && e.target.name==='titel' && !(e.metaKey||e.ctrlKey)) {
      e.preventDefault()
      const feld=seite==='projekt'?form.elements.ziel:form.querySelector('textarea')
      feld.focus()
    } else if ((e.ctrlKey||e.metaKey) && (e.key==='Enter'||e.key.toLowerCase()==='s')) {
      e.preventDefault()
      form.requestSubmit()
    }
  }
  form.onsubmit=e=>{
    e.preventDefault()
    if (stand!==JSON.stringify(quelle())) return hinweis('Der Inhalt hat sich inzwischen geändert. Prüfe die aktuelle Fassung, bevor du speicherst.')
    for (const feld of form.querySelectorAll('[required]')) {
      if (!feld.value.trim()) {
        feld.focus()
        return hinweis('Bitte fülle das Feld aus.')
      }
    }
    if (!umfrageanhaenge.pruefen(form)) return
    const inhalt=werte()
    const umfrage=umfrageanhaenge.holen(form)
    if (umfrage) inhalt.umfrage=umfrage
    for (const key of Object.keys(inhalt)) if (typeof inhalt[key]==='string' && key!=='ziel') inhalt[key]=['inhalt','grund'].includes(key)?inhalt[key].trimEnd():inhalt[key].trim()
    const ziel=({feedback:speichereTicket,aufgabe:speichereAufgabe,frage:speichereFrage,projekt:speichereProjekt,beschluss:speichereBeschluss})[seite](inhalt)
    if (!ziel) return
    sichern()
    umfrageanhaenge.entfernen(form)
    objektEntwuerfe.delete(key)
    ersetzeSeite(ziel)
  }
  if ([document.body,hauptteil].includes(document.activeElement)) {
    form.querySelector('.objekttitel,textarea,button[type=submit]')?.focus({preventScroll:true})
  }
}
function verwerfen() {
  const zurueck=$('form[data-editor]')?.dataset.zurueck
  if (!zurueck) return
  if (seite==='feedback') beitraege.ticketLeeren(true)
  umfrageanhaenge.entfernen($('form[data-editor]'))
  objektEntwuerfe.delete(entwurfSchluessel())
  ersetzeSeite(zurueck)
}

function projektRueckweg(kennung) {
  const quelle=einstieg()
  return quelle.startsWith('projekt/'+kennung+'/')?quelle:mitEinstieg('projekt/'+kennung)
}

function projektstatusVerbinden(form) {
  const {team,person,phase}=form.elements
  const hilfe=form.querySelector('#status-hinweis')
  const alt=findeProjekt(id)
  let auswahl=phase.value
  function pruefen() {
    const mitTeam=!!team.value
    const mitPerson=teamnamen().includes(person.value)
    phase.disabled=!mitTeam || !mitPerson
    hilfe.hidden=!phase.disabled
    if (!phase.disabled) {
      phase.value=auswahl
      phase.removeAttribute('aria-describedby')
      return
    }
    const unveraendert=alt && alt.team===team.value && alt.person===person.value
    phase.value=String(unveraendert?alt.phase:geplant)
    const fehlt=!mitTeam && !mitPerson?'ein Team und eine verantwortliche Person':!mitTeam?'ein Team':'eine verantwortliche Person'
    hilfe.textContent=alt && alt.phase!==geplant && !unveraendert
      ? 'Ohne vollständige Zuordnung wird das Projekt beim Speichern auf „Geplant“ zurückgesetzt.'
      : 'Wähle noch '+fehlt+', um den Status zu ändern.'
    phase.setAttribute('aria-describedby',hilfe.id)
  }
  for (const feld of [team,person]) {
    feld.addEventListener('input',pruefen)
    feld.addEventListener('change',pruefen)
  }
  phase.addEventListener('change',()=>{auswahl=phase.value})
  pruefen()
}

function projektEingabe(form) {
  projektstatusVerbinden(form)

  // Ältere Browser brauchen eine Höhenberechnung beim Schreiben und beim Wechsel der Breite.
  if (CSS.supports('field-sizing','content')) return
  const breiten=new Map()
  function anpassen(feld) {
    feld.style.height='auto'
    feld.style.height=feld.scrollHeight+(feld.offsetHeight-feld.clientHeight)+'px'
  }
  groessenbeobachter=new ResizeObserver(eintraege=>{
    for (const {target:feld,contentRect} of eintraege) {
      if (breiten.get(feld)===contentRect.width) continue
      breiten.set(feld,contentRect.width)
      // Die neue Höhe erst nach der laufenden Größenmessung setzen.
      requestAnimationFrame(()=>{if (feld.isConnected) anpassen(feld)})
    }
  })
  for (const feld of [form.elements.titel,form.elements.ziel]) {
    feld.addEventListener('input',()=>anpassen(feld))
    groessenbeobachter.observe(feld)
    anpassen(feld)
  }
}

function projektEditor() {
  const alt=findeProjekt(id)
  const p=vorlage() || alt || {phase:geplant,team:'',person:''}
  const motiv=projektmotiv(p)
  const teams=daten.teams.filter(t=>profil().verwaltung || t.mitglieder.includes(profil().name) || alt?.team===t.id)
  const herkunft=alt?null:findeFrage(reiter)
  const ziel=alt?projektRueckweg(id):einstieg() || (herkunft?'entscheidung/'+herkunft.id:'projekte')
  return `<form class="objekt-editor" data-editor id="projekt-editor" data-zurueck="${ziel}">
    <div class="projekttitel">
      <select class="symbolwahl" name="symbol" aria-label="Projektsymbol" title="Projektsymbol auswählen">
        ${[...projektsymbole].map(([wert,name])=>option(wert,name,motiv)).join('')}
      </select>
      <textarea class="objekttitel" rows="1" name="titel" aria-label="Projektname" placeholder="Projektname" required data-grenze="60" autocomplete="off">${text(p.titel||'')}</textarea>
    </div>
    <div class="metadaten eigenschaften">
      <label>Team<select name="team" ${alt?.team && !profil().verwaltung?'disabled':''}>
        ${option('','Noch offen',p.team)}${teams.map(t=>option(t.id,t.name,p.team)).join('')}
      </select></label>
      ${zustaendig(p.person)}
      <label>Status<select name="phase">${[geplant,0,1,2,3].map(i=>option(i,phasentitel[i],Number(p.phase))).join('')}</select></label>
    </div>
    <p id="status-hinweis" role="status" hidden></p>
    <textarea name="ziel" aria-label="Projektbeschreibung" placeholder="Beschreibe dein Projekt und seine Ziele …" rows="8">
${text(p.ziel||'')}</textarea>
    ${herkunft?`<a class="weiter" href="/os/entscheidung/${herkunft.id}">${icon('entscheidung',16)}${text(herkunft.titel)}</a>`:''}
    ${editorAktionen(alt?'Speichern':'Projekt erstellen')}
  </form>`
}
function speichereProjekt(inhalt) {
  const alt=findeProjekt(id)
  const unveraendert=alt && alt.team===inhalt.team && alt.person===inhalt.person && alt.phase===Number(inhalt.phase)
  if (!unveraendert && Number(inhalt.phase)!==geplant && (!teamVon(inhalt) || !teamnamen().includes(inhalt.person))) {
    return hinweis('Wähle ein Team und eine verantwortliche Person oder behalte „Geplant“ bei.')
  }
  const p=alt || {id:neuId(),frage:findeFrage(reiter)?.id}
  Object.assign(p,{titel:inhalt.titel,ziel:inhalt.ziel,symbol:inhalt.symbol,phase:Number(inhalt.phase),person:inhalt.person,team:inhalt.team})
  if (!alt) {
    projekte.unshift(p)
    profil().eigeneProjekte?.push(p.id)
  }
  return projektRueckweg(p.id)
}

const eigenschaft = (name,titel,optionen) =>
  `<select name="${name}" aria-label="${titel}">${optionen}</select>`
function aufgabenFelder(a) {
  const auswahl = (name,liste) => Object.entries(liste).map(([k,t])=>option(k,t,a[name])).join('')
  const bisher=a.person && !mitgliedskonto(a.person)?option(a.person,a.person+' (inaktiv)',a.person):''
  return eigenschaft('status','Status',auswahl('status',aufgabenStatus))+
    eigenschaft('prioritaet','Priorität',auswahl('prioritaet',prioritaeten))+
    eigenschaft('person','Verantwortlich',option('','Nicht zugewiesen',a.person)+bisher+teamnamen().map(n=>option(n,n,a.person)).join(''))+
    eigenschaft('projekt','Projekt',option('','Ohne Projekt',a.projekt)+projektOptionen(a.projekt))+
    releaseFeld(a.projekt,a.release)
}
function startpersonWaehlen(titel,entwurf,uebernehmen) {
  const dialog=document.createElement('dialog')
  dialog.id='aufgabenstart'
  dialog.setAttribute('aria-labelledby','starttitel')
  dialog.innerHTML=`<form>
    <h2 id="starttitel">Wer übernimmt die Aufgabe?</h2>
    <p>${text(titel || 'Neue Aufgabe')}</p>
    <select name="person" aria-label="Verantwortlich" required autofocus>
      <option value="" disabled selected>Mitglied auswählen</option>
      ${teamnamen().map(n=>option(n,n,'')).join('')}
    </select>
    <div class="aktionen">
      <button type="button" class="weiter">Abbrechen</button>
      <button type="submit" class="primaer" disabled>${entwurf?'Übernehmen':'Zuweisen und starten'}</button>
    </div>
  </form>`
  $('#seite').append(dialog)
  const form=dialog.querySelector('form'), feld=form.elements.person
  auswahlGestalten([feld])
  feld.onchange=()=>{form.querySelector('[type=submit]').disabled=!feld.value}
  form.querySelector('.weiter').onclick=()=>dialog.close()
  dialog.onclose=()=>dialog.remove()
  form.onsubmit=e=>{
    e.preventDefault()
    if (!mitgliedskonto(feld.value)) return
    dialog.close()
    uebernehmen(feld.value)
  }
  dialog.showModal()
}

function aufgabenFelderVerbinden() {
  const felder=$('.eigenschaften')
  if (!felder) return
  const status=felder.querySelector('[name=status]'), person=felder.querySelector('[name=person]')
  const form=status.form, aufgabe=aufgaben.find(a=>a.id===id)
  let bisher=status.value, wer=person.value
  function anwenden(feld) {
    bisher=status.value
    wer=person.value
    // Im Editor bleibt auch die gemeinsame Auswahl bis zum Speichern ein Entwurf.
    if (feld.name==='projekt') {
      const alt=felder.querySelector('[name=release]')
      alt.outerHTML=releaseFeld(feld.value)
      auswahlGestalten([felder.querySelector('[name=release]')])
      if (!form) aufgabe.release=''
    }
    if (form) return form.dispatchEvent(new Event('input'))
    aufgabe[feld.name]=feld.value
    aufgabe.person=wer
    aufgabe.fertig=aufgabe.status==='fertig'
    const angabe=$('.hilfeangabe')
    if (angabe) angabe.hidden=aufgabe.fertig || aufgabe.status==='abgelehnt'
    if (feld===status && status.value==='abgelehnt') hinweis('Aufgabe abgelehnt. Du kannst den Grund als Kommentar ergänzen.')
    sichern()
    leiste()
  }
  felder.onchange=({target:feld})=>{
    if (feld===status && status.value==='arbeit' && !mitgliedskonto(person.value)) {
      status.value=bisher
      form?.dispatchEvent(new Event('input'))
      return startpersonWaehlen(form?form.elements.titel.value:aufgabe.titel,!!form,name=>{
        person.value=name
        status.value='arbeit'
        anwenden(status)
      })
    }
    if (feld===person && !person.value && status.value==='arbeit') {
      person.value=wer
      form?.dispatchEvent(new Event('input'))
      return hinweis('Wähle zuerst „Offen“ oder „Erledigt“, um die Zuweisung zu entfernen.')
    }
    anwenden(feld)
  }
}
function hilfeFelder(a) {
  const h=typeof a.hilfe==='object'?a.hilfe:a
  const an=!!a.hilfe
  const wer=h.kontakt??profil().name
  const namen=teamnamen()
  if (wer && !namen.includes(wer)) namen.push(wer)
  return `<div class="hilfewahl">
    <label class="zeile"><input type="checkbox" name="hilfe" ${an?'checked':''}> Hier wird Unterstützung gesucht</label>
    <fieldset class="hilfefelder" ${an?'':'hidden disabled'}>
      <label>Gesuchte Fähigkeiten<input name="faehigkeiten" data-grenze="120" placeholder="z. B. Design, Recherche" value="${text(h.faehigkeiten||'')}"></label>
      <label>Zeitaufwand<input name="aufwand" data-grenze="60" placeholder="z. B. 30 Minuten" value="${text(h.aufwand||'')}"></label>
      <label>Kontakt<select name="kontakt">${option('','Noch offen',wer)}${namen.map(n=>option(n,n,wer)).join('')}</select></label>
      <label class="zeile"><input name="einstieg" type="checkbox" ${h.einstieg?'checked':''}> Für den Einstieg geeignet</label>
    </fieldset></div>`
}
function neueAufgabeProjekt() {
  const p=seite==='projekt'?projekt:seite==='aufgaben' && id==='roadmap'?planProjekt():null
  return p?'/'+p.id:''
}
function aufgabenEditor() {
  const alt=aufgaben.find(a=>a.id===id)
  const quelle=!alt && reiter?.startsWith('aus-')?findeFrage(reiter.slice(4)):null
  const p=alt?null:findeProjekt(reiter)
  const filter=einstieg().split('/')
  const a=vorlage()||alt||{
    hilfe:filter[1]==='mithelfen',projekt:p?.id||quelle?.projekt||'',prioritaet:'normal',
    person:filter[0]==='aufgaben' && filter[1]==='meine'?profil().name:'',
    status:'offen',release:new URLSearchParams(location.search).get('release')
  }
  const ziel=alt?mitEinstieg('aufgabe/'+id):einstieg() || (p?'projekt/'+p.id+'/arbeit':quelle?(beschluss(quelle)?'entscheidung/':'frage/')+quelle.id:'aufgaben')
  return `<form class="objekt-editor" data-editor id="aufgaben-editor" data-zurueck="${ziel}">
    ${titelFeld('Aufgabentitel',a.titel)}
    <div class="metadaten eigenschaften">${aufgabenFelder(a)}</div>
    ${editorText('inhalt','Was möchtest du erreichen?',a.inhalt)}
    ${alt?.umfrage?`<p class="leise">Die Umfrage „${text(alt.umfrage.titel)}“ bleibt unverändert.</p>`:''}
    ${hilfeFelder(a)}
    ${quelle?`<a class="weiter ursprung" href="/os/${beschluss(quelle)?'entscheidung':'frage'}/${quelle.id}">${icon('diskussion',16)}${text(quelle.titel)}</a>`:''}
    ${editorAktionen(alt?'Speichern':'Aufgabe erstellen')}
  </form>`
}
function speichereAufgabe({titel,inhalt,umfrage,projekt,release='',prioritaet,status,person,hilfe,faehigkeiten='',aufwand='',kontakt='',einstieg}) {
  let a=aufgaben.find(a=>a.id===id)
  if (status==='arbeit' && !mitgliedskonto(person) && !(person && a?.status==='arbeit' && a.person===person)) {
    return hinweis('Wähle für „In Arbeit“ eine verantwortliche Person aus.')
  }
  if (!a) {
    const ursprung=reiter?.startsWith('aus-') && findeFrage(reiter.slice(4))
    a={id:neuId(),nummer:Math.max(0,...aufgaben.map(a=>a.nummer))+1,erstelltVon:profil().name,kommentare:[],frage:ursprung?.id}
    aufgaben.unshift(a)
  }
  if (umfrage) a.umfrage=umfrage
  Object.assign(a,{titel,inhalt,projekt,release,prioritaet,status,person,fertig:status==='fertig'})
  if (hilfe && typeof hilfe==='boolean') {
    a.hilfe={faehigkeiten,aufwand,kontakt,einstieg:!!einstieg,zeit:a.hilfe?.zeit||Date.now()}
  } else if (!hilfe) delete a.hilfe
  return mitEinstieg('aufgabe/'+a.id)
}

function neueFrage() {
  const quelle=seite==='entwurf'?'entwurf-'+id+'-'+reiter:
    seite==='projekt'?(reiter==='ansicht'?'ansicht':projekt.id):id
  navigieren(ausListe('frage/neu'+themenpfad(quelle)))
}
function frageQuelle() {
  const entwurf=/^entwurf-([012])-([0-3])$/.exec(reiter)
  const bezug=entwurf?entwurf[1]+'/'+entwurf[2]:''
  const ansicht=reiter==='ansicht'
  const thema=bezug?'agenten':ansicht?'werkstatt':findeProjekt(reiter)?.id || (['allgemein','vorstellungen'].includes(reiter)?reiter:'')
  const zurueck=einstieg() || (bezug?'entwurf/'+bezug:ansicht?'projekt/werkstatt/ansicht':'fragen'+themenpfad(thema))
  return {bezug,ansicht,thema,zurueck}
}
function fragenEditor() {
  const {bezug,thema,zurueck}=frageQuelle()
  const zentral=thema!=='vorstellungen' && new URLSearchParams(location.search).has('abstimmung')
  const f=vorlage() || {projekt:thema,bezug:true,mitUmfrage:zentral,zentral}
  const vorstellung=thema==='vorstellungen'
  const [g,t]=bezug.split('/')
  return `<form class="objekt-editor" data-editor id="fragen-editor" data-zurueck="${zurueck}">
    ${titelFeld(vorstellung?'Titel deiner Vorstellung':zentral?'Worüber möchtest du abstimmen?':'Was möchtest du klären?',f.titel??(vorstellung?'Hallo, ich bin '+profil().name:''))}
    <div class="metadaten eigenschaften">
      ${vorstellung?'<span>Vorstellungen · Für alle Mitglieder sichtbar</span>':eigenschaft('projekt','Projekt',option('','Allgemein',f.projekt)+projektOptionen(f.projekt))}
      ${vorstellung || zentral?'':umfragen.schalter(f)}
      ${bezug?`<label class="zeile" ${f.projekt!=='agenten'?'hidden':''}><input type="checkbox" name="bezug" ${f.bezug?'checked':''}> Mit Entwurf „${beispiele[g][t][0]}“ verbinden</label>`:''}
    </div>
    ${vorstellung?`<section id="vorstellungsfragen">
      <h2>Schön, dass du dabei bist!</h2>
      <p>Wir wollen eine Demokratie gestalten, in der alle mitreden und mitentscheiden können. Erzähl uns, was dich zu MITTE führt. Such dir gern eine Frage aus, die dich besonders bewegt.</p>
      <ul>
        <li>Was würdest du in unserer Gesellschaft gern verändern?</li>
        <li>Wo könnten KI und Robotik uns im Alltag entlasten und mehr Zeit füreinander schaffen?</li>
        <li>Was möchtest du einbringen, damit wir als Gemeinschaft wachsen und MITTE langfristig etwas bewegt?</li>
      </ul>
    </section>`:''}
    ${vorstellung?editorText('grund','Deine Vorstellung …',f.grund,true,'vorstellungsfragen'):editorText('grund','Hintergrund der Frage (optional)',f.grund)}
    ${vorstellung?'':umfragen.editor(f,false,zentral)}
    ${editorAktionen(vorstellung?'Vorstellung teilen':zentral?'Abstimmung starten':'Frage stellen')}
  </form>`
}
function speichereFrage(eingabe) {
  const {titel,grund,projekt,bezug}=eingabe
  const quelle=frageQuelle()
  const f={id:neuId(),titel,grund,projekt,entwurf:bezug && projekt==='agenten'?quelle.bezug:'',
    person:profil().name,zeit:Date.now(),beitraege:[],verlauf:[]}
  if (quelle.thema==='vorstellungen') { f.vorstellung=true; f.projekt='' }
  if (eingabe.mitUmfrage && !f.vorstellung) {
    f.umfrage=umfragen.vorgabe(eingabe)
    if (!f.umfrage) return
  }
  if (quelle.ansicht && projekt==='werkstatt') f.ansicht=true
  fragen.unshift(f)
  return mitEinstieg('frage/'+f.id+(zumThema(quelle.thema)(f)?themenpfad(quelle.thema):''))
}
function entscheidungsEditor() {
  const b=beschluss(frage)
  const f=vorlage() || {person:profil().name}
  const ziel=mitEinstieg((b?'entscheidung/':'frage/')+frage.id)
  return `<form class="objekt-editor" data-editor id="entscheidung-editor" data-zurueck="${ziel}">
    ${kopf(b?'Frage wieder öffnen':'Entscheidung festhalten')}
    <p>${text(frage.titel)}</p>
    ${b?'<p>Die bisherige Entscheidung bleibt im Verlauf sichtbar.</p>':
    `<label>Was wurde entschieden?<textarea name="ergebnis" rows="2" required data-grenze="500">${text(f.ergebnis||'')}</textarea></label>
    <label>Warum? Welche Einwände bleiben?<textarea name="grund" rows="5" data-grenze="100000" required>${text(f.grund||'')}</textarea></label>
    <label>Entschieden von<input name="person" required data-grenze="100" value="${text(f.person)}"></label>`}
    ${editorAktionen(b?'Wieder öffnen':'Festhalten')}
  </form>`
}
function speichereBeschluss({person,grund,ergebnis}) {
  if (!profil().verwaltung) return
  const b=beschluss(frage)
  frage.zeit=Date.now()
  frage.verlauf.push(b?{zeit:frage.zeit,person:profil().name}:{zeit:frage.zeit,person,grund,ergebnis})
  return (b?'frage/':'entscheidung/')+frage.id
}
