import {randomUUID} from 'node:crypto'
import ICAL from 'ical.js'
import {receiver} from '../apps/staging/inbox.mjs'
import {calendarMail} from '../apps/api/delivery.mjs'
import {secure} from '../apps/api/mail-template.mjs'

// Only for the isolated preview. The reply passes through the same receiver as a calendar mail.
export function testReply(letter,choice,time=Date.now(),from=letter.mail,target=letter.optionen.antwort) {
  const t=new ICAL.Component(ICAL.parse(letter.optionen.kalender)).getFirstSubcomponent('vevent')
  const date=new Date(time).toISOString().replace(/[-:]|\.\d{3}/g,'')
  const content=['From: '+from,'To: '+target,'Content-Type: text/calendar; charset=UTF-8; method=REPLY','',
    'BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//MITTE//Test//DE','METHOD:REPLY','BEGIN:VEVENT',
    'UID:'+t.getFirstPropertyValue('uid'),'SEQUENCE:'+t.getFirstPropertyValue('sequence'),'DTSTAMP:'+date,
    'ORGANIZER:mailto:'+target,'ATTENDEE;PARTSTAT='+choice+':mailto:'+from,'END:VEVENT','END:VCALENDAR',''].join('\r\n')
  const pass={status:'PASS'}
  const ses={mail:{messageId:randomUUID(),timestamp:new Date(time).toISOString()},receipt:{recipients:[target],dmarcVerdict:pass,dkimVerdict:pass,spamVerdict:pass,virusVerdict:pass}}
  return {ses,roh:Buffer.from(content)}
}

export function eventMailbox(mails,secret,place) {
  return async({profil: profile,url,html,antwort: reply,weiter: next,res,formular: form})=>{
    const target=place()
    if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(target)) return reply(403)
    const my=mails.filter(p=>p.mail===profile.mail && (p.optionen?.kalender || p.optionen?.hinweis))
    const nr=form?.get('nr')??url.searchParams.get('nr')
    if (nr!==null) {
      const letter=my[Number(nr)]
      if (!letter) return reply(404)
      if (!letter.optionen.kalender) return form || url.searchParams.has('datei')?reply(400):html(letter.html)
      if (form) {
        const choice=form.get('wahl')
        if (!['ACCEPTED','DECLINED','TENTATIVE'].includes(choice) || !letter.optionen.kalender.includes('RSVP=TRUE')) return reply(400)
        const {ses,roh: raw}=testReply(letter,choice)
        const dispatch=await receiver(ses,raw,secret,true)
        if (!dispatch) return reply(400)
        const r=await fetch(target+'/api/termine/kalenderantwort',{method:'POST',redirect:'error',
          headers:{Origin:url.origin,'Content-Type':'application/json'},body:JSON.stringify(dispatch)})
        if (!r.ok) return reply(r.status,'Die Kalenderantwort konnte nicht verarbeitet werden.')
        return next(url.pathname+'?antwort=1')
      }
      if (!url.searchParams.has('datei')) return html(letter.html)
      const data=await calendarMail(letter.mail,letter.titel,letter.text,letter.html,letter.optionen.kalender,
        letter.optionen.antwort,'MITTE Test <updates@example.org>')
      res.setHeader('Content-Disposition','attachment; filename="einladung.eml"')
      return reply(200,data,'message/rfc822')
    }
    const seen=new Set()
    const messages=my.map((letter,i)=>({brief: letter,i})).reverse().map(({brief: letter,i})=>{
      if (!letter.optionen.kalender) return `<article><h2>${secure(letter.titel)}</h2>
        <a href="?nr=${i}">E-Mail öffnen</a></article>`
      const t=new ICAL.Component(ICAL.parse(letter.optionen.kalender)).getFirstSubcomponent('vevent')
      const uid=t.getFirstPropertyValue('uid')
      const current=!seen.has(uid)
      seen.add(uid)
      const time=t.getFirstPropertyValue('dtstart').toJSDate().toLocaleString('de-DE',{dateStyle:'long',timeStyle:'short'})
      return `<article>
        <h2>${secure(letter.titel)}</h2>
        <p>${time} Uhr${current?'':' · Frühere Fassung'}</p>
        ${current && letter.optionen.kalender.includes('RSVP=TRUE')?`<form method="post">
          <input type="hidden" name="nr" value="${i}">
          <p>Kalenderantwort simulieren</p>
          <button name="wahl" value="ACCEPTED">Zusagen</button>
          <button name="wahl" value="TENTATIVE">Vielleicht</button>
          <button name="wahl" value="DECLINED">Ablehnen</button>
        </form>`:''}
        <nav><a href="?nr=${i}">E-Mail öffnen</a><a href="?nr=${i}&amp;datei">E-Mail laden (.eml)</a>
        <a href="/os/termine/${secure(uid.split('@')[0])}">Zum Termin →</a></nav>
      </article>`
    }).join('')
    return html(`<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>Lokales Testpostfach · MITTE OS</title><style>
      body{max-width:640px;margin:6vh auto;padding:0 20px;font:15px/1.5 system-ui;color:#191919;background:#faf7ef}
      h1,h2{font-weight:550;letter-spacing:-.02em;margin-bottom:4px}h2{font-size:18px}
      a{color:#16754c;text-decoration:none}article{padding:10px 0 24px;border-top:1px solid #0002;overflow-wrap:anywhere}
      p{margin:4px 0 12px;color:#606060}nav{display:flex;flex-wrap:wrap;gap:8px 18px;font-size:14px}
      form{margin:18px 0}form p{font-size:13px;margin:0 0 6px}
      button{cursor:pointer;padding:8px 12px;font:inherit;border:1px solid #0002;border-radius:10px;background:white}
      button:first-of-type{background:#16754c;color:white}</style>
      <a href="/os/termine">← Alle Termine</a><h1>Testpostfach</h1>
      <p>${secure(profile.mail)} · Lokale Benachrichtigungen und Kalendereinladungen. Kein echter Versand.</p>
      ${url.searchParams.has('antwort')?'<p role="status">Kalenderantwort übermittelt. Den aktuellen Stand siehst du im Termin.</p>':''}
      ${messages||'<p>Noch keine E-Mails.</p>'}</html>`)
  }
}
