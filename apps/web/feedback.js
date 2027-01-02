const ticketKind = t=>t.art==='fehler'?'Fehler':'Funktionswunsch'
const mayComplete = t=>profile().verwaltung || t.person===profile().name

function feedbackPage() {
  if (id==='neu') {
    const t=template()||{}
    return `<form class="objekt-editor" id="feedback-editor" data-editor data-zurueck="feedback">
      ${titleField('Titel des Tickets',t.titel)}
      <div class="metadaten eigenschaften">
        <select name="art" aria-label="Art des Feedbacks">
          ${option('fehler','Fehler',t.art)}${option('wunsch','Funktionswunsch',t.art)}
        </select>
        <small>Für alle Mitglieder sichtbar</small>
      </div>
      ${posts.editor({bezeichnung:'Was ist passiert oder was wünschst du dir?',wert:t.inhalt,pflicht:true})}
      ${editorActions('Ticket erstellen')}
    </form>`
  }
  if (id && id!=='erledigt') {
    const t=data.feedback.find(t=>t.id===id)
    if (!t) return header('Ticket nicht gefunden')+'<a href="/os/feedback">Zum Feedback</a>'
    const action=mayComplete(t)?buttonElement('ticket-status',t.erledigt?'Wieder öffnen':'Abschließen'):''
    return header(text(t.titel),toastRegion.gruppe(action,toastRegion.flag('feedback',t.id,t.person)))+`
      <div class="autor">${profileReference(t.person)} ${point} ${distance(t.zeit)}</div>
      <p class="leise">${ticketKind(t)} ${point} ${t.erledigt?'Abgeschlossen':'Offen'} ${point} Für alle Mitglieder sichtbar</p>
      ${toastRegion.stelle('feedback',t.id)}
      ${toastRegion.gesperrt('feedback',t.id)?'':posts.lesen(t.inhalt)}
      ${discussionHistory(t.kommentare)}`
  }
  const archive=id==='erledigt'
  const list=data.feedback.filter(t=>t.erledigt===archive)
  const last=t=>deletions.vorhandene(t.kommentare).at(-1)?.zeit??t.zeit
  return header('Feedback',`<a class="primaer zeile" href="/os/feedback/neu">${icon('plus',16)}Neues Ticket</a>`)+`
    <div class="reiter">
      <a href="/os/feedback" ${archive?'':'aria-current="page"'}>Offen</a>
      <a href="/os/feedback/erledigt" ${archive?'aria-current="page"':''}>Abgeschlossen</a>
    </div>
    <div class="liste">${list.sort((a,b)=>last(b)-last(a)).map(t=>`
      <a class="reihe" href="/os/feedback/${t.id}">
        ${image(t.person)}
        <span class="beschreibung"><strong>${text(t.titel)}</strong>
          <small>${ticketKind(t)} ${point} ${distance(last(t))}</small>
        </span>
        <span class="anzahl" aria-label="${deletions.vorhandene(t.kommentare).length} Antworten">${icon('chat',17)} ${deletions.vorhandene(t.kommentare).length}</span>
      </a>`).join('') || `<p class="leer">${archive?'Noch keine abgeschlossenen Tickets.':'Keine offenen Tickets. Melde einen Fehler oder schlage eine neue Funktion für MITTE OS vor.'}</p>`}</div>`
}
function saveTicket({titel: title,art: kind,inhalt: content}) {
  const ticket={id:newId(),titel: title,art: kind,inhalt: content,zeit:Date.now(),person:profile().name,erledigt:false,kommentare:[]}
  data.feedback.unshift(ticket)
  return 'feedback/'+ticket.id
}
function toggleTicket() {
  const t=data.feedback.find(t=>t.id===id)
  if (!t || !mayComplete(t)) return
  t.erledigt=!t.erledigt
  backUp()
  draw()
}
