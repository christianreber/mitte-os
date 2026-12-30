// Dieselben Regeln für die Webansicht und für den Hintergrundabgleich mit dem Server.
const nachrichtenregeln = (() => {
  const direkt = name => 'nachrichten/mitglied-' + encodeURIComponent(name)
  const namenliste = new Intl.ListFormat('de')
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
  const kommentarNummer = h => Number(new URLSearchParams(String(h?.ziel || '').split('?')[1]).get('kommentar'))

  function istNeuHinweis(konto, h) {
    if (!h || !Object.hasOwn(hinweisBetreff, h.art)) return false
    const p = konto?.persoenlich || {}
    const id = String(h.id)
    if (p.post?.includes(id)) return false
    // Nur vor der Umstellung war auch der Lesefortschritt eine Bestätigung.
    // Eine spätere Erwähnung im selben Beitrag bleibt ein eigener Hinweis.
    if (h.art === 'antwort' || h.art === 'diskussion') {
      const [bereich, kennung] = postThema(h.ziel).split('/')
      const alt = p.frueherGelesen ?? p.gelesen
      const gelesen = bereich === 'frage' && alt?.[kennung]
      if (gelesen && (h.art === 'diskussion' || gelesen >= (kommentarNummer(h) || Infinity))) return false
    }
    return true
  }

  function offeneHinweise(konto, liste = []) {
    return (liste || []).filter(h => istNeuHinweis(konto, h)).slice(0, 100)
      .map(({id, art, ziel}) => ({id: String(id), art, ziel}))
  }

  // Ein Gespräch gehört genau diesem Personenkreis, unabhängig von Absender und Reihenfolge.
  function gespraeche(konto, nachrichten, namen, offen) {
    const ich = konto.name
    const raeume = new Map()
    for (const name of namen) {
      if (name !== ich) raeume.set(JSON.stringify([name]), {name, an:[name], ziel:direkt(name), verlauf:[], neu:[]})
    }
    for (const m of nachrichten) {
      // Ein Bot antwortet als Gast. Die Nachricht nennt alle Beteiligten, der Kreis bleibt ohne den Bot.
      const gast = m.bot==='gast'
      const gruppe = Array.isArray(m.an) && !(gast && m.an.length===2)
      const alle = gast ? [m.an].flat() : gruppe ? [m.von,...m.an] : [m.von,m.an]
      if (!alle.includes(ich)) continue
      const an = alle.filter(n=>n!==ich).sort()
      const key = JSON.stringify(an)
      if (gruppe && !raeume.has(key)) {
        const name = an.length<=3 ? namenliste.format(an) : an.slice(0,2).join(', ')+' und '+(an.length-2)+' weitere'
        raeume.set(key,{name,an,ziel:'nachrichten/gruppe-'+m.id,start:m.id,verlauf:[],neu:[],eingang:0})
      }
      const g = raeume.get(key)
      if (!g) continue
      // Beim gleichzeitigen Start derselben Runde bleibt auch der zuvor geöffnete Link gültig.
      if (gruppe && offen==='nachrichten/gruppe-'+m.id) g.ziel=offen
      g.verlauf.push(m)
      if (m.von===ich) continue
      if (gast && !gruppe) {
        // Direkte Gespräche zählen nur Gastantworten. Eigene Lesevermerke gehören den beiden Mitgliedern.
        g.gaststart ??= m.id
        g.gasteingang = (g.gasteingang||0)+1
        if (g.gasteingang>(konto.persoenlich?.gruppen?.[g.gaststart]||0)) g.neu.push(m)
        continue
      }
      if (gruppe) g.eingang++
      const neu = gruppe ? g.eingang>(konto.persoenlich?.gruppen?.[g.start]||0) : !m.gelesen.includes(ich)
      if (neu) g.neu.push(m)
    }
    return [...raeume.values()]
  }

  function lesestand(konto, raeume, aktuell, hinweisliste, thema) {
    const post = []
    let offen
    for (const g of raeume) {
      const ziel = g.ziel
      if (ziel === aktuell) {
        const letzte = g.verlauf.at(-1)
        offen = {ziel, id: letzte?.von === konto.name ? undefined : letzte?.id}
      } else {
        for (const m of g.neu) post.push({id:m.id, ziel})
      }
    }
    const ergebnis = {konto:konto.id, post, offen}
    if (hinweisliste !== undefined) ergebnis.hinweise = offeneHinweise(konto, hinweisliste)
    if (thema) ergebnis.thema = thema
    return ergebnis
  }

  // An die App gehen ausschließlich Kennungen, Sprungziele und Versionsstände.
  function posteingang(profil, nachrichten, namen, version, hinweisliste = []) {
    const raeume = gespraeche(profil, nachrichten, namen)
    const {konto, post} = lesestand(profil, raeume)
    return {
      konto, post, hinweise: offeneHinweise(profil, hinweisliste),
      version, privat: profil.persoenlich?.stand || 0
    }
  }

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
        if (!wechsel && !bekannt.has(h.id) && !(aktiv && stand.thema && postThema(h.ziel) === stand.thema)) {
          neu.push(h)
        }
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

  return {
    direkt, gespraeche, lesestand, posteingang, hinweisBetreff, postThema, kommentarNummer,
    istNeuHinweis, offeneHinweise, neueNachrichten, neueHinweise, nachrichtMeldung, hinweisMeldung
  }
})()

if (typeof module !== 'undefined') module.exports = nachrichtenregeln
