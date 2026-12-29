// Gemeinsame Regeln für den Chat im Browser und auf dem Server.
// Gruppierung, Vorschaulänge und Auswahl der Reaktionen folgen den Chat-Bausteinen von coss ui.
const chatregeln = (() => {
  const reaktionen = {
    '👍':'Daumen hoch', '❤️':'Herz', '😂':'Lachen', '😮':'Überrascht', '😢':'Traurig', '🙏':'Danke'
  }
  const pause = 10*60*1000
  const vorschau = 500

  const tag = zeit => {
    const d = new Date(zeit)
    return [d.getFullYear(),d.getMonth()+1,d.getDate()].map(n => String(n).padStart(2,'0')).join('-')
  }
  function tagesname(zeit,jetzt=Date.now()) {
    const heute = new Date(jetzt), gestern = new Date(jetzt)
    gestern.setDate(gestern.getDate()-1)
    if (tag(zeit)===tag(heute)) return 'Heute'
    if (tag(zeit)===tag(gestern)) return 'Gestern'
    const d = new Date(zeit)
    return d.toLocaleDateString('de-DE',{weekday:'long',day:'numeric',month:'long',
      ...d.getFullYear()!==heute.getFullYear() && {year:'numeric'}})
  }

  // Aufeinanderfolgende Nachrichten einer Person bilden eine Gruppe. Ein neuer Tag, eine
  // längere Pause, ein Anruf oder die Linie „Ab hier neu“ beginnt eine neue Gruppe.
  function gliedern(verlauf,neuAb) {
    const zeilen = verlauf.map((m,i) => {
      const davor = verlauf[i-1]
      const neuerTag = !davor || tag(davor.zeit)!==tag(m.zeit)
      const neu = !!neuAb && m.id===neuAb
      const erste = neuerTag || neu || davor.von!==m.von || !!m.anruf || !!davor.anruf || m.zeit-davor.zeit>pause
      return {m,neuerTag,neu,erste}
    })
    zeilen.forEach((z,i) => { z.letzte = zeilen[i+1]?.erste ?? true })
    return zeilen
  }

  // Lang ist eine Nachricht nach Zeichen oder nach Zeilen. Gekürzt wird nur die Anzeige.
  // So bleiben Absätze, Erwähnungen und Links vollständig erhalten.
  const lang = inhalt => inhalt.length>vorschau || inhalt.split('\n').length>12

  return {reaktionen,tag,tagesname,gliedern,lang}
})()

if (typeof module !== 'undefined') module.exports = chatregeln
