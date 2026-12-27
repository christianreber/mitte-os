import { betreff } from './benachrichtigungen.mjs'
import { fusszeile, mailvorlage } from './mailvorlage.mjs'

// Nur die Art und das Ziel der Benachrichtigung verlassen den Arbeitsbereich.
const hinweise={
  direkt:['Neue Direktnachricht','Ein Mitglied hat dir geschrieben. Antworte direkt in MITTE OS.','Nachrichten öffnen'],
  erwaehnung:['Du wurdest erwähnt','Ein Mitglied hat dich in einem Beitrag auf MITTE OS erwähnt.','Beitrag öffnen'],
  zuweisung:['Neue Aufgabe für dich','In MITTE OS findest du die Beschreibung deiner neuen Aufgabe.','Aufgabe öffnen'],
  antwort:['Neue Antwort','Zu einem Beitrag, an dem du beteiligt bist, gibt es eine neue Antwort.','Antwort lesen'],
  aufgabe:['Aufgabe aktualisiert','Eine Aufgabe, an der du beteiligt bist, hat sich geändert.','Aufgabe öffnen'],
  diskussion:['Neue Diskussion','Ein Mitglied hat eine Frage gestellt. Was denkst du darüber?','Zur Diskussion'],
  entscheidung:['Neue Entscheidung','Lies nach, was entschieden wurde und welche Gründe dafür sprachen.','Entscheidung lesen'],
  pruefung:['Was hat die Entscheidung bewirkt?','Der vereinbarte Prüftermin ist erreicht. Dokumentiere, was sich verändert hat.','Wirkung dokumentieren'],
  projekt:['Neues aus dem Projekt','In einem deiner Projekte hat sich etwas geändert.','Änderung ansehen'],
  feedback:['Neues Feedback','Ein Mitglied hat Feedback gegeben. Du kannst im Ticket antworten.','Feedback ansehen'],
  artikel:['Neuer Kommentar','Ein Mitglied hat einen Artikel in der Dokumentation kommentiert.','Zum Kommentar']
}

export function benachrichtigungsmail(ursprung,art,pfad) {
  const titel=betreff[art]
  const [ueberschrift,einleitung,label]=hinweise[art]
  const ziel=ursprung+'/os/'+pfad
  const ende=fusszeile(ursprung,'Du erhältst diese Benachrichtigung als Mitglied von MITTE OS.')
  const text=titel+'.\n\nIn MITTE öffnen\n'+ziel+'\n\n'+ende.text
  const html=mailvorlage({
    ursprung,titel,rubrik:'MITTE OS',ueberschrift,einleitung,aktion:{ziel,label},ende
  })
  return {titel,text,html}
}

export function codemail(ursprung,zweck,code) {
  const titel='Dein Bestätigungscode'
  const registrierung=zweck==='registrieren'
  const ueberschrift=registrierung?'E-Mail bestätigen':'Passwort zurücksetzen'
  const einleitung='Gib diesen Code auf '+new URL(ursprung).host+' ein, um '+
    (registrierung?'deine Registrierung fortzusetzen.':'ein neues Passwort festzulegen.')
  const hinweis='Der Code gilt zehn Minuten. Gib ihn nicht weiter.'
  const ende=fusszeile(ursprung,'Du hast keinen Code angefordert? Dann kannst du diese E-Mail ignorieren. Angeforderte Sicherheitscodes senden wir unabhängig von deinen Benachrichtigungseinstellungen.',null)
  const text=[ueberschrift,einleitung,code,hinweis,ende.text].join('\n\n')
  const html=mailvorlage({ursprung,titel,rubrik:'Dein Konto bei MITTE',ueberschrift,einleitung,code,hinweis,ende})
  return {titel,text,html}
}
