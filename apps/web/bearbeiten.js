// Ein Entwurf gehört zum Profil und zur Seite, bis die Person ihn bestätigt oder verwirft.
const objektEntwuerfe = new Map()
const entwurfSchluessel = () => JSON.stringify([profil().name,weg()+location.search])
const vorlage = () => objektEntwuerfe.get(entwurfSchluessel())?.inhalt
const titelFeld = (titel,wert='',laenge=160) =>
  `<input class="objekttitel" name="titel" aria-label="${titel}" placeholder="${titel}" required data-grenze="${laenge}" autocomplete="off" value="${text(wert)}">`
const editorAktionen = titel => `<div class="entwurfsfehler" role="alert" hidden></div>
<div class="aktionen">
  ${knopf('verwerfen','Abbrechen','','weiter')}
  <button type="submit" class="primaer"><span>${titel}</span> ${icon('pfeil',15)}</button>
</div>`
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
  const quelle=()=>seite==='aufgabe'?aufgabe:seite==='beschluss'?frage?.verlauf:seite==='projekt'?findeProjekt(id):
    seite==='frage' && frage?[frage.titel,frage.grund]:null
  const stand=objektEntwuerfe.get(key)?.stand ?? JSON.stringify(quelle())
  function werte() {
    const daten=Object.fromEntries(new FormData(form))
    // Deaktivierte Felder fehlen sonst in den Formulardaten und im Entwurf.
    for (const feld of form.querySelectorAll('select[name]:disabled')) daten[feld.name]=feld.value
    if (seite==='frage') umfragen.entwurf(form,daten)
    if (form.elements.hilfe) daten.hilfe=form.elements.hilfe.checked
    if (form.elements.bezug) daten.bezug=form.elements.bezug.checked
    return daten
  }
  const entwurf=objektEntwuerfe.get(key) || {stand}
  form.entwurfsbilder=entwurf.bilder??=new Set()
  form.oninput=e=>{
    if (e?.target.type==='file') return
    const beginn=!entwurf.inhalt
    entwurf.inhalt=werte()
    if (form.id==='fragen-editor') {
      entwurf.frageId??=frage?.id || neuId()
      if (beginn) editorStatus(form,entwurf)
    }
    objektEntwuerfe.set(key,entwurf)
  }
  if (seite==='frage') frageVerbinden(form,entwurf)
  else if (seite==='projekt' || seite==='beschluss' || seite==='aufgabe') editorStatus(form,entwurf)
  form.onkeydown=e=>{
    if (e.isComposing) return
    if (e.key==='Enter' && e.target.name==='titel' && !(e.metaKey||e.ctrlKey)) {
      e.preventDefault()
      const feld=seite==='projekt'?form.elements.ziel:form.querySelector('textarea')
      schreibansicht.fokussieren(feld)
    } else if ((e.ctrlKey||e.metaKey) && (e.key==='Enter'||e.key.toLowerCase()==='s')) {
      e.preventDefault()
      form.requestSubmit()
    }
  }
  form.onsubmit=e=>{
    e.preventDefault()
    if (form.inert || entwurf.sendet) return
    if (form.querySelector('.schreibfeld[aria-busy=true]')) return hinweis('Die Dateien werden noch eingefügt. Bitte warte kurz.')
    if (stand!==JSON.stringify(quelle())) return hinweis('Der Inhalt hat sich inzwischen geändert. Prüfe die aktuelle Fassung, bevor du speicherst.')
    for (const feld of form.querySelectorAll('[required]')) {
      if (!feld.value.trim()) {
        schreibansicht.fokussieren(feld)
        return hinweis('Bitte fülle das Feld aus.')
      }
    }
    if (!umfrageanhaenge.pruefen(form)) return
    const inhalt=werte()
    const umfrage=umfrageanhaenge.holen(form)
    if (umfrage) inhalt.umfrage=umfrage
    for (const key of Object.keys(inhalt)) if (typeof inhalt[key]==='string' && key!=='ziel') inhalt[key]=['inhalt','grund'].includes(key)?inhalt[key].trimEnd():inhalt[key].trim()
    if (seite==='frage') {
      form.oninput()
      return speichereFrage(inhalt,form,key,entwurf)
    }
    if (seite==='projekt' || seite==='beschluss') {
      form.oninput()
      const aenderung=seite==='projekt'?projektVorbereiten(inhalt,entwurf):beschlussVorbereiten(inhalt)
      if (aenderung) return entwurfSpeichern(aenderung,form,key,entwurf)
      return
    }
    if (seite==='aufgabe' && auftragswunsch.aufgabe(inhalt,aufgabe)) {
      form.oninput()
      entwurf.aufgabeId??=aufgabe?.id||neuId()
      const auftrag=agenten.vorbereiten(form,entwurf.aufgabeId,entwurf)
      if (!auftrag) return
      const aenderung=speichereAufgabe(inhalt,auftrag)
      if (aenderung) return entwurfSpeichern(aenderung,form,key,entwurf)
      return
    }
    const ziel=({feedback:speichereTicket,aufgabe:speichereAufgabe})[seite](inhalt)
    if (!ziel) return
    sichern()
    umfrageanhaenge.entfernen(form)
    // Eingefügte und wieder entfernte Dateien verwerfen.
    beitraege.bestaetigen([...entwurf.bilder].filter(b=>!Object.values(inhalt).some(w=>typeof w==='string' && beitraege.verwendet(w,b.id))))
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
  const form=$('form[data-editor]')
  umfrageanhaenge.entfernen(form)
  beitraege.bestaetigen(form.entwurfsbilder)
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

  // Ältere Browser brauchen für den Namen eine Höhenberechnung beim Schreiben und beim Wechsel der Breite.
  if (CSS.supports('field-sizing','content')) return
  const feld=form.elements.titel
  let breite
  function anpassen() {
    feld.style.height='auto'
    feld.style.height=feld.scrollHeight+(feld.offsetHeight-feld.clientHeight)+'px'
  }
  groessenbeobachter=new ResizeObserver(([{contentRect}])=>{
    if (breite===contentRect.width) return
    breite=contentRect.width
    // Die neue Höhe erst nach der laufenden Größenmessung setzen.
    requestAnimationFrame(()=>{if (feld.isConnected) anpassen()})
  })
  feld.addEventListener('input',anpassen)
  groessenbeobachter.observe(feld)
  anpassen()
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
    ${beitraege.editor({name:'ziel',bezeichnung:'Projektbeschreibung',platzhalter:'Beschreibe dein Projekt und seine Ziele …',wert:p.ziel})}
    ${herkunft?`<a class="weiter" href="/os/entscheidung/${herkunft.id}">${icon('entscheidung',16)}${text(herkunft.titel)}</a>`:''}
    ${editorAktionen(alt?'Speichern':'Projekt erstellen')}
  </form>`
}
function projektVorbereiten(inhalt,entwurf) {
  const alt=findeProjekt(id)
  const unveraendert=alt && alt.team===inhalt.team && alt.person===inhalt.person && alt.phase===Number(inhalt.phase)
  if (!unveraendert && Number(inhalt.phase)!==geplant && (!teamVon(inhalt) || !teamnamen().includes(inhalt.person))) {
    return hinweis('Wähle ein Team und eine verantwortliche Person oder behalte „Geplant“ bei.')
  }
  // Dieselbe Kennung auch bei einem erneuten Versuch nach einem Verbindungsabbruch.
  entwurf.projektId??=alt?.id || neuId()
  const basis=alt || {id:entwurf.projektId,frage:findeFrage(reiter)?.id}
  const wert={...basis,
    titel:inhalt.titel,ziel:inhalt.ziel,symbol:inhalt.symbol,phase:Number(inhalt.phase),person:inhalt.person,team:inhalt.team}
  return {bereich:'projekte',wert,alt,ziel:projektRueckweg(wert.id)}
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
    ${beitraege.editor({bezeichnung:'Was möchtest du erreichen?',wert:a.inhalt})}
    ${alt?.umfrage?`<p class="leise">Die Umfrage „${text(alt.umfrage.titel)}“ bleibt unverändert.</p>`:''}
    ${hilfeFelder(a)}
    ${quelle?`<a class="weiter ursprung" href="/os/${beschluss(quelle)?'entscheidung':'frage'}/${quelle.id}">${icon('diskussion',16)}${text(quelle.titel)}</a>`:''}
    ${editorAktionen(alt?'Speichern':'Aufgabe erstellen')}
  </form>`
}
function speichereAufgabe({titel,inhalt,umfrage,projekt,release='',prioritaet,status,person,hilfe,faehigkeiten='',aufwand='',kontakt='',einstieg},auftrag) {
  const alt=aufgaben.find(a=>a.id===id)
  let a=auftrag && alt?{...alt}:alt
  if (status==='arbeit' && !mitgliedskonto(person) && !(person && a?.status==='arbeit' && a.person===person)) {
    return hinweis('Wähle für „In Arbeit“ eine verantwortliche Person aus.')
  }
  if (!a) {
    const ursprung=reiter?.startsWith('aus-') && findeFrage(reiter.slice(4))
    a={id:auftrag?.aufgabe||neuId(),nummer:Math.max(0,...aufgaben.map(a=>a.nummer))+1,erstelltVon:profil().name,kommentare:[],frage:ursprung?.id}
    if (!auftrag) aufgaben.unshift(a)
  }
  if (umfrage) a.umfrage=umfrage
  Object.assign(a,{titel,inhalt,projekt,release,prioritaet,status,person,fertig:status==='fertig'})
  if (hilfe && typeof hilfe==='boolean') {
    a.hilfe={faehigkeiten,aufwand,kontakt,einstieg:!!einstieg,zeit:a.hilfe?.zeit||Date.now()}
  } else if (!hilfe) delete a.hilfe
  const ziel=mitEinstieg('aufgabe/'+a.id)
  return auftrag?{bereich:'aufgaben',wert:a,alt,ziel,auftrag}:ziel
}

function neueFrage() {
  const quelle=seite==='entwurf'?'entwurf-'+id+'-'+reiter:
    seite==='projekt'?(reiter==='ansicht'?'ansicht':projekt.id):id
  navigieren(ausListe('frage/neu'+themenpfad(quelle==='erstellt'?'':quelle)))
}
function frageQuelle() {
  const entwurf=/^entwurf-([012])-([0-3])$/.exec(reiter)
  const bezug=entwurf?entwurf[1]+'/'+entwurf[2]:''
  const ansicht=reiter==='ansicht'
  const thema=bezug?'agenten':ansicht?'werkstatt':findeProjekt(reiter)?.id || (['allgemein','vorstellungen'].includes(reiter)?reiter:'')
  const zurueck=einstieg() || (bezug?'entwurf/'+bezug:ansicht?'projekt/werkstatt/ansicht':'fragen'+themenpfad(thema))
  return {bezug,ansicht,thema,zurueck}
}
function diskussionspost(projekt) {
  const kreis=projekt && projekt!=='allgemein'?'Projektteam und Projektleitung':'Andere Mitglieder'
  if (!profil().staging || (profil().testbetrieb && !profil().terminversand)) return 'Kein E-Mail-Versand in dieser Vorschau.'
  return kreis+' erhalten je nach Einstellung eine E-Mail mit Textauszug.'+
    (profil().terminTestpost?' Nur im lokalen Testpostfach.':'')
}
function fragenEditor() {
  const {bezug,thema,zurueck}=frageQuelle()
  const zentral=!frage && thema!=='vorstellungen' && new URLSearchParams(location.search).has('abstimmung')
  const f=vorlage() || frage || {projekt:thema,bezug:true,mitUmfrage:zentral,zentral}
  const vorstellung=frage?frage.vorstellung:thema==='vorstellungen'
  const [g,t]=bezug.split('/')
  return `<form class="objekt-editor" data-editor id="fragen-editor" data-zurueck="${frage?mitEinstieg('frage/'+frage.id):zurueck}">
    ${titelFeld(vorstellung?'Titel deiner Vorstellung':zentral?'Worüber möchtest du abstimmen?':'Was möchtest du klären?',f.titel??(vorstellung?'Hallo, ich bin '+profil().name:''))}
    <div class="metadaten eigenschaften">
      ${vorstellung?'<span>Vorstellungen · Für alle Mitglieder sichtbar</span>':frage?projektname(frage.projekt):eigenschaft('projekt','Projekt',option('','Allgemein',f.projekt)+projektOptionen(f.projekt))}
      ${vorstellung || frage || zentral?'':umfragen.schalter(f)}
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
    ${beitraege.editor({name:'grund',wert:f.grund,...vorstellung
      ?{bezeichnung:'Deine Vorstellung …',pflicht:true,beschreibung:'vorstellungsfragen'}
      :{bezeichnung:'Hintergrund der Frage (optional)'}})}
    ${vorstellung || frage?'':umfragen.editor(f,false,zentral)}
    ${vorstellung || frage?'':'<small class="leise" data-diskussionspost role="status"></small>'}
    <div class="entwurfsfehler" role="alert" hidden></div>
    <div class="aktionen">
      <input type="file" accept=".json,application/json" hidden aria-label="Gesicherten Entwurf auswählen" data-entwurf>
      <button type="button" class="weiter" data-oeffnen>Entwurf öffnen</button>
      <button type="button" class="weiter" data-sichern hidden>Entwurf sichern</button>
      ${knopf('verwerfen','Abbrechen','','weiter')}
      <button type="submit" class="primaer"><span>${frage?'Änderungen speichern':vorstellung?'Vorstellung teilen':zentral?'Abstimmung starten':'Frage stellen'}</span> ${icon('pfeil',15)}</button>
    </div>
  </form>`
}
function frageVerbinden(form,entwurf) {
  const post=form.querySelector('[data-diskussionspost]')
  function empfaengerAnzeigen() {
    if (!post) return
    post.textContent=diskussionspost(form.elements.projekt.value)
  }
  empfaengerAnzeigen()
  form.elements.projekt?.addEventListener('change',empfaengerAnzeigen)
  const auswahl=form.querySelector('[data-entwurf]')
  const alt=frage
  form.querySelector('[data-oeffnen]').onclick=()=>auswahl.click()
  auswahl.onchange=async()=>{
    const datei=auswahl.files[0]
    auswahl.value=''
    if (!datei || form.inert) return
    if (entwurf.inhalt) return hinweis('Sichere oder verwirf zuerst den aktuellen Entwurf.')
    form.inert=true
    try {
      if (datei.size>40*1024*1024) throw new Error()
      const {aenderungen,bilder}=JSON.parse(await datei.text())
      const teile=aenderungen.filter(e=>e.bereich==='fragen')
      if (teile.length!==1) throw new Error()
      const {wert,fassung,basis}=teile[0]
      const umfrage=wert.umfrageEntwurf
      if (wert.umfrage || (umfrage && (alt || wert.vorstellung || !umfragen.passenderEntwurf(umfrage)))) throw new Error()
      if (alt?wert.id!==alt.id || !fassung:fassung!==0 || findeFrage(wert.id)) throw new Error()
      if (alt && basis!==entwurf.stand) return hinweis('Der Startbeitrag hat sich geändert. Vergleiche die Sicherung mit dem aktuellen Beitrag.')
      if (typeof wert.titel!=='string' || wert.titel.length>160 || typeof wert.grund!=='string' || wert.grund.length>100000 ||
          !!wert.vorstellung!==!!(alt?.vorstellung || reiter==='vorstellungen')) throw new Error()
      if (!alt && wert.projekt && !findeProjekt(wert.projekt)) throw new Error()
      const grund=await beitraege.entwurfLaden(wert.grund,bilder,alt?.grund,form)
      if (!form.isConnected) return
      if (!alt && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(wert.id)) entwurf.frageId=wert.id
      form.elements.titel.value=wert.titel
      if (form.elements.projekt) form.elements.projekt.value=wert.projekt||''
      empfaengerAnzeigen()
      if (umfrage) umfragen.wiederherstellen(form,umfrage)
      form.elements.grund.value=grund
      form.elements.grund.dispatchEvent(new Event('input',{bubbles:true}))
      hinweis('Entwurf geöffnet. Prüfe ihn vor dem Absenden.')
    } catch { hinweis('Wähle die JSON-Sicherung eines passenden Diskussionsentwurfs.') }
    finally { form.inert=false }
  }
  form.querySelector('[data-sichern]').onclick=async()=>{
    if (form.querySelector('.schreibfeld[aria-busy=true]')) return hinweis('Die Dateien werden noch eingefügt. Bitte warte kurz.')
    const {titel,grund,projekt}=entwurf.inhalt
    const wert={id:entwurf.frageId,titel,grund,projekt:alt?.projekt??projekt,vorstellung:alt?.vorstellung || reiter==='vorstellungen'}
    if (entwurf.inhalt.mitUmfrage) {
      const {antworten,mehrfach,ohneNamen,zentral,frist}=entwurf.inhalt
      wert.umfrageEntwurf={antworten,mehrfach,ohneNamen,zentral,frist}
    }
    const fassung=alt?(fassungen['fragen/'+alt.id]??version):0
    try {
      const bilder=await Promise.all(beitraege.bildpaket(grund))
      sicherungSpeichern({aenderungen:[{bereich:'fragen',wert,fassung,basis:alt?entwurf.stand:undefined}],bilder})
    } catch { hinweis('Die Sicherung ist fehlgeschlagen. Lass den Entwurf geöffnet und versuche es erneut.') }
  }
  editorStatus(form,entwurf)
}
function editorStatus(form,entwurf) {
  const fehler=form.querySelector('.entwurfsfehler')
  fehler.hidden=!entwurf.fehler
  fehler.textContent=entwurf.fehler||''
  if (form.id==='fragen-editor') {
    form.querySelector('[data-oeffnen]').hidden=!!entwurf.inhalt
    form.querySelector('[data-sichern]').hidden=!entwurf.inhalt
  }
  form.inert=!!entwurf.sendet
  form.ariaBusy=String(form.inert)
  const titel=form.querySelector('[type=submit] span')
  titel.dataset.titel??=titel.textContent
  const beschriftung=form.inert?'Wird gespeichert …':titel.dataset.titel
  if (titel.textContent!==beschriftung) titel.textContent=beschriftung
}
async function speichereFrage(eingabe,form,key,entwurf) {
  const {titel,grund,projekt,bezug}=eingabe
  const alt=frage
  if (alt && (istAbgeschlossen(alt) || !startAenderbar(alt))) return hinweis('Diese Diskussion kann nicht mehr geändert werden.')
  if (alt && titel===alt.titel && grund===alt.grund) return verwerfen()
  const quelle=frageQuelle()
  // Dieselbe Kennung auch dann verwenden, wenn nur die Antwort auf das Speichern verloren ging.
  const gespeichert=!alt && findeFrage(entwurf.frageId)
  const umfrage=!alt && eingabe.mitUmfrage?umfragen.vorgabe(eingabe):undefined
  if (eingabe.mitUmfrage && !umfrage) return
  if (gespeichert) {
    if (gespeichert.person!==profil().name || gespeichert.titel!==titel || gespeichert.grund!==grund || gespeichert.projekt!==(projekt??'') ||
        !umfragen.gleicheVorgabe(gespeichert.umfrage,umfrage))
      return hinweis('Die Diskussion wurde bereits mit anderem Inhalt gespeichert. Sichere deinen Entwurf und prüfe den Beitrag.')
    beitraege.bestaetigen(entwurf.bilder)
    objektEntwuerfe.delete(key)
    return ersetzeSeite(mitEinstieg('frage/'+gespeichert.id))
  }
  const f=alt?{...alt,titel,grund,bearbeitet:true}:{id:entwurf.frageId,titel,grund,projekt,entwurf:bezug && projekt==='agenten'?quelle.bezug:'',
    person:profil().name,zeit:Date.now(),beitraege:[],verlauf:[]}
  if (quelle.thema==='vorstellungen') { f.vorstellung=true; f.projekt='' }
  if (umfrage) f.umfrage=umfrage
  if (quelle.ansicht && projekt==='werkstatt') f.ansicht=true
  const ziel=mitEinstieg('frage/'+f.id+(!alt && zumThema(quelle.thema)(f)?themenpfad(quelle.thema):''))
  return entwurfSpeichern({bereich:'fragen',wert:f,alt,ziel},form,key,entwurf)
}
async function entwurfSpeichern({bereich,wert,alt,ziel,auftrag},form,key,entwurf) {
  entwurf.sendet=true
  entwurf.fehler=''
  editorStatus(form,entwurf)
  entwurf.fehler=await eintragUebertragen(bereich,wert,alt,auftrag)
  entwurf.sendet=false
  if (!entwurf.fehler) {
    beitraege.bestaetigen(entwurf.bilder)
    objektEntwuerfe.delete(key)
  }
  if (entwurfSchluessel()!==key) return
  if (!entwurf.fehler) return ersetzeSeite(ziel)
  const aktuell=$('form[data-editor]')
  if (aktuell) {
    editorStatus(aktuell,entwurf)
    aktuell.querySelector('.entwurfsfehler').scrollIntoView({block:'nearest'})
  }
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
    <div class="editorfeld"><span aria-hidden="true">Warum? Welche Einwände bleiben?</span>
      ${beitraege.editor({name:'grund',bezeichnung:'Warum? Welche Einwände bleiben?',platzhalter:'',wert:f.grund,pflicht:true})}</div>
    <label>Entschieden von<input name="person" required data-grenze="100" value="${text(f.person)}"></label>`}
    ${editorAktionen(b?'Wieder öffnen':'Festhalten')}
  </form>`
}
function beschlussVorbereiten({person,grund,ergebnis}) {
  if (!profil().verwaltung) return
  const b=beschluss(frage)
  const zeit=Date.now()
  const schritt=b?{zeit,person:profil().name}:{zeit,person,grund,ergebnis}
  const wert={...frage,zeit,verlauf:[...frage.verlauf,schritt]}
  return {bereich:'fragen',wert,alt:frage,ziel:(b?'frage/':'entscheidung/')+frage.id}
}
