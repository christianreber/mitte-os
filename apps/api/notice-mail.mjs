import { footer, button, portrait, frame, secure } from './mail-template.mjs'

// The action describes the post. The reason for sending depends on the recipient.
const actions={
  direkt:['','In MITTE OS antworten'],
  kommentar:['hat kommentiert','Zum Kommentar'],
  antwort:['hat geantwortet','Zur Antwort'],
  erwaehnung:['hat dich erwähnt','Zur Erwähnung'],
  zuweisung:['hat dir diese Aufgabe zugewiesen','Aufgabe öffnen'],
  aufgabe:['hat die Aufgabe aktualisiert','Aufgabe öffnen'],
  aufgabeNeu:['hat eine Aufgabe erstellt','Aufgabe öffnen'],
  projekt:['hat das Projekt aktualisiert','Projekt öffnen'],
  projektNeu:['hat ein Projekt erstellt','Projekt öffnen'],
  diskussion:['hat die Diskussion eröffnet','Mitdiskutieren'],
  entscheidung:['hat die Entscheidung festgehalten','Zur Entscheidung'],
  geschlossen:['hat die Diskussion abgeschlossen','Zur Diskussion'],
  geoeffnet:['hat die Diskussion wieder geöffnet','Zur Diskussion'],
  feedback:['hat Feedback gegeben','Zum Feedback']
}
const reasons={
  erwaehnung:'Du erhältst diese Mail, weil du erwähnt wurdest.',
  zuweisung:'Du erhältst diese Mail, weil dir die Aufgabe zugewiesen wurde.',
  aufgabe:'Du erhältst diese Mail, weil du an der Aufgabe beteiligt bist.',
  projekt:'Du erhältst diese Mail, weil du am Projekt mitarbeitest.',
  artikel:'Du erhältst diese Mail, weil du am Artikel oder den Kommentaren mitgewirkt hast.',
  antwort:'Du erhältst diese Mail, weil du an diesem Austausch beteiligt bist oder ihn abonniert hast.',
  entscheidung:'Du erhältst diese Mail als Mitglied von MITTE OS.',
  feedback:'Du erhältst diese Mail, weil du Feedback verwaltest.'
}
const timeFormat=new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',dateStyle:'medium',timeStyle:'short'})

function subject(type,m,firstName) {
  if (type==='direkt') return m.gruppe?'Neue Gruppennachricht in MITTE OS':'Neue Direktnachricht in MITTE OS'
  const number=m.objekt.startsWith('Aufgabe MIT-')?m.objekt.slice(8):''
  if (type==='zuweisung') return 'Dir wurde '+number+' zugewiesen'
  if (type==='kommentar' && number) return firstName+' hat '+number+' kommentiert'
  if (type==='aufgabe' && m.wechsel?.[0]?.[0]==='Status') return number+' · '+m.wechsel[0][2]
  return firstName+' '+actions[type][0]
}

function wording(text,name) {
  const marker='@'+name
  const i=name?text.toLowerCase().indexOf(marker.toLowerCase()):-1
  if (i<0) return secure(text)
  return secure(text.slice(0,i))+'<strong style="color:#196858">'+secure(text.slice(i,i+marker.length))+'</strong>'+secure(text.slice(i+marker.length))
}

export function noticeMail(origin,h,m) {
  const type=['direkt','erwaehnung','zuweisung'].includes(h.art)?h.art:m.typ
  const [action,label]=actions[type]
  const direct=type==='direkt'
  const titleLine=(m.titel||'').replace(/[\p{Cc}\s]+/gu,' ').trim()
  const firstName=m.name.split(' ')[0]
  const topic=subject(type,m,firstName)
  const marking=type==='erwaehnung'?h.empfaenger:null
  const title=direct?topic:topic+' · '+titleLine
  const target=origin+'/os/'+(m.sammelziel??h.ziel)
  const collection=m.anzahl>1?m.anzahl+(direct?' neue Nachrichten':' neue Erwähnungen')+' in fünf Minuten. Hier ist die letzte.':''
  const project=m.projekt?origin+'/os/projekt/'+m.projekt.id:''
  const context=project?`Projekt <a href="${secure(project)}" style="color:#196858;text-underline-offset:3px">${secure(m.projekt.titel)}</a> &nbsp; / &nbsp; `:''
  const object=direct?(m.gruppe?'Gruppennachricht':'Direktnachricht'):m.objekt
  const date=timeFormat.format(h.zeit)+' Uhr'
  const details=['zuweisung','aufgabeNeu'].includes(type)?m.angaben:[]
  const change=(m.wechsel||[]).filter(([field])=>type!=='zuweisung'||field!=='Zuständig')
  let reason=reasons[h.art]
  if (direct) reason=m.gruppe?'Antworte in MITTE OS. Deine Antwort geht an die ganze Gruppe.':'E-Mail-Antworten erreichen '+firstName+' nicht. Antworte über MITTE OS.'
  if (h.art==='diskussion') reason=project?reasons.projekt:'Du erhältst diese Mail als Mitglied von MITTE OS.'
  if (h.art==='antwort' && object.startsWith('Feedback')) reason='Du erhältst diese Mail, weil du am Ticket beteiligt bist oder Feedback verwaltest.'
  const end=footer(origin,reason)
  const attachment=m.anhang?m.anhang+' in MITTE OS':''
  const text=[object,collection,project && m.projekt.titel+' · '+project,titleLine,
    [m.name,action].filter(Boolean).join(' ')+' · '+date,m.ergebnis,m.text,attachment,
    ...change.map(([field,from,after])=>after?field+' · '+from+' → '+after:field),
    ...details.map(p=>p.join(' · ')),label+' → '+target,end.text].filter(Boolean).join('\n\n')
  const content=`<div style="overflow-wrap:anywhere;word-break:break-word">
    ${collection?'<p>'+secure(collection)+'</p>':''}
    ${titleLine?`<h1 class="titel" style="font-size:29px;line-height:34px;letter-spacing:-1px;margin:21px 0 23px">${wording(titleLine,marking)}</h1>`:'<div style="margin:20px 0 23px;border-top:1px solid #e9e5db"></div>'}
    <table width="100%" role="presentation" cellpadding="0" cellspacing="0"><tr>
      <td style="vertical-align:top;padding-right:13px" width="44">${portrait(m.name,m.foto && 'profil@mitte.de')}</td>
      <td style="font:15px/21px Arial;color:#555048"><strong style="font-size:${direct?18:16}px;letter-spacing:-.25px;color:#1b1a18">${secure(m.name)}</strong> ${action}<br>
      <span style="color:#706b62;font-size:13px">${date}</span></td>
    </tr></table>
    ${m.ergebnis?`<p style="font-weight:bold;margin:17px 0 8px">${secure(m.ergebnis)}</p>`:''}
    ${m.text?`<p style="margin:${m.ergebnis?0:16}px 0 0">${wording(m.text,marking)}</p>`:''}
    ${attachment?`<p style="color:#68625b;font-size:14px;margin:10px 0 0">${secure(attachment)}</p>`:''}
    ${change.map(([field,from,after])=>`<p style="margin:14px 0 0">${secure(field)}${after?` &nbsp; <span style="color:#68625b">${secure(from)}</span> → <strong style="color:#185b43">${secure(after)}</strong>`:''}</p>`).join('')}
    ${details.length?`<p style="border-top:1px solid #e6e1d8;padding-top:12px;margin:14px 0 0;font-size:14px">${details.map(([k,v])=>`<span style="color:#6e685e">${k}</span> &nbsp;${secure(v)}`).join(' &nbsp; · &nbsp; ')}</p>`:''}
    <div style="margin-top:24px">${button({ziel: target,label})}</div>
  </div>`
  const html=frame({titel: title,vorschau:direct?'Öffne dein Gespräch in MITTE OS.':title,kurz:direct,
    kontext:context+secure(object),inhalt: content,ende: end})
  return {titel: title,text,html}
}
