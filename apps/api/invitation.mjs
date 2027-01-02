import { footer, mailTemplate } from './mail-template.mjs'

// Preview, HTML mail, and text version use the same content and the same target.
export function invitation(origin,name) {
  const title='Deine Einladung zu MITTE'
  const target=origin+'/einladung'
  const introduction=name+' lädt dich ein, an MITTE mitzuarbeiten.'
  const idea='Wie können mehr Menschen politische Entscheidungen mitgestalten? Bei MITTE entwickeln wir dafür gemeinsam Software, deren Code allen offensteht.'
  const onboarding='In MITTE OS kannst du eine Frage stellen, einen Entwurf kommentieren oder eine Aufgabe übernehmen. Dafür brauchst du keine Programmierkenntnisse.'
  const notice='Registriere dich mit der E-Mail-Adresse, an die diese Einladung ging. Halte ein Profilfoto, deinen Ort und eine Authenticator-App für den zweiten Anmeldefaktor bereit. Du kannst den QR-Code am Computer anzeigen oder den Schlüssel auf deinem Smartphone eingeben.'
  const end=footer(origin,'Du hast keine Einladung erwartet? Dann kannst du diese E-Mail einfach ignorieren.',
    'Nach der Anmeldung Benachrichtigungen verwalten')
  const text=['Willkommen bei MITTE.',introduction,idea,onboarding,'Einladung annehmen → '+target,notice,end.text].join('\n\n')
  const html=mailTemplate({
    ursprung: origin,titel: title,rubrik:'Einladung zu MITTE OS',ueberschrift:'Willkommen bei MITTE.',
    einleitung: introduction,absaetze:[idea,onboarding],aktion:{ziel: target,label:'Einladung annehmen'},hinweis: notice,ende: end,
    bild:{quelle:origin+'/medien/mitte-os.png',text:'Beispiel aus MITTE OS – so diskutieren Mitglieder offene Fragen.'}
  })
  return {titel: title,text,html}
}
