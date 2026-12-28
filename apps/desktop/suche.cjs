// Steuerung der Suche auf der aktuellen Seite.
// Trennt Anfragenummern, Trefferstand und Schließen vom Fensteraufbau.
const maxBegriff = 500

function position(breite, hoehe) {
  const rand = 12
  const oben = 6
  const leiste = Math.min(352, Math.max(240, breite - 32))
  const width = Math.min(breite, leiste + rand * 2)
  const height = 42 + oben + rand
  const x = Math.max(0, Math.min(breite - width, breite - leiste - 16 - rand))
  const y = Math.max(0, Math.min(54, hoehe - height))
  return {x, y, width, height}
}

function seitensuche(web, melden) {
  let offen = false, begriff = '', anfrage = 0, aktiv = 0, treffer = 0, fertig = false

  function stand(fokus = false) {
    return {offen, begriff, aktiv, treffer, fertig, fokus}
  }

  web.on('found-in-page', (_ereignis, ergebnis) => {
    if (!offen || !begriff || !ergebnis || ergebnis.requestId !== anfrage) return
    aktiv = ergebnis.activeMatchOrdinal || 0
    treffer = ergebnis.matches || 0
    fertig = !!ergebnis.finalUpdate
    melden(stand())
  })

  function starten(neu) {
    aktiv = 0
    treffer = 0
    fertig = false
    anfrage = web.findInPage(begriff, {forward: true, findNext: neu})
  }

  function oeffnen() {
    const warOffen = offen
    offen = true
    if (!warOffen && begriff) starten(true)
    melden(stand(true))
  }

  function suchen(text) {
    if (!offen || typeof text !== 'string') return
    begriff = text.slice(0, maxBegriff)
    if (!begriff) {
      anfrage = 0
      aktiv = 0
      treffer = 0
      fertig = false
      web.stopFindInPage('clearSelection')
      melden(stand())
      return
    }
    starten(true)
    melden(stand())
  }

  function weiter(vorwaerts = true) {
    if (!offen) return oeffnen()
    if (!begriff) return melden(stand(true))
    anfrage = web.findInPage(begriff, {forward: !!vorwaerts, findNext: false})
  }

  function schliessen(fokusZurueck = true) {
    if (!offen) return
    offen = false
    anfrage = 0
    aktiv = 0
    treffer = 0
    fertig = false
    web.stopFindInPage('clearSelection')
    melden(stand())
    if (fokusZurueck) web.focus()
  }

  function zuruecksetzen() {
    if (!offen && !begriff) return
    begriff = ''
    if (offen) schliessen(false)
    else melden(stand())
  }

  return {oeffnen, suchen, weiter, schliessen, zuruecksetzen, offen: () => offen}
}

module.exports = {seitensuche, position}
