const hinweisBetreff = {
  feedback: 'Neues Feedback zu MITTE OS',
  artikel: 'Neuer Kommentar zu einem Artikel',
  erwaehnung: 'Du wurdest erwähnt',
  zuweisung: 'Dir wurde eine Aufgabe zugewiesen',
  antwort: 'Es gibt eine neue Antwort',
  aufgabe: 'Eine Aufgabe wurde aktualisiert',
  diskussion: 'Eine neue Diskussion wurde eröffnet',
  entscheidung: 'Eine Entscheidung wurde festgehalten',
  projekt: 'Es gibt Neuigkeiten im Projekt'
}

const postThema = ziel => String(ziel || '').split('?')[0].split('/').slice(0, 2).join('/')

// Nur Kennungen für diese Sitzung merken. Derselbe Eingang kann sowohl im
// Hintergrund als auch kurz danach beim Einblenden der App gemeldet werden.
function neueNachrichten() {
  const bekannt = new Set()
  let konto, offen
  return function abgleichen(stand, aktiv) {
    const neu = []
    const wechsel = !stand || stand.konto !== konto
    if (wechsel) bekannt.clear()
    konto = stand?.konto
    for (const m of stand?.post || []) {
      if (!wechsel && !bekannt.has(m.id) && !(aktiv && stand.offen?.ziel === m.ziel)) neu.push(m)
      bekannt.add(m.id)
    }
    // Ein sichtbares Gespräch wird von der Website auch dann als gelesen behandelt,
    // wenn gerade eine andere App im Vordergrund ist.
    const jetzt = stand?.offen
    if (jetzt?.id) {
      if (!wechsel && !aktiv && offen?.ziel === jetzt.ziel && !bekannt.has(jetzt.id)) neu.push(jetzt)
      bekannt.add(jetzt.id)
    }
    offen = jetzt
    return neu
  }
}

function neueHinweise() {
  const bekannt = new Set()
  let konto
  return function abgleichen(stand, aktiv) {
    const neu = []
    const wechsel = !stand || stand.konto !== konto
    if (wechsel) bekannt.clear()
    konto = stand?.konto
    for (const h of stand?.hinweise || []) {
      if (!wechsel && !bekannt.has(h.id) && !(aktiv && stand.thema && postThema(h.ziel) === stand.thema)) neu.push(h)
      bekannt.add(h.id)
    }
    return neu
  }
}

function nachrichtMeldung(neu) {
  if (!neu.length) return null
  const gespraech = neu[0]?.ziel
  const pfad = gespraech && neu.every(m => m.ziel === gespraech) ? gespraech : 'nachrichten'
  return {
    text: neu.length === 1 ? 'Eine neue Nachricht' : neu.length + ' neue Nachrichten',
    pfad
  }
}

function hinweisMeldung(neu) {
  if (!neu.length) return null
  const thema = postThema(neu[0]?.ziel)
  const gleichesThema = thema && neu.every(h => postThema(h.ziel) === thema)
  const pfad = neu.length === 1
    ? neu[0].ziel
    : gleichesThema ? (neu.find(h => h.art === 'erwaehnung')?.ziel || neu[0].ziel) : 'start'
  return {
    text: neu.length === 1
      ? hinweisBetreff[neu[0].art] || 'Neuer Eintrag im Posteingang'
      : neu.length + ' neue Hinweise im Posteingang',
    pfad
  }
}

function hintergrund(sitzung, ort, melden, eintrag, hinweisEintrag) {
  let timer, anfrage, vergleich = ''
  async function laden() {
    const lauf = new AbortController()
    anfrage = lauf
    try {
      const antwort = await sitzung.fetch(ort + '/api/stand?posteingang=1' + vergleich, {
        credentials: 'include', redirect: 'error', cache: 'no-store',
        signal: AbortSignal.any([lauf.signal, AbortSignal.timeout(20000)])
      })
      if (lauf.signal.aborted) return
      if (antwort.status === 401) {
        stoppen()
        melden(null)
      } else if (antwort.status === 200) {
        const stand = await antwort.json()
        if (lauf.signal.aborted || !stand.konto || !Array.isArray(stand.post) || !stand.post.every(eintrag) ||
            (stand.hinweise !== undefined && (!Array.isArray(stand.hinweise) || (hinweisEintrag && !stand.hinweise.every(hinweisEintrag))))) return
        vergleich = '&' + new URLSearchParams({seit: stand.version, privat: stand.privat})
        melden(stand.post.length, stand)
      }
    } catch {
      // Bei Netzverlust den letzten bekannten Zähler behalten.
    } finally {
      if (!lauf.signal.aborted) timer = setTimeout(laden, 10000)
    }
  }
  function stoppen() {
    clearTimeout(timer)
    anfrage?.abort()
    vergleich = ''
  }
  return {starten() { stoppen(); timer = setTimeout(laden, 3000) }, stoppen}
}

module.exports = {hinweisBetreff, neueNachrichten, neueHinweise, nachrichtMeldung, hinweisMeldung, hintergrund}
