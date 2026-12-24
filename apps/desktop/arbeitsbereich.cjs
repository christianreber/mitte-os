const {ipcRenderer, contextBridge} = require('electron')

// Keine Schnittstelle für die Webseite. Der feste Lesezugriff gibt nur Kennungen
// und Gesprächsziele zurück, keine Texte, Fotos oder Kontaktdaten aus dem Profil.
function lesestand() {
  return gemeinsam.lesestand()
}

if (process.isMainFrame && location.pathname.startsWith('/os/')) {
  window.addEventListener('DOMContentLoaded', () => {
    const navigation = document.getElementById('navigation')
    if (!navigation) return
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
    document.body.append(verlauf)
    ipcRenderer.send('anordnung')
  })
}
