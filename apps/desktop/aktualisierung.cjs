const {productName} = require('./package.json')
const basis = 'https://github.com/christianreber/mitte-os/releases/download'

function kanal(architektur) {
  if (!['arm64', 'x64'].includes(architektur)) throw new Error('Unbekannter Mac-Prozessor')
  return 'mitte-mac-' + architektur + '.json'
}

function paketname(version, architektur) {
  kanal(architektur)
  if (!/^\d+\.\d+\.\d+(?:\.\d+)?$/.test(version)) throw new Error('Ungültige Versionsnummer')
  return productName + '-' + version + '-' + architektur
}

// Der native Updater vergleicht die dreiteilige macOS-Version. Der Name ist die öffentliche Version.
function verzeichnis(version, architektur, sha256, size, name = version) {
  const datei = paketname(name, architektur) + '.zip'
  const url = basis + '/mac-v' + name + '/' + datei
  const updateTo = {version, name, url, sha256, size, pub_date: new Date().toISOString()}
  return {currentRelease: version, releases: [{version, updateTo}]}
}

// Erst das native Ereignis nach Download und Signaturprüfung erlaubt einen Neustart.
function aktualisierung(dienst, anzeigen, aktiv, windows = false) {
  let phase = 'ruht', manuell = false, zuletzt = 0, version = ''
  const melden = (zustand, text = '', installationsfehler = false) => {
    phase = zustand
    anzeigen({bereit: phase === 'bereit', version, text, installationsfehler})
  }
  const fehler = () => {
    const sichtbar = manuell || phase === 'neustart'
    version = ''
    melden('ruht', sichtbar ? 'Update fehlgeschlagen. Bitte später erneut versuchen.' : '', phase === 'neustart')
  }
  dienst.on('error', fehler)
  dienst.on('update-not-available', () => melden('ruht', manuell ? 'Mitte ist aktuell.' : ''))
  dienst.on('update-available', () => melden('laden', manuell ? 'Update wird geladen …' : ''))
  dienst.on('update-downloaded', (ereignis, _notizen, name) => {
    version = (windows ? ereignis?.releaseName || ereignis?.version || name : name) || ''
    melden('bereit')
  })

  function pruefen(vonHand = false) {
    if (!aktiv) {
      const hinweis = windows ? 'Diese Windows-Testversion erhält noch keine automatischen Updates.'
        : 'Updates sind nur in der installierten App verfügbar.'
      return melden('ruht', vonHand ? hinweis : '')
    }
    if (phase === 'bereit' || phase === 'neustart') return
    if (phase !== 'ruht') {
      if (vonHand) {
        manuell = true
        melden(phase, phase === 'laden' ? 'Update wird geladen …' : 'Suche nach Updates …')
      }
      return
    }
    if (!vonHand && Date.now() - zuletzt < 4 * 60 * 60 * 1000) return
    zuletzt = Date.now()
    manuell = vonHand
    melden('suche', manuell ? 'Suche nach Updates …' : '')
    try {
      if (!windows) dienst.setFeedURL({url: basis + '/mac-aktuell/' + kanal(process.arch), serverType: 'json'})
      // Der Windows-Dienst meldet Fehler sowohl als Ereignis als auch über sein Ergebnis.
      dienst.checkForUpdates()?.catch(() => { if (phase !== 'ruht') fehler() })
    } catch { fehler() }
  }

  return {
    pruefen,
    get bereit() { return phase === 'bereit' },
    installieren() {
      if (phase !== 'bereit') return
      melden('neustart', 'Mitte startet neu …')
      try {
        if (windows) dienst.quitAndInstall(true, true)
        else dienst.quitAndInstall()
      } catch { fehler() }
    }
  }
}

module.exports = {aktualisierung, kanal, paketname, verzeichnis}
