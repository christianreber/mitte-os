import { subject } from './notifications.mjs'
import { footer, mailTemplate } from './mail-template.mjs'

// Only the type and target of the notification leave the workspace.
const notices={
  direkt:['Neue Direktnachricht','Ein Mitglied hat dir geschrieben. Antworte direkt in MITTE OS.','Nachrichten öffnen'],
  erwaehnung:['Du wurdest erwähnt','Ein Mitglied hat dich in einem Beitrag auf MITTE OS erwähnt.','Beitrag öffnen'],
  zuweisung:['Neue Aufgabe für dich','In MITTE OS findest du die Beschreibung deiner neuen Aufgabe.','Aufgabe öffnen'],
  antwort:['Neue Antwort','Zu einem Beitrag, an dem du beteiligt bist, gibt es eine neue Antwort.','Antwort lesen'],
  aufgabe:['Aufgabe aktualisiert','Eine Aufgabe, an der du beteiligt bist, hat sich geändert.','Aufgabe öffnen'],
  diskussion:['Neue Diskussion','Ein Mitglied hat eine Frage gestellt. Was denkst du darüber?','Zur Diskussion'],
  entscheidung:['Neue Entscheidung','Lies nach, was entschieden wurde und welche Gründe dafür sprachen.','Entscheidung lesen'],
  projekt:['Neues aus dem Projekt','In einem deiner Projekte hat sich etwas geändert.','Änderung ansehen'],
  feedback:['Neues Feedback','Ein Mitglied hat Feedback gegeben. Du kannst im Ticket antworten.','Feedback ansehen'],
  artikel:['Neuer Kommentar','Ein Mitglied hat einen Artikel in der Dokumentation kommentiert.','Zum Kommentar']
}

export function notificationMail(origin,kind,path) {
  const title=subject[kind]
  const [heading,introduction,label]=notices[kind]
  const target=origin+'/os/'+path
  const end=footer(origin,'Du erhältst diese Benachrichtigung als Mitglied von MITTE OS.')
  const text=title+'.\n\nIn MITTE öffnen\n'+target+'\n\n'+end.text
  const html=mailTemplate({
    ursprung: origin,titel: title,rubrik:'MITTE OS',ueberschrift: heading,einleitung: introduction,aktion:{ziel: target,label},ende: end
  })
  return {titel: title,text,html}
}

export function codeMail(origin,purpose,code) {
  const title='Dein Bestätigungscode'
  const registration=purpose==='registrieren'
  const heading=registration?'E-Mail bestätigen':'Passwort zurücksetzen'
  const introduction='Gib diesen Code auf '+new URL(origin).host+' ein, um '+
    (registration?'deine Registrierung fortzusetzen.':'ein neues Passwort festzulegen.')
  const notice='Der Code gilt zehn Minuten. Gib ihn nicht weiter.'
  const end=footer(origin,'Du hast keinen Code angefordert? Dann kannst du diese E-Mail ignorieren. Angeforderte Sicherheitscodes senden wir unabhängig von deinen Benachrichtigungseinstellungen.',null)
  const text=[heading,introduction,code,notice,end.text].join('\n\n')
  const html=mailTemplate({ursprung: origin,titel: title,rubrik:'Dein Konto bei MITTE',ueberschrift: heading,einleitung: introduction,code,hinweis: notice,ende: end})
  return {titel: title,text,html}
}
