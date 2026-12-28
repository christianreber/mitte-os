const ticketart = t=>t.art==='fehler'?'Fehler':'Funktionswunsch'
const darfAbschliessen = t=>profil().verwaltung || t.person===profil().name

function feedbackSeite() {
  if (id==='neu') {
    const t=vorlage()||{}
    return `<form class="objekt-editor" id="feedback-editor" data-editor data-zurueck="feedback">
      ${titelFeld('Titel des Tickets',t.titel)}
      <div class="metadaten eigenschaften">
        <select name="art" aria-label="Art des Feedbacks">
          ${option('fehler','Fehler',t.art)}${option('wunsch','Funktionswunsch',t.art)}
        </select>
        <small>Für alle Mitglieder sichtbar</small>
      </div>
      ${beitraege.editor({bezeichnung:'Was ist passiert oder was wünschst du dir?',wert:t.inhalt,pflicht:true})}
      ${editorAktionen('Ticket erstellen')}
    </form>`
  }
  if (id && id!=='erledigt') {
    const t=daten.feedback.find(t=>t.id===id)
    if (!t) return kopf('Ticket nicht gefunden')+'<a href="/os/feedback">Zum Feedback</a>'
    const aktion=darfAbschliessen(t)?knopf('ticket-status',t.erledigt?'Wieder öffnen':'Abschließen'):''
    return kopf(text(t.titel),aktion)+`
      <div class="autor">${profilverweis(t.person)} ${punkt} ${abstand(t.zeit)}</div>
      <p class="leise">${ticketart(t)} ${punkt} ${t.erledigt?'Abgeschlossen':'Offen'} ${punkt} Für alle Mitglieder sichtbar</p>
      ${beitraege.lesen(t.inhalt)}
      ${diskussionsverlauf(t.kommentare)}`
  }
  const archiv=id==='erledigt'
  const liste=daten.feedback.filter(t=>t.erledigt===archiv)
  const zuletzt=t=>loeschungen.vorhandene(t.kommentare).at(-1)?.zeit??t.zeit
  return kopf('Feedback',`<a class="primaer zeile" href="/os/feedback/neu">${icon('plus',16)}Neues Ticket</a>`)+`
    <div class="reiter">
      <a href="/os/feedback" ${archiv?'':'aria-current="page"'}>Offen</a>
      <a href="/os/feedback/erledigt" ${archiv?'aria-current="page"':''}>Abgeschlossen</a>
    </div>
    <div class="liste">${liste.sort((a,b)=>zuletzt(b)-zuletzt(a)).map(t=>`
      <a class="reihe" href="/os/feedback/${t.id}">
        ${bild(t.person)}
        <span class="beschreibung"><strong>${text(t.titel)}</strong>
          <small>${ticketart(t)} ${punkt} ${abstand(zuletzt(t))}</small>
        </span>
        <span class="anzahl" aria-label="${loeschungen.vorhandene(t.kommentare).length} Antworten">${icon('chat',17)} ${loeschungen.vorhandene(t.kommentare).length}</span>
      </a>`).join('') || `<p class="leer">${archiv?'Noch keine abgeschlossenen Tickets.':'Keine offenen Tickets. Melde einen Fehler oder schlage eine neue Funktion für MITTE OS vor.'}</p>`}</div>`
}
function speichereTicket({titel,art,inhalt}) {
  const ticket={id:neuId(),titel,art,inhalt,zeit:Date.now(),person:profil().name,erledigt:false,kommentare:[]}
  daten.feedback.unshift(ticket)
  return 'feedback/'+ticket.id
}
function ticketUmschalten() {
  const t=daten.feedback.find(t=>t.id===id)
  if (!t || !darfAbschliessen(t)) return
  t.erledigt=!t.erledigt
  sichern()
  zeichnen()
}
