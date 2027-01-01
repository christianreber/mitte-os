import { seite } from './zugang.mjs'

const text=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const auswahl=(name,titel,info)=>`<label class="mcp-wahl"><input name="${name}" type="checkbox" value="ja">
  <span>${titel}<small>${info}</small></span></label>`
const host=ziel=>text(new URL(ziel).host)

export function freigabe({ziel,umfang,nummer},profil,mail,testbetrieb) {
  const aktiv=mail?.morgen===true && mail.tag!==false
  return seite('MITTE OS verbinden',`<div class="mcp">
    <p>Du bist als <strong>${text(profil.name)}</strong> angemeldet. Prüfe, ob du diese Verbindung selbst gestartet hast und dem Anbieter vertraust.</p>
    <div class="mcp-ziel"><strong>${host(ziel)}</strong><small>${text(ziel)}</small></div>
    <form method="post" action="/oauth/freigabe">
      <input type="hidden" name="nummer" value="${nummer}">
      <h2>Was darf die App?</h2>
      <p>Sie kann gemeinsame Beiträge, Aufgaben, Dokumente, Projekte und Mitgliederprofile mit freiwilligen Kontaktangaben lesen. Diese Inhalte gelangen zum Anbieter.</p>
      ${umfang.includes('mitte.nachrichten')?auswahl('nachrichten','Private Nachrichten einbeziehen','Auch deine Direkt- und Gruppengespräche werden für die App zugänglich.'):''}
      ${umfang.includes('mitte.umfragen')?auswahl('umfragen','Umfragen einbeziehen','Die App darf Fragen, Ergebnisse und sichtbare Namen lesen. Mit Schreibrecht darf sie Umfragen erstellen. Für Chats braucht sie zusätzlich Nachrichtenzugriff. Abstimmen kannst nur du.'):''}
      ${profil.verwaltung && !testbetrieb && umfang.includes('mitte.bewerbungen')?auswahl('bewerbungen','Bewerbungen einbeziehen','Der Anbieter erhält Bewerbungstexte, Kontaktdaten und den Verlauf mit internen Notizen. Mit Schreibrecht kann die App Rückfragen, Zu- und Absagen vorbereiten. Nur du kannst die konkrete E-Mail in MITTE OS bestätigen und senden.'):''}
      ${umfang.includes('mitte.schreiben')?auswahl('schreiben','In meinem Namen schreiben','Die App darf gemeinsame Inhalte ändern und Beiträge bewerten. Das kann E-Mails auslösen. Mit Nachrichtenzugriff darf sie auch privat schreiben.'):''}
      ${umfang.includes('mitte.agenten') && umfang.includes('mitte.schreiben')?auswahl('agenten','Aufträge an @mitte ausführen','Mit Schreibrecht kann die App Titel, Beschreibung und Anweisung an Boat und den Modellanbieter senden und deine Ergebnisse lesen. VM und Modell laufen auf deine Kosten. Die VM kann dein Boat-Guthaben nutzen, höchstens 5 Cent pro Auftrag. Du schließt die Aufgabe selbst ab.'):''}
      ${umfang.includes('mitte.releases') && umfang.includes('mitte.schreiben')?auswahl('releases','Releases planen','Als Projektleitung oder Admin kannst du die App Releases anlegen und bearbeiten lassen.'):''}
      <p class="mcp-fuss">Die Verbindung bleibt beim Abmelden im Browser bestehen. Sie gilt 90 Tage. Erneuert die App ihren Zugriff, beginnen die 90 Tage von vorn. Du kannst sie unter „MCP-Verbindungen“ jederzeit trennen. Ein neues Passwort beendet alle Verbindungen.</p>
      <h2>Dein Morgenüberblick</h2>
      ${testbetrieb?'<p>Den Morgenüberblick kannst du im Chat abrufen oder in deinen Benachrichtigungen aktivieren.</p>':
        aktiv?'<p>Dein erweiterter Tagesrückblick ist bereits aktiv. Du erhältst keine zweite E-Mail.</p>':
        auswahl('morgen','Jeden Morgen um 8 Uhr per E-Mail','Neue Mitglieder, Vorstellungen, Funktionen und Diskussionen vom Vortag. Du erhältst einen erweiterten Tagesrückblick, nur bei Neuigkeiten und nach Berliner Zeit. Die Einstellung bleibt beim Trennen der App erhalten.')}
      <p class="mcp-fuss">Lieber im Chat? Frag deine KI-App nach „Automationen bei MITTE“. Für tägliche Nachrichten braucht die App eine Zeitplanung.</p>
      <button class="weiter" name="aktion" value="erlauben">Verbinden</button>
      <button class="hell weiter" name="aktion" value="abbrechen" formnovalidate>Abbrechen</button>
    </form></div>`,profil.id)
}

export function verwalten(verbindungen,ursprung,konto) {
  return seite('MCP-Verbindungen',`<div class="mcp">
    <p>Kopiere diese Adresse in den MCP-Einstellungen deiner KI-App und bestätige anschließend hier den Zugriff.</p>
    <input aria-label="MCP-Adresse" readonly value="${text(ursprung)}/mcp">
    <h2>Deine Verbindungen</h2>
    <p>Neue Verbindungen bleiben beim Abmelden bestehen. Trenne hier Apps, die du nicht mehr nutzt.</p>
    ${verbindungen.map(({id,ziel,rechte,bis,gebunden})=>`<form class="mcp-ziel" method="post" action="/oauth/trennen">
      <strong>${host(ziel)}</strong>
      <small>${rechte.includes('mitte.schreiben')?'Lesen und schreiben':'Nur lesen'}${rechte.includes('mitte.nachrichten')?' · inkl. Nachrichten':''}${rechte.includes('mitte.bewerbungen')?' · Bewerbungen':''}${rechte.includes('mitte.umfragen')?' · Umfragen':''}${rechte.includes('mitte.releases') && rechte.includes('mitte.schreiben')?' · Releaseplanung':''}${rechte.includes('mitte.agenten') && rechte.includes('mitte.schreiben')?' · Agentenaufträge':''} · ${gebunden?'An die Browsersitzung gebunden, höchstens bis':'Ohne Erneuerung bis'} ${bis.toLocaleDateString('de-DE',{timeZone:'Europe/Berlin'})}</small>
      <button name="id" value="${id}" aria-label="${host(ziel)} trennen">Trennen</button></form>`).join('')||'<p>Du hast noch keine App verbunden.</p>'}
    <h2>Automationen</h2><p>Erfahre morgens um 8 Uhr, was gestern passiert ist. Montags zeigt dir der Wochenbrief, wer sich vorgestellt hat, was wir erreicht haben und wo Hilfe gesucht wird. Er ersetzt an diesem Tag den Tagesrückblick. Du kannst beide E-Mails unabhängig von deiner KI-App verwalten.</p>
    <p><a href="/os/konto/benachrichtigungen">E-Mail-Rückblicke verwalten →</a></p>
    <p><a href="/os/">Zurück zu MITTE OS</a></p></div>`,konto)
}
