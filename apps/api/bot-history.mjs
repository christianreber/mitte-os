// The text a provider receives from a conversation. Never transmit identifiers or email addresses.
const requestLimit=8000

// Attachments stay behind the sign-in. The provider only receives the link, never the file.
export function linked(content,origin) {
  return content.replace(/\]\((?:bild|video|pdf|md):([a-f0-9]{16})\)/g,(_,id)=>`](${origin}/api/bilder/${id})`)
    .replace(/\]\(\/os\//g,`](${origin}/os/`)
}

function section({time,name,bot,content,poll},origin) {
  const choice=poll?.optionen?.length?'\nUmfrage mit den Antworten: '+poll.optionen.join(' · '):''
  return `[${new Date(time).toISOString()}] ${name}${bot?' (Bot)':''}:\n${linked(content,origin)}${choice}\n\n`
}

export function introduction({bot,participants,request,origin,discussion}) {
  const text=linked(request.content,origin)
  const place=discussion?'in einer Diskussion in MITTE OS. Jede deiner Nachrichten erscheint dort als Beitrag, den alle Mitglieder lesen können.':
    'in einem privaten Gruppengespräch im Messenger von MITTE OS. Jede deiner Nachrichten erscheint dort für alle Beteiligten.'
  return `Du antwortest als „${bot}“ ${place}
Antworte kurz und auf Deutsch, wenn der Verlauf nichts anderes vorgibt. Verlinke Pull Requests. Frage nach, wenn etwas unklar ist.
Anhänge sind als Links angegeben und nur mit Anmeldung erreichbar. Bitte bei Bedarf um den Inhalt.

Auftrag von ${request.name}:
${text.length>requestLimit?text.slice(0,requestLimit)+' … (vollständig im Verlauf)':text}

Verlauf ${discussion?'der Diskussion, beginnend mit dem Startbeitrag':'des Gesprächs, älteste Nachricht zuerst'}. Beteiligte: ${participants.join(', ')}.

`
}
export const continuation='Neue Nachrichten aus dem Gespräch:\n\n'
export const discussionContinuation='Neue Beiträge aus der Diskussion:\n\n'

// Splits a long history without leaving anything out. "part" is the position in the next message.
export function bundle({head,messages,part=0,origin,limit}) {
  let text=head,until=0,open=part
  for (const [i,m] of messages.entries()) {
    const rest=section(m,origin).slice(i?0:part)
    const space=limit-text.length
    if (rest.length>space) {
      // Do not cut short messages while the bundle already contains something.
      if (i && rest.length<=limit/2) return {text,until,part:0,complete:false}
      let end=space
      // An emoji made of two code units stays together.
      if (/[\uD800-\uDBFF]/.test(rest[end-1])) end--
      return {text:text+rest.slice(0,end),until,part:(i?0:part)+end,complete:false}
    }
    text+=rest
    until=m.created
    open=0
  }
  return {text:text.trimEnd(),until,part:open,complete:true}
}
