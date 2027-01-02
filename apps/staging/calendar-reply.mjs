import ICAL from 'ical.js'

// A response refers to exactly one event and one's own address. Message text,
// subject, links, and other attachments stay in the receiving service.
export function calendarReply(letter,target) {
  const from=letter.from.address.toLowerCase()
  const files=letter.attachments.filter(a=>a.mimeType==='text/calendar')
  if (!files.length) files.push(...letter.attachments.filter(a=>a.mimeType==='application/ics'))
  if (files.length!==1) return
  const {content,method}=files[0]
  if (content.byteLength>128*1024 || (method && method!=='REPLY')) return
  try {
    const calendar=new ICAL.Component(ICAL.parse(new TextDecoder().decode(content)))
    const single=(part,name)=>{
      const fields=part.getAllProperties(name)
      if (fields.length!==1) throw Error('Kalenderfeld fehlt oder ist mehrdeutig.')
      return fields[0]
    }
    if (calendar.name!=='vcalendar' || single(calendar,'method').getFirstValue()!=='REPLY') return
    const events=calendar.getAllSubcomponents('vevent')
    if (events.length!==1 || events[0].hasProperty('recurrence-id')) return
    const t=events[0],guest=single(t,'attendee')
    if (guest.getFirstValue().toLowerCase()!=='mailto:'+from ||
        single(t,'organizer').getFirstValue().toLowerCase()!=='mailto:'+target) return
    const choice=new Map([['ACCEPTED','ja'],['DECLINED','nein'],['TENTATIVE','vielleicht']]).get(guest.getParameter('partstat'))
    const id=/^([a-f0-9-]{36})@mitte\.de$/.exec(single(t,'uid').getFirstValue())?.[1]
    const sequence=t.hasProperty('sequence')?single(t,'sequence').getFirstValue():0
    const date=single(t,'dtstamp').getFirstValue()
    if (!choice || !id || !Number.isSafeInteger(sequence) || sequence<0 || !date.toICALString().endsWith('Z')) return
    return {art:'termin',id,folge: sequence,von: from,ziel: target,wahl: choice,stand:date.toJSDate().getTime()}
  } catch {
    // Discard foreign or damaged invitations.
    return undefined
  }
}
