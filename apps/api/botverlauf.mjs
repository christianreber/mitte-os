// Der Text, den ein Anbieter aus einem Gespräch erhält. Keine Kennungen oder E-Mail-Adressen übertragen.
const auftragsgrenze=8000

// Anhänge bleiben hinter der Anmeldung. Der Anbieter erhält nur den Link, nie die Datei.
export function verlinkt(inhalt,ursprung) {
  return inhalt.replace(/\]\((?:bild|video|pdf|md):([a-f0-9]{16})\)/g,(_,id)=>`](${ursprung}/api/bilder/${id})`)
    .replace(/\]\(\/os\//g,`](${ursprung}/os/`)
}

function abschnitt({zeit,name,bot,inhalt,umfrage},ursprung) {
  const wahl=umfrage?.optionen?.length?'\nUmfrage mit den Antworten: '+umfrage.optionen.join(' · '):''
  return `[${new Date(zeit).toISOString()}] ${name}${bot?' (Bot)':''}:\n${verlinkt(inhalt,ursprung)}${wahl}\n\n`
}

export function einleitung({bot,beteiligte,auftrag,ursprung,diskussion}) {
  const text=verlinkt(auftrag.inhalt,ursprung)
  const ort=diskussion?'in einer Diskussion in MITTE OS. Jede deiner Nachrichten erscheint dort als Beitrag, den alle Mitglieder lesen können.':
    'in einem privaten Gruppengespräch im Messenger von MITTE OS. Jede deiner Nachrichten erscheint dort für alle Beteiligten.'
  return `Du antwortest als „${bot}“ ${ort}
Antworte kurz und auf Deutsch, wenn der Verlauf nichts anderes vorgibt. Verlinke Pull Requests. Frage nach, wenn etwas unklar ist.
Anhänge sind als Links angegeben und nur mit Anmeldung erreichbar. Bitte bei Bedarf um den Inhalt.

Auftrag von ${auftrag.name}:
${text.length>auftragsgrenze?text.slice(0,auftragsgrenze)+' … (vollständig im Verlauf)':text}

Verlauf ${diskussion?'der Diskussion, beginnend mit dem Startbeitrag':'des Gesprächs, älteste Nachricht zuerst'}. Beteiligte: ${beteiligte.join(', ')}.

`
}
export const fortsetzung='Neue Nachrichten aus dem Gespräch:\n\n'
export const fortsetzungDiskussion='Neue Beiträge aus der Diskussion:\n\n'

// Teilt einen langen Verlauf, ohne etwas auszulassen. „teil“ ist die Stelle in der nächsten Nachricht.
export function paket({kopf,nachrichten,teil=0,ursprung,grenze}) {
  let text=kopf,bis=0,offen=teil
  for (const [i,m] of nachrichten.entries()) {
    const rest=abschnitt(m,ursprung).slice(i?0:teil)
    const platz=grenze-text.length
    if (rest.length>platz) {
      // Kurze Nachrichten nicht zerschneiden, solange schon etwas im Paket steht.
      if (i && rest.length<=grenze/2) return {text,bis,teil:0,fertig:false}
      let ende=platz
      // Ein Emoji aus zwei Zeichen bleibt zusammen.
      if (/[\uD800-\uDBFF]/.test(rest[ende-1])) ende--
      return {text:text+rest.slice(0,ende),bis,teil:(i?0:teil)+ende,fertig:false}
    }
    text+=rest
    bis=m.erstellt
    offen=0
  }
  return {text:text.trimEnd(),bis,teil:offen,fertig:true}
}
