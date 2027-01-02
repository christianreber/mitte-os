import { footer, button, portrait, frame, secure } from './mail-template.mjs'

const link=(target,label)=>`<a href="${secure(target)}" style="color:#196858;text-underline-offset:3px">${secure(label)}</a>`
const greeting='Für die Zukunft moderner Demokratien 🖖'
const overviews={
  fragen:'Alle offenen Diskussionen',entscheidungen:'Alle Entscheidungen',
  'aufgaben/fertig':'Alle erledigten Aufgaben',projekte:'Alle Projekte','aufgaben/mithelfen':'Alle Hilfegesuche'
}

function selection({uebersicht: overview,anzahl: count,links}) {
  if (overview==='fragen' && count>1) {
    if (!links[0].antworten) {
      return count>links.length?'Diese Woche sind '+count+' Diskussionen dazugekommen. Hier sind die fünf neuesten.':
        'Diese Diskussionen warten noch auf die erste Antwort.'
    }
    return count>links.length?'Von '+count+' aktiven Diskussionen zeigen wir die fünf mit den meisten neuen Antworten.':
      'Die Diskussionen mit den meisten neuen Antworten stehen oben.'
  }
  if (overview==='aufgaben/fertig' && count>links.length) {
    return 'Diese Woche haben wir '+count+' Aufgaben abgeschlossen. Hier sind die letzten fünf.'
  }
}

function welcome({beitritte: joinings,vorgestellt: introduced,gesamt: total}) {
  const fresh=joinings===1?'Diese Woche ist ein neues Mitglied dazugekommen.':'Diese Woche sind '+joinings+' neue Mitglieder dazugekommen.'
  const hallo=introduced===1?'Eine Person hat sich vorgestellt.':introduced+' Personen haben sich vorgestellt.'
  return [joinings && fresh,total>1 && 'Wir sind jetzt '+total+' Mitglieder.',introduced && hallo].filter(Boolean).join(' ')
}

function section(base,group,photos) {
  const {rubrik: category,links,anzahl: count,uebersicht: overview,punkte: points}=group
  const text=[category]
  let html=`<h2 style="margin:22px 0 10px;padding-top:16px;border-top:1px solid #e6e1d8;font-size:18px">${secure(category)}</h2>`
  const notice=selection(group)
  if (notice) {
    text.push(notice)
    html+=`<p style="margin:0 0 12px;color:#635f59;font-size:15px;line-height:22px">${secure(notice)}</p>`
  }
  if (points?.length) {
    text.push(...points.map(p=>'• '+p))
    html+=`<ul style="padding-left:20px;margin:0 0 12px">${points.map(p=>`<li style="margin:6px 0">${secure(p)}</li>`).join('')}</ul>`
  }
  const profiles=[]
  for (const entry of links) {
    const {ziel: target,titel: title,konto: account,foto: photo,neu: fresh,ohneAntwort: withoutReply}=entry
    const url=base+target
    if (account && target.startsWith('mitglieder/')) {
      profiles.push(entry)
    } else if (account) {
      const cid=photo?'profil-'+photos.push(photo)+'@mitte.de':null
      const info=[fresh && 'Neu dabei',withoutReply?'Noch ohne Antwort':'Vorstellung lesen'].filter(Boolean).join(' · ')
      text.push(title+' · '+info+' → '+url)
      html+=`<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        <td width="44" style="padding:6px 12px 6px 0"><a href="${secure(url)}" style="text-decoration:none" aria-label="Vorstellung von ${secure(title)}">${portrait(title,cid)}</a></td>
        <td style="padding:6px 0;line-height:21px"><strong>${link(url,title)}</strong><br>
          <span style="font-size:14px;color:${withoutReply?'#a32b18':'#635f59'}">${info}</span></td>
      </tr></table>`
    } else {
      const n=entry.antworten
      const info=!Number.isInteger(n)?'':n===0?'Neu':n===1?'1 Antwort':n+' Antworten'
      text.push(title+(info?' · '+info:'')+' → '+url)
      html+=`<p style="margin:7px 0">${link(url,title)}${info?` <span style="font-size:14px;color:#635f59;white-space:nowrap">· ${info}</span>`:''}</p>`
    }
  }
  if (count>links.length && overviews[overview]) {
    text.push(overviews[overview]+' → '+base+overview)
    html+=`<p style="margin:12px 0 0;font-size:14px">${link(base+overview,overviews[overview]+' →')}</p>`
  }
  if (profiles.length) {
    const label=group.vorgestellt?'Ebenfalls neu bei MITTE':'Neu bei MITTE'
    text.push(label,...profiles.map(p=>p.titel+' → '+base+p.ziel))
    html+=`<p style="margin:14px 0 3px;font-size:14px;color:#635f59">${label}</p>
      <p style="margin:0">${profiles.map(p=>link(base+p.ziel,p.titel)).join(' · ')}</p>`
  }
  return {text:text.join('\n'),html}
}

export function recapMail(origin,weeklyLetter,name,sections) {
  const base=origin+'/os/'
  const title=weeklyLetter?'Diese Woche bei MITTE':'Gestern bei MITTE'
  const salutation='Hallo '+(weeklyLetter?name.trim().split(/\s+/)[0]:name)+','
  const group=sections.find(a=>a.vorgestellt!==undefined)
  const preview=group?welcome(group):weeklyLetter?'Hier siehst du, was sich in der vergangenen Woche getan hat.':
    'Hier findest du die Neuigkeiten vom Vortag.'
  const introduction=salutation+' '+preview.charAt(0).toLowerCase()+preview.slice(1)
  const target=weeklyLetter?base+'neuigkeiten':base
  const label=weeklyLetter?'Zum Changelog':'MITTE OS öffnen'
  const kind=weeklyLetter?'Wochenrückblick':'Tagesrückblick'
  const end=footer(origin,'Du erhältst den '+kind+' als Mitglied von MITTE OS. Du kannst ihn jederzeit abbestellen.')
  const photos=[]
  const parts=sections.map(a=>section(base,a,photos))
  const text=[title,introduction,...parts.map(t=>t.text),label+' → '+target,
    weeklyLetter && greeting,end.text
  ].filter(Boolean).join('\n\n')
  const content=`<div style="overflow-wrap:anywhere;word-break:break-word">
    <h1 class="titel" style="font-size:32px;line-height:37px;letter-spacing:-1px;margin:24px 0 12px">${title}</h1>
    <p style="margin:0 0 22px">${secure(introduction)}</p>
    ${parts.map(t=>t.html).join('')}
    ${weeklyLetter?`<p style="margin:16px 0 0">${link(target,label+' →')}</p>
      <p style="margin:24px 0 0;padding-top:20px;border-top:1px solid #e6e1d8;font-weight:bold">${greeting}</p>`:
      `<div style="margin:26px 0 16px">${button({ziel: target,label})}</div>`}
  </div>`
  return {titel: title,text,html:frame({titel: title,vorschau: preview,inhalt: content,ende: end}),fotos: photos}
}
