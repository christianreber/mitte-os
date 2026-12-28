// Optionale Systembenachrichtigungen im Browser (getrennt für Nachrichten und Posteingang).
// In der Desktop-App übernimmt der Hauptprozess die nativen Mitteilungen.
const systemhinweise = (() => {
  const einstellungSchluessel = konto => 'mitte-systemhinweise-' + konto
  const gesehenSchluessel = konto => 'mitte-systemhinweise-gesehen-' + konto
  const abrufSchluessel = konto => 'mitte-systemhinweise-abruf-' + konto
  const nachrichtenAbgleich = nachrichtenregeln.neueNachrichten()
  const postAbgleich = nachrichtenregeln.neueHinweise()
  const kanal = typeof BroadcastChannel === 'function' ? new BroadcastChannel('mitte-systemhinweise') : null
  const geteilt = {nachrichten: new Set(), posteingang: new Set()}
  let aktuellesKonto, nachrichtMitteilung, postMitteilung
  let letzteNachrichten = 0, letzteHinweise = 0
  let timer, anfrage, vergleich = '', eigenerAbruf
  let oeffnenVorgang = 0, sichtbarkeitAbbrechen

  kanal?.addEventListener('message', e => {
    const daten = e.data
    if (!daten || daten.konto !== aktuellesKonto) return
    if (daten.abgemeldet) return zuruecksetzen(false)
    for (const art of Object.keys(geteilt)) {
      if (Array.isArray(daten[art]) && aktiv(art, daten.konto)) {
        for (const id of daten[art]) geteilt[art].add(id)
      }
    }
  })

  const unterstuetzt = () => !inDesktopApp() && typeof Notification === 'function'

  function lesen(konto = profil().id) {
    if (!konto) return {nachrichten: false, posteingang: false}
    try {
      const roh = localStorage.getItem(einstellungSchluessel(konto))
      const werte = roh ? JSON.parse(roh) : null
      return {
        nachrichten: werte?.nachrichten === true,
        posteingang: werte?.posteingang === true
      }
    } catch {
      return {nachrichten: false, posteingang: false}
    }
  }

  function speichern(konto, werte) {
    if (!konto) return false
    try {
      const schluessel = einstellungSchluessel(konto)
      const wert = JSON.stringify(werte)
      localStorage.setItem(schluessel, wert)
      return localStorage.getItem(schluessel) === wert
    } catch {
      return false
    }
  }

  function aktiv(art, konto = profil().id) {
    return unterstuetzt() && Notification.permission === 'granted' && lesen(konto)[art]
  }

  function irgendwasAktiv(konto = profil().id) {
    return aktiv('nachrichten', konto) || aktiv('posteingang', konto)
  }

  function gesehenLesen(konto) {
    try {
      const roh = localStorage.getItem(gesehenSchluessel(konto))
      const werte = roh ? JSON.parse(roh) : null
      return {
        nachrichten: Array.isArray(werte?.nachrichten) ? werte.nachrichten : [],
        posteingang: Array.isArray(werte?.posteingang) ? werte.posteingang : []
      }
    } catch {
      return {nachrichten: [], posteingang: []}
    }
  }

  function gesehenSpeichern(konto, daten) {
    try {
      localStorage.setItem(gesehenSchluessel(konto), JSON.stringify({
        nachrichten: daten.nachrichten.slice(-200),
        posteingang: daten.posteingang.slice(-200)
      }))
    } catch { /* Speicher optional. */ }
  }

  function zwischenspeicherLeeren(konto) {
    if (!konto) return
    try {
      localStorage.removeItem(gesehenSchluessel(konto))
      localStorage.removeItem(abrufSchluessel(konto))
    } catch { /* Der Browser sperrt den Speicher. */ }
  }

  // Der Anfangsbestand gehört nur diesem Tab. Andere Tabs erfahren ausschließlich
  // von tatsächlich angezeigten Meldungen oder einem aktiv gelesenen Ziel.
  function melden({konto, version}, art, neu, gelesen, bauen) {
    if ((!neu.length && !gelesen.length) || !aktiv(art, konto)) return
    const stand = gesehenLesen(konto)
    const bekannt = new Set([...stand[art], ...geteilt[art]])
    const frisch = neu.filter(e => e.id && !bekannt.has(e.id))
    const ids = new Set(gelesen.filter(id => id && !bekannt.has(id)))
    if (frisch.length && zeigen(art, bauen(frisch), konto, version)) {
      for (const e of frisch) ids.add(e.id)
    }
    if (!ids.size) return
    for (const id of ids) {
      geteilt[art].add(id)
      stand[art].push(id)
    }
    gesehenSpeichern(konto, stand)
    try { kanal?.postMessage({konto, [art]: [...ids]}) } catch {}
  }

  function gesichert(konto, arbeit) {
    if (navigator.locks?.request) {
      void navigator.locks.request('mitte-systemhinweise-' + konto, arbeit).catch(() => {})
    } else {
      arbeit()
    }
  }

  function schliessen(art) {
    if (!art || art === 'nachrichten') {
      nachrichtMitteilung?.close()
      nachrichtMitteilung = undefined
    }
    if (!art || art === 'posteingang') {
      postMitteilung?.close()
      postMitteilung = undefined
    }
  }

  const geschuetzt = '#konto-formular[data-geaendert], #release-editor[open], #nachweis:not(:empty), #passkey-bestaetigung:not([hidden]), #aufgabenstart[open], .termin-dialog[open], [data-terminantwort][data-eingabe], .umfragedialog[open], .schreibfeld[aria-busy="true"]'

  function schutzHinweis() {
    // Derselbe Bereich zeigt vor den Codes das Formular zur Bestätigung.
    const codes = !!document.querySelector('#nachweis pre')
    hinweis(codes
      ? 'Bitte sichere zuerst die angezeigten Codes. Das Ziel findest du danach im Posteingang oder in den Nachrichten.'
      : 'Bitte schließe zuerst deine Eingabe ab. Das Ziel findest du danach im Posteingang oder in den Nachrichten.')
  }

  async function oeffnen(pfad, konto, mindestversion) {
    const vorgang = ++oeffnenVorgang
    sichtbarkeitAbbrechen?.()
    if (document.hidden) {
      await new Promise(resolve => {
        const fertig = () => {
          clearTimeout(frist)
          document.removeEventListener('visibilitychange', pruefen)
          if (sichtbarkeitAbbrechen === fertig) sichtbarkeitAbbrechen = undefined
          resolve()
        }
        const pruefen = () => { if (!document.hidden) fertig() }
        const frist = setTimeout(fertig, 5000)
        sichtbarkeitAbbrechen = fertig
        document.addEventListener('visibilitychange', pruefen)
      })
    }
    if (vorgang !== oeffnenVorgang || document.hidden || verlassen || (konto && profil().id !== konto)) return
    if (document.querySelector(geschuetzt)) return schutzHinweis()
    if (mindestversion > version) {
      const ende = Date.now() + 3000
      let versuche = 0
      while (mindestversion > version && Date.now() < ende && versuche < 2) {
        if (vorgang !== oeffnenVorgang || document.hidden || verlassen || (konto && profil().id !== konto)) return
        if (document.querySelector(geschuetzt)) return schutzHinweis()
        if (liest) {
          await liest
          continue
        }
        if (ausstehend) {
          await new Promise(resolve => setTimeout(resolve, 100))
          continue
        }
        versuche++
        const lauf = aktualisieren()
        if (!lauf) break
        await lauf
        if (fehlerpause) break
      }
      if (vorgang !== oeffnenVorgang || document.hidden || verlassen || (konto && profil().id !== konto)) return
      if (document.querySelector(geschuetzt)) return schutzHinweis()
      if (mindestversion > version) {
        return hinweis('Das Ziel ist noch nicht geladen. Öffne es nach dem Abgleich im Posteingang oder in den Nachrichten.')
      }
    }
    navigieren(pfad)
  }

  function zeigen(art, meldung, konto, mindestversion) {
    if (!meldung || !aktiv(art, konto)) return
    const vorher = art === 'nachrichten' ? nachrichtMitteilung : postMitteilung
    vorher?.close()
    const symbol = document.querySelector('link[rel=icon]')?.href
    try {
      const hinweis = new Notification('MITTE OS', {
        body: meldung.text,
        tag: 'mitte-' + art + '-' + konto,
        ...(symbol ? {icon: symbol} : {})
      })
      if (art === 'nachrichten') nachrichtMitteilung = hinweis
      else postMitteilung = hinweis
      hinweis.onclick = () => {
        window.focus()
        hinweis.close()
        return oeffnen(meldung.pfad, konto, mindestversion)
      }
      hinweis.onclose = () => {
        if (art === 'nachrichten' && nachrichtMitteilung === hinweis) nachrichtMitteilung = undefined
        if (art === 'posteingang' && postMitteilung === hinweis) postMitteilung = undefined
      }
    } catch { return false }
    return true
  }

  function abgleichen(stand, ausHintergrund = false) {
    if (inDesktopApp() || verlassen) return
    if (!stand?.konto) {
      zuruecksetzen()
      return
    }
    if (aktuellesKonto && stand.konto !== aktuellesKonto) zuruecksetzen()
    aktuellesKonto = stand.konto
    const aktivJetzt = !document.hidden && document.hasFocus()
    letzteNachrichten = (stand.post || []).length
    letzteHinweise = (stand.hinweise || []).length
    if (!letzteNachrichten && aktivJetzt) schliessen('nachrichten')
    if (!letzteHinweise && aktivJetzt) schliessen('posteingang')

    const neueNachr = nachrichtenAbgleich(stand, aktivJetzt)
    const neuePost = Array.isArray(stand.hinweise) ? postAbgleich(stand, aktivJetzt) : []
    if (!irgendwasAktiv(stand.konto)) return hintergrundStoppen()
    if (!ausHintergrund && !document.hidden) {
      eigenerAbruf = Date.now()
      try { localStorage.setItem(abrufSchluessel(stand.konto), String(eigenerAbruf)) } catch {}
    }
    const gelesen = aktivJetzt && stand.offen?.id ? [stand.offen.id] : []
    const gelesenPost = aktivJetzt && stand.thema ? (stand.hinweise || [])
      .filter(h => nachrichtenregeln.postThema(h.ziel) === stand.thema).map(h => h.id) : []
    gesichert(stand.konto, () => {
      if (aktuellesKonto !== stand.konto) return
      melden(stand, 'nachrichten', neueNachr, gelesen, nachrichtenregeln.nachrichtMeldung)
      melden(stand, 'posteingang', neuePost, gelesenPost, nachrichtenregeln.hinweisMeldung)
    })
    hintergrundPruefen()
  }

  function hintergrundStoppen() {
    clearTimeout(timer)
    timer = undefined
    anfrage?.abort()
    anfrage = undefined
    vergleich = ''
  }

  async function hintergrundLaden() {
    timer = undefined
    const konto = aktuellesKonto
    if (!document.hidden || !konto || !irgendwasAktiv(konto)) return hintergrundStoppen()
    // Mehrere Tabs teilen denselben Abruftakt. Der eigene Abgleich vor dem Ausblenden
    // verzögert den ersten Abruf im Hintergrund nicht.
    try {
      const letzter = Number(localStorage.getItem(abrufSchluessel(konto)) || 0)
      if (letzter !== eigenerAbruf && Date.now() - letzter < 10000) {
        timer = setTimeout(hintergrundLaden, 15000)
        return
      }
      localStorage.setItem(abrufSchluessel(konto), String(Date.now()))
    } catch { /* Ohne localStorage normal abfragen. */ }
    const lauf = new AbortController()
    anfrage = lauf
    try {
      const zusatz = vergleich || (typeof version === 'number' && version
        ? '&' + new URLSearchParams({seit: version, privat: profil().persoenlich?.stand || 0}) : '')
      const antwort = await fetch('/api/stand?posteingang=1' + zusatz, {
        credentials: 'include', redirect: 'error', cache: 'no-store',
        headers: {'X-Mitte-Profil': String(konto)},
        signal: AbortSignal.any([lauf.signal, AbortSignal.timeout(20000)])
      })
      if (lauf.signal.aborted) return
      if (antwort.status === 401) {
        zuruecksetzen()
        return
      }
      if (antwort.status === 200) {
        const stand = await antwort.json()
        if (lauf.signal.aborted || stand.konto !== konto) return
        vergleich = '&' + new URLSearchParams({seit: stand.version, privat: stand.privat})
        abgleichen(stand, true)
      }
    } catch {
      // Bei Netzverlust im Hintergrund ruhig auf den nächsten Versuch warten.
    } finally {
      if (anfrage === lauf) anfrage = undefined
      if (!lauf.signal.aborted && document.hidden && irgendwasAktiv(konto)) {
        timer = setTimeout(hintergrundLaden, 15000)
      }
    }
  }

  function hintergrundPruefen() {
    const konto = aktuellesKonto
    if (document.hidden && konto && irgendwasAktiv(konto)) {
      if (!timer && !anfrage) timer = setTimeout(hintergrundLaden, 5000)
    } else {
      hintergrundStoppen()
    }
  }

  function zuruecksetzen(teilen = true) {
    ++oeffnenVorgang
    sichtbarkeitAbbrechen?.()
    if (teilen && aktuellesKonto) kanal?.postMessage({konto: aktuellesKonto, abgemeldet: true})
    hintergrundStoppen()
    zwischenspeicherLeeren(aktuellesKonto)
    aktuellesKonto = undefined
    letzteNachrichten = 0
    letzteHinweise = 0
    geteilt.nachrichten.clear()
    geteilt.posteingang.clear()
    nachrichtenAbgleich(null)
    postAbgleich(null)
    schliessen()
  }

  function auswahlHtml() {
    if (inDesktopApp()) {
      const hinweis = document.documentElement.dataset.desktopPosteingang === '1'
        ? 'Im Menü „Mitte“ schaltest du Mitteilungen für Nachrichten und den Posteingang getrennt ein oder aus.'
        : 'Im Menü „Mitte“ kannst du Mitteilungen für Nachrichten ein- oder ausschalten. Für Mitteilungen zum Posteingang brauchst du ein Update der App.'
      return `<section class="mailwahl" id="systemhinweise"><h2>Systembenachrichtigungen</h2>
        <p class="leise">${hinweis}</p></section>`
    }
    if (!unterstuetzt()) {
      return `<section class="mailwahl" id="systemhinweise"><h2>Systembenachrichtigungen im Browser</h2>
        <p class="leise">Dieser Browser unterstützt keine Systembenachrichtigungen.</p></section>`
    }
    const konto = profil().id
    const werte = lesen(konto)
    const erlaubt = Notification.permission === 'granted'
    const blockiert = Notification.permission === 'denied'
    const hinweisText = blockiert
      ? 'Systembenachrichtigungen sind für diese Seite im Browser blockiert. Erlaube sie in den Browser-Einstellungen.'
      : ''
    return `<section class="mailwahl" id="systemhinweise"><h2>Systembenachrichtigungen im Browser</h2>
      <label><input id="system-nachrichten" type="checkbox" data-system="nachrichten" ${erlaubt && werte.nachrichten ? 'checked' : ''}>Direkt- und Gruppennachrichten</label>
      <label><input id="system-posteingang" type="checkbox" data-system="posteingang" ${erlaubt && werte.posteingang ? 'checked' : ''}>Posteingang (Erwähnungen, Antworten, Zuweisungen und weitere Hinweise)</label>
      <small>Gilt für diesen Browser, solange ein MITTE-OS-Tab geöffnet ist. Die Meldungen zeigen keine Nachrichtentexte.</small>
      <small role="status" id="systemstatus">${hinweisText}</small></section>`
  }

  function schalterSynchronisieren() {
    const bereich = $('#systemhinweise')
    if (!bereich || !unterstuetzt()) return
    const konto = profil().id
    const werte = lesen(konto)
    const erlaubt = Notification.permission === 'granted'
    const nachr = $('#system-nachrichten')
    const post = $('#system-posteingang')
    if (nachr) nachr.checked = erlaubt && werte.nachrichten
    if (post) post.checked = erlaubt && werte.posteingang
  }

  function verbinden() {
    const bereich = $('#systemhinweise')
    if (!bereich || !unterstuetzt()) return
    const felder = [...bereich.querySelectorAll('input[data-system]')]
    const info = $('#systemstatus')
    for (const feld of felder) {
      feld.onchange = async () => {
        const konto = profil().id
        const art = feld.dataset.system
        const an = feld.checked
        const form = feld.form
        if (an && Notification.permission === 'denied') {
          feld.checked = false
          info.textContent = 'Systembenachrichtigungen sind im Browser blockiert. Erlaube sie in den Browser-Einstellungen.'
          return
        }
        if (an && Notification.permission !== 'granted') {
          for (const f of felder) f.disabled = true
          form?.setAttribute('data-geaendert', '')
          info.textContent = 'Berechtigung wird im Browser angefragt …'
          let ergebnis = 'default'
          try {
            ergebnis = await Notification.requestPermission()
          } catch {
            ergebnis = 'denied'
          } finally {
            for (const f of felder) f.disabled = false
            form?.removeAttribute('data-geaendert')
          }
          // Während der Abfrage kann die Sitzung enden oder das Konto wechseln.
          if (verlassen || profil().id !== konto) return
          if (ergebnis !== 'granted') {
            feld.checked = false
            info.textContent = ergebnis === 'denied'
              ? 'Systembenachrichtigungen wurden blockiert. Du kannst sie in den Browser-Einstellungen erlauben.'
              : 'Keine Berechtigung erteilt.'
            return
          }
        }
        const neu = {...lesen(konto), [art]: an}
        if (!speichern(konto, neu)) {
          schalterSynchronisieren()
          info.textContent = 'Die Einstellung konnte nicht gespeichert werden. Prüfe den Website-Speicher im Browser und versuche es erneut.'
          return
        }
        if (an) abgleichen(gemeinsam.lesestand())
        else {
          schliessen(art)
          geteilt[art].clear()
          if (!irgendwasAktiv(konto)) zwischenspeicherLeeren(konto)
          else {
            const stand = gesehenLesen(konto)
            if (stand[art].length) gesehenSpeichern(konto, {...stand, [art]: []})
          }
        }
        hintergrundPruefen()
        info.textContent = an ? 'Aktiviert' : 'Ausgeschaltet'
      }
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && document.hasFocus()) {
      if (!letzteNachrichten) schliessen('nachrichten')
      if (!letzteHinweise) schliessen('posteingang')
    }
    hintergrundPruefen()
  })
  window.addEventListener('focus', () => {
    if (!letzteNachrichten) schliessen('nachrichten')
    if (!letzteHinweise) schliessen('posteingang')
  })
  window.addEventListener('storage', e => {
    const konto = aktuellesKonto
    if (!konto || e.key !== einstellungSchluessel(konto)) return
    for (const art of Object.keys(geteilt)) {
      if (aktiv(art, konto)) continue
      schliessen(art)
      geteilt[art].clear()
    }
    schalterSynchronisieren()
    hintergrundPruefen()
  })

  return {auswahlHtml, verbinden, abgleichen, zuruecksetzen, oeffnen}
})()
