import { fusszeile, knopf, portraet, rahmen, sicher } from './mailvorlage.mjs'

// Die Handlung beschreibt den Beitrag. Der Versandgrund hängt von der empfangenden Person ab.
const aktionen={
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
  pruefung:['hat dich um diese Überprüfung gebeten','Wirkung dokumentieren'],
  geschlossen:['hat die Diskussion abgeschlossen','Zur Diskussion'],
  geoeffnet:['hat die Diskussion wieder geöffnet','Zur Diskussion'],
  feedback:['hat Feedback gegeben','Zum Feedback']
}
const gruende={
  erwaehnung:'Du erhältst diese Mail, weil du erwähnt wurdest.',
  zuweisung:'Du erhältst diese Mail, weil dir die Aufgabe zugewiesen wurde.',
  aufgabe:'Du erhältst diese Mail, weil du an der Aufgabe beteiligt bist.',
  projekt:'Du erhältst diese Mail, weil du am Projekt mitarbeitest.',
  artikel:'Du erhältst diese Mail, weil du am Artikel oder den Kommentaren mitgewirkt hast.',
  antwort:'Du erhältst diese Mail, weil du an diesem Austausch beteiligt bist oder ihn abonniert hast.',
  entscheidung:'Du erhältst diese Mail als Mitglied von MITTE OS.',
  pruefung:'Du erhältst diese Mail, weil du für die Überprüfung zuständig bist.',
  feedback:'Du erhältst diese Mail, weil du Feedback verwaltest.'
}
const zeitformat=new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',dateStyle:'medium',timeStyle:'short'})

function betreff(typ,m,vorname) {
  if (typ==='direkt') return m.gruppe?'Neue Gruppennachricht in MITTE OS':'Neue Direktnachricht in MITTE OS'
  const nummer=m.objekt.startsWith('Aufgabe MIT-')?m.objekt.slice(8):''
  if (typ==='zuweisung') return 'Dir wurde '+nummer+' zugewiesen'
  if (typ==='pruefung') return 'Was hat die Entscheidung bewirkt?'
  if (typ==='kommentar' && nummer) return vorname+' hat '+nummer+' kommentiert'
  if (typ==='aufgabe' && m.wechsel?.[0]?.[0]==='Status') return nummer+' · '+m.wechsel[0][2]
  return vorname+' '+aktionen[typ][0]
}

function wortlaut(text,name) {
  const marke='@'+name
  const i=name?text.toLowerCase().indexOf(marke.toLowerCase()):-1
  if (i<0) return sicher(text)
  return sicher(text.slice(0,i))+'<strong style="color:#196858">'+sicher(text.slice(i,i+marke.length))+'</strong>'+sicher(text.slice(i+marke.length))
}

export function hinweismail(ursprung,h,m) {
  const typ=['direkt','erwaehnung','zuweisung'].includes(h.art)?h.art:m.typ
  const [handlung,label]=aktionen[typ]
  const direkt=typ==='direkt'
  const titelzeile=(m.titel||'').replace(/[\p{Cc}\s]+/gu,' ').trim()
  const vorname=m.name.split(' ')[0]
  const thema=betreff(typ,m,vorname)
  const markierung=typ==='erwaehnung'?h.empfaenger:null
  const titel=direkt?thema:thema+' · '+titelzeile
  const ziel=ursprung+'/os/'+(m.sammelziel??h.ziel)
  const sammlung=m.anzahl>1?m.anzahl+(direkt?' neue Nachrichten':' neue Erwähnungen')+' in fünf Minuten. Hier ist die letzte.':''
  const projekt=m.projekt?ursprung+'/os/projekt/'+m.projekt.id:''
  const kontext=projekt?`Projekt <a href="${sicher(projekt)}" style="color:#196858;text-underline-offset:3px">${sicher(m.projekt.titel)}</a> &nbsp; / &nbsp; `:''
  const objekt=direkt?(m.gruppe?'Gruppennachricht':'Direktnachricht'):m.objekt
  const datum=zeitformat.format(h.zeit)+' Uhr'
  const angaben=['zuweisung','aufgabeNeu'].includes(typ)?m.angaben:[]
  const wechsel=(m.wechsel||[]).filter(([feld])=>typ!=='zuweisung'||feld!=='Zuständig')
  let grund=gruende[h.art]
  if (direkt) grund=m.gruppe?'Antworte in MITTE OS. Deine Antwort geht an die ganze Gruppe.':'E-Mail-Antworten erreichen '+vorname+' nicht. Antworte über MITTE OS.'
  if (h.art==='diskussion') grund=projekt?gruende.projekt:'Du erhältst diese Mail als Mitglied von MITTE OS.'
  if (h.art==='antwort' && objekt.startsWith('Feedback')) grund='Du erhältst diese Mail, weil du am Ticket beteiligt bist oder Feedback verwaltest.'
  const ende=fusszeile(ursprung,grund)
  const anhang=m.anhang?m.anhang+' in MITTE OS':''
  const text=[objekt,sammlung,projekt && m.projekt.titel+' · '+projekt,titelzeile,
    [m.name,handlung].filter(Boolean).join(' ')+' · '+datum,m.ergebnis,m.text,anhang,
    ...wechsel.map(([feld,von,nach])=>nach?feld+' · '+von+' → '+nach:feld),
    ...angaben.map(p=>p.join(' · ')),label+' → '+ziel,ende.text].filter(Boolean).join('\n\n')
  const inhalt=`<div style="overflow-wrap:anywhere;word-break:break-word">
    ${sammlung?'<p>'+sicher(sammlung)+'</p>':''}
    ${titelzeile?`<h1 class="titel" style="font-size:29px;line-height:34px;letter-spacing:-1px;margin:21px 0 23px">${wortlaut(titelzeile,markierung)}</h1>`:'<div style="margin:20px 0 23px;border-top:1px solid #e9e5db"></div>'}
    <table width="100%" role="presentation" cellpadding="0" cellspacing="0"><tr>
      <td style="vertical-align:top;padding-right:13px" width="44">${portraet(m.name,m.foto && 'profil@mitte.de')}</td>
      <td style="font:15px/21px Arial;color:#555048"><strong style="font-size:${direkt?18:16}px;letter-spacing:-.25px;color:#1b1a18">${sicher(m.name)}</strong> ${handlung}<br>
      <span style="color:#706b62;font-size:13px">${datum}</span></td>
    </tr></table>
    ${m.ergebnis?`<p style="font-weight:bold;margin:17px 0 8px">${sicher(m.ergebnis)}</p>`:''}
    ${m.text?`<p style="margin:${m.ergebnis?0:16}px 0 0">${wortlaut(m.text,markierung)}</p>`:''}
    ${anhang?`<p style="color:#68625b;font-size:14px;margin:10px 0 0">${sicher(anhang)}</p>`:''}
    ${wechsel.map(([feld,von,nach])=>`<p style="margin:14px 0 0">${sicher(feld)}${nach?` &nbsp; <span style="color:#68625b">${sicher(von)}</span> → <strong style="color:#185b43">${sicher(nach)}</strong>`:''}</p>`).join('')}
    ${angaben.length?`<p style="border-top:1px solid #e6e1d8;padding-top:12px;margin:14px 0 0;font-size:14px">${angaben.map(([k,v])=>`<span style="color:#6e685e">${k}</span> &nbsp;${sicher(v)}`).join(' &nbsp; · &nbsp; ')}</p>`:''}
    <div style="margin-top:24px">${knopf({ziel,label})}</div>
  </div>`
  const html=rahmen({titel,vorschau:direkt?'Öffne dein Gespräch in MITTE OS.':titel,kurz:direkt,
    kontext:kontext+sicher(objekt),inhalt,ende})
  return {titel,text,html}
}
