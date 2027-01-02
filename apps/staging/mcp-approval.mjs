import { page } from './access.mjs'

const text=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const selection=(name,title,info)=>`<label class="mcp-wahl"><input name="${name}" type="checkbox" value="ja">
  <span>${title}<small>${info}</small></span></label>`
const host=target=>text(new URL(target).host)

export function approval({ziel: target,umfang: scope,nummer: number},profile,mail,testMode) {
  const active=mail?.morgen===true && mail.tag!==false
  return page('MITTE OS verbinden',`<div class="mcp">
    <p>Du bist als <strong>${text(profile.name)}</strong> angemeldet. Prüfe, ob du diese Verbindung selbst gestartet hast und dem Anbieter vertraust.</p>
    <div class="mcp-ziel"><strong>${host(target)}</strong><small>${text(target)}</small></div>
    <form method="post" action="/oauth/freigabe">
      <input type="hidden" name="nummer" value="${number}">
      <h2>Was darf die App?</h2>
      <p>Sie kann gemeinsame Beiträge, Aufgaben, Dokumente, Projekte und Mitgliederprofile mit freiwilligen Kontaktangaben lesen. Diese Inhalte gelangen zum Anbieter.</p>
      ${scope.includes('mitte.nachrichten')?selection('nachrichten','Private Nachrichten einbeziehen','Auch deine Direkt- und Gruppengespräche werden für die App zugänglich.'):''}
      ${scope.includes('mitte.umfragen')?selection('umfragen','Umfragen einbeziehen','Die App darf Fragen, Ergebnisse und sichtbare Namen lesen. Mit Schreibrecht darf sie Umfragen erstellen. Für Chats braucht sie zusätzlich Nachrichtenzugriff. Abstimmen kannst nur du.'):''}
      ${profile.verwaltung && !testMode && scope.includes('mitte.bewerbungen')?selection('bewerbungen','Bewerbungen einbeziehen','Der Anbieter erhält Bewerbungstexte, Kontaktdaten und den Verlauf mit internen Notizen. Mit Schreibrecht kann die App Rückfragen, Zu- und Absagen vorbereiten. Nur du kannst die konkrete E-Mail in MITTE OS bestätigen und senden.'):''}
      ${scope.includes('mitte.schreiben')?selection('schreiben','In meinem Namen schreiben','Die App darf gemeinsame Inhalte ändern und Beiträge bewerten. Das kann E-Mails auslösen. Mit Nachrichtenzugriff darf sie auch privat schreiben.'):''}
      ${scope.includes('mitte.releases') && scope.includes('mitte.schreiben')?selection('releases','Releases planen','Als Projektleitung oder Admin kannst du die App Releases anlegen und bearbeiten lassen.'):''}
      <p class="mcp-fuss">Die Verbindung bleibt beim Abmelden im Browser bestehen. Sie gilt 90 Tage. Erneuert die App ihren Zugriff, beginnen die 90 Tage von vorn. Du kannst sie unter „MCP-Verbindungen“ jederzeit trennen. Ein neues Passwort beendet alle Verbindungen.</p>
      <h2>Dein Morgenüberblick</h2>
      ${testMode?'<p>Den Morgenüberblick kannst du im Chat abrufen oder in deinen Benachrichtigungen aktivieren.</p>':
        active?'<p>Dein erweiterter Tagesrückblick ist bereits aktiv. Du erhältst keine zweite E-Mail.</p>':
        selection('morgen','Jeden Morgen um 8 Uhr per E-Mail','Neue Mitglieder, Vorstellungen, Funktionen und Diskussionen vom Vortag. Du erhältst einen erweiterten Tagesrückblick, nur bei Neuigkeiten und nach Berliner Zeit. Die Einstellung bleibt beim Trennen der App erhalten.')}
      <p class="mcp-fuss">Lieber im Chat? Frag deine KI-App nach „Automationen bei MITTE“. Für tägliche Nachrichten braucht die App eine Zeitplanung.</p>
      <button class="weiter" name="aktion" value="erlauben">Verbinden</button>
      <button class="hell weiter" name="aktion" value="abbrechen" formnovalidate>Abbrechen</button>
    </form></div>`,profile.id)
}

export function manage(connections,origin,account) {
  return page('MCP-Verbindungen',`<div class="mcp">
    <p>Kopiere diese Adresse in den MCP-Einstellungen deiner KI-App und bestätige anschließend hier den Zugriff.</p>
    <input aria-label="MCP-Adresse" readonly value="${text(origin)}/mcp">
    <h2>Deine Verbindungen</h2>
    <p>Neue Verbindungen bleiben beim Abmelden bestehen. Trenne hier Apps, die du nicht mehr nutzt.</p>
    ${connections.map(({id,ziel: target,rechte: permissions,bis: until,gebunden: bound})=>`<form class="mcp-ziel" method="post" action="/oauth/trennen">
      <strong>${host(target)}</strong>
      <small>${permissions.includes('mitte.schreiben')?'Lesen und schreiben':'Nur lesen'}${permissions.includes('mitte.nachrichten')?' · inkl. Nachrichten':''}${permissions.includes('mitte.bewerbungen')?' · Bewerbungen':''}${permissions.includes('mitte.umfragen')?' · Umfragen':''}${permissions.includes('mitte.releases') && permissions.includes('mitte.schreiben')?' · Releaseplanung':''} · ${bound?'An die Browsersitzung gebunden, höchstens bis':'Ohne Erneuerung bis'} ${until.toLocaleDateString('de-DE',{timeZone:'Europe/Berlin'})}</small>
      <button name="id" value="${id}" aria-label="${host(target)} trennen">Trennen</button></form>`).join('')||'<p>Du hast noch keine App verbunden.</p>'}
    <h2>Automationen</h2><p>Erfahre morgens um 8 Uhr, was gestern passiert ist. Montags zeigt dir der Wochenbrief, wer sich vorgestellt hat, was wir erreicht haben und wo Hilfe gesucht wird. Er ersetzt an diesem Tag den Tagesrückblick. Du kannst beide E-Mails unabhängig von deiner KI-App verwalten.</p>
    <p><a href="/os/konto/benachrichtigungen">E-Mail-Rückblicke verwalten →</a></p>
    <p><a href="/os/">Zurück zu MITTE OS</a></p></div>`,account)
}
