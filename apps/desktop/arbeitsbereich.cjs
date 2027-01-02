const {ipcRenderer, contextBridge} = require('electron')

// Nur die signierte Mac-App startet diese Abfrage. Die Webseite erhält keinen
// Zugriff auf die native Schnittstelle, auch nicht über ein eingebettetes Fenster.
if (process.isMainFrame && process.platform === 'darwin' && process.argv.includes('--mitte-passkey') &&
    location.origin === 'https://mitte.de' && ['/anmelden', '/zweiter-faktor'].includes(location.pathname)) {
  let lauf
  function abbrechen() {
    if (!lauf) return
    lauf.abort()
    lauf = null
    const knopf = document.getElementById('passkey-anmelden')
    if (knopf) knopf.disabled = false
    ipcRenderer.send('passkey-abbrechen')
  }
  window.addEventListener('pagehide', abbrechen)
  window.addEventListener('submit', e => { if (e.target.id === 'anmeldung') abbrechen() }, true)
  window.addEventListener('click', async e => {
    const knopf = e.target.closest?.('#passkey-anmelden')
    const formular = document.getElementById('anmeldung')
    if (!knopf || !formular) return
    e.preventDefault()
    e.stopImmediatePropagation()
    if (!e.isTrusted || lauf || knopf.disabled) return
    const meldung = document.querySelector('#passkey-anmelden + [role=alert]')
    if (meldung) meldung.textContent = ''
    const vorgang = lauf = new AbortController()
    knopf.disabled = true
    let gesendet = false
    const frist = setTimeout(() => vorgang.abort(), 15000)
    try {
      const r = await fetch('/api/passkeys/anmelden', {method: 'PUT', signal: vorgang.signal, redirect: 'error'})
      if (r.status === 429) {
        if (meldung && lauf === vorgang) meldung.textContent = 'Zu viele Anmeldeversuche. Bitte warte einen Moment.'
        return
      }
      if (!r.ok) throw new Error()
      const optionen = await r.json()
      clearTimeout(frist)
      if (vorgang.signal.aborted) throw new Error()
      const {passkey, fehler} = await ipcRenderer.invoke('passkey', optionen)
      if (lauf !== vorgang) return
      if (!passkey) {
        if (meldung) meldung.textContent = fehler === 'abbruch' ?
          'Es wurde kein Passkey verwendet. Du kannst es erneut versuchen.' :
          'Die Bestätigung fehlt. Versuche es erneut oder melde dich mit Passwort und Code an.'
        return
      }
      const form = document.createElement('form')
      form.method = 'post'
      form.action = '/zweiter-faktor'
      for (const [name, wert] of [['passkey', JSON.stringify(passkey)], ['weiter', formular.elements.weiter.value]]) {
        const feld = document.createElement('input')
        feld.type = 'hidden'
        feld.name = name
        feld.value = wert
        form.append(feld)
      }
      document.body.append(form)
      form.submit()
      gesendet = true
    } catch {
      if (meldung && lauf === vorgang) meldung.textContent =
        'Die Anmeldung ist gerade nicht möglich. Prüfe die Verbindung und versuche es erneut.'
    } finally {
      clearTimeout(frist)
      if (lauf === vorgang) {
        lauf = null
        knopf.disabled = gesendet
      }
    }
  }, true)
}

// Keine Schnittstelle für die Webseite. Der feste Lesezugriff gibt nur Kennungen
// und Gesprächsziele zurück, keine Texte, Fotos oder Kontaktdaten aus dem Profil.
function lesestand() {
  return gemeinsam.lesestand()
}

if (process.isMainFrame && location.pathname.startsWith('/os/')) {
  // Nur der Hauptprozess kann ein geprüftes Mitteilungsziel übergeben.
  ipcRenderer.on('mitteilung-oeffnen', (_e, pfad, konto, version) => {
    contextBridge.executeInMainWorld({
      func: (ziel, empfaenger, stand) => {
        if (typeof systemhinweise !== 'undefined' && systemhinweise.oeffnen) {
          void systemhinweise.oeffnen(ziel, empfaenger, stand)
        } else if (typeof navigieren === 'function') {
          // Auch mit einer älteren Oberfläche keine Entwürfe durch Neuladen verlieren.
          navigieren(ziel)
        }
      },
      args: [pfad, konto, version]
    })
  })
  window.addEventListener('DOMContentLoaded', () => {
    const navigation = document.getElementById('navigation')
    if (!navigation) return
    // Frühere Apps können einen Videoraum nur im Browser verwenden.
    document.documentElement.dataset.video = ''
    // Nur feste Beschriftungen der Desktop-Ansicht ändern. Eigene Inhalte bleiben unberührt.
    function appName() {
      const felder = ['#navigation a[href="/os/neuigkeiten"]', '#profilmenue [data-aktion="info"]']
      if (document.body.dataset.seite === 'info') felder.push('#seite > .kopf h1', '#seite > .mission > p')
      for (const feld of document.querySelectorAll(felder.join(','))) {
        for (const knoten of feld.childNodes) {
          if (knoten.nodeType === Node.TEXT_NODE && knoten.data.includes('MITTE OS')) {
            knoten.data = knoten.data.replace('MITTE OS', 'Mitte')
          }
        }
      }
      if (document.title.endsWith(' · MITTE OS')) {
        document.title = document.body.dataset.seite === 'info' ? 'Über Mitte' : document.title.replace(/ · MITTE OS$/, ' · Mitte')
      }
    }
    // Nur melden, ob es klingelt. Namen verlassen die Weboberfläche nicht.
    let klingelt = false
    new MutationObserver(() => {
      const jetzt = !!document.body.dataset.anruf
      if (jetzt !== klingelt) ipcRenderer.send('anruf', klingelt = jetzt)
    }).observe(document.body, {attributes: true, attributeFilter: ['data-anruf']})
    let zuletzt
    function abgleichen() {
      appName()
      const feld = navigation.querySelector('.zahl.nachrichten')
      if (!feld || document.hidden) return
      const zahl = feld.hidden ? 0 : Number(feld.textContent)
      if (!Number.isSafeInteger(zahl) || zahl < 0) return
      let stand
      try {
        stand = contextBridge.executeInMainWorld({func: lesestand})
      } catch {
        // Bei einer geänderten Weboberfläche bleibt der sichtbare Zähler nutzbar.
      }
      const vergleich = JSON.stringify([zahl, stand])
      if (vergleich === zuletzt) return
      zuletzt = vergleich
      ipcRenderer.send('nachrichten', zahl, stand)
    }
    const beobachter = new MutationObserver(abgleichen)
    beobachter.observe(navigation, {
      subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden']
    })
    // Ein neuer Stand kann eine gelesene Nachricht durch eine neue ersetzen.
    const kopf = document.querySelector('body > header')
    if (kopf) beobachter.observe(kopf, {childList: true})
    document.addEventListener('visibilitychange', () => {
      ipcRenderer.send('verdeckt', document.hidden)
      if (!document.hidden) zuletzt = undefined
    })
    if (document.hidden) ipcRenderer.send('verdeckt', true)
    abgleichen()
  })
}

// Der Verlauf bleibt in der vorhandenen Zeile. Die Webseite bekommt keinen Zugang
// zur lokalen Symbolwahl oder zur Installation von Updates.
if (process.isMainFrame && ['http:', 'https:'].includes(location.protocol)) {
  const windows = process.platform === 'win32'
  // Electron öffnet unter Windows schon für einen stillen Vorschlag den Systemdialog.
  // Auch eine fehlgeschlagene Anmeldung kann das Formular unter /zweiter-faktor zeigen.
  if (windows && ['/anmelden', '/zweiter-faktor'].includes(location.pathname)) {
    contextBridge.executeInMainWorld({func: () => {
      if (window.PublicKeyCredential) PublicKeyCredential.isConditionalMediationAvailable = async () => false
    }})
  }
  const verlauf = document.createElement('div')
  verlauf.id = 'mac-verlauf'
  verlauf.setAttribute('role', 'group')
  verlauf.setAttribute('aria-label', 'Verlauf')
  verlauf.hidden = true
  if (windows) {
    const menue = document.createElement('button')
    menue.setAttribute('aria-label', 'Mitte-Menü')
    menue.setAttribute('aria-haspopup', 'menu')
    menue.title = 'Mitte-Menü (Alt)'
    menue.id = 'mitte-menue'
    menue.addEventListener('click', e => { if (e.isTrusted) ipcRenderer.send('menue') })
    verlauf.append(menue)
  }
  const pfeile = [-1, 1].map(richtung => {
    const taste = document.createElement('button')
    taste.type = 'button'
    taste.title = richtung === -1 ? 'Zurück' : 'Vorwärts'
    taste.setAttribute('aria-label', taste.title)
    taste.addEventListener('click', e => {
      if (e.isTrusted) ipcRenderer.send('verlauf', richtung)
    })
    verlauf.append(taste)
    return taste
  })
  ipcRenderer.on('anordnung', (_e, {zurueck, vor, zoom, update}) => {
    pfeile[0].disabled = !zurueck
    pfeile[1].disabled = !vor
    verlauf.hidden = !windows && !zurueck && !vor
    if (windows) for (const taste of pfeile) taste.hidden = !zurueck && !vor
    const stil = document.documentElement.style
    stil.setProperty('--mac-links', (windows ? 12 : 88) / zoom + 'px')
    stil.setProperty('--mac-hoehe', 52 / zoom + 'px')
    stil.setProperty('--mac-rechts', ((windows ? 154 : 16) + (update ? 120 : 0)) / zoom + 'px')
  })
  window.addEventListener('DOMContentLoaded', () => {
    // Die Desktop-App stellt ihre eigene native Suche auf der Seite bereit.
    document.documentElement.dataset.desktopSuche = '1'
    // Ältere Oberflächen kennen keine Farbauswahl. Dann bleibt der Fensterrahmen unverändert.
    const wurzel = document.documentElement
    wurzel.dataset.desktopFarben = '1'
    const farbwahl = () => { if (wurzel.dataset.farbwahl) ipcRenderer.send('farbwahl', wurzel.dataset.farbwahl) }
    new MutationObserver(farbwahl).observe(wurzel, {attributes: true, attributeFilter: ['data-farbwahl']})
    farbwahl()
    document.body.append(verlauf)
    document.documentElement.dataset.desktopPosteingang = '1'
    ipcRenderer.send('anordnung')
  })
}
