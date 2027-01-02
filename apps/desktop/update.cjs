const {productName} = require('./package.json')
const base = 'https://github.com/christianreber/mitte-os/releases/download'

function channel(architecture) {
  if (!['arm64', 'x64'].includes(architecture)) throw new Error('Unbekannter Mac-Prozessor')
  return 'mitte-mac-' + architecture + '.json'
}

function packageName(version, architecture) {
  channel(architecture)
  if (!/^\d+\.\d+\.\d+(?:\.\d+)?$/.test(version)) throw new Error('Ungültige Versionsnummer')
  return productName + '-' + version + '-' + architecture
}

// The native updater compares the three-part macOS version. The name is the public version.
function directory(version, architecture, sha256, size, name = version) {
  const file = packageName(name, architecture) + '.zip'
  const url = base + '/mac-v' + name + '/' + file
  const updateTo = {version, name, url, sha256, size, pub_date: new Date().toISOString()}
  return {currentRelease: version, releases: [{version, updateTo}]}
}

// Only the native event after download and signature verification allows a restart.
function update(service, show, active, windows = false) {
  let phase = 'ruht', manual = false, last, version = ''
  const report = (status, text = '', installationError = false) => {
    phase = status
    show({bereit: phase === 'bereit', version, text, installationsfehler: installationError})
  }
  const error = () => {
    const visible = manual || phase === 'neustart'
    version = ''
    report('ruht', visible ? 'Update fehlgeschlagen. Bitte später erneut versuchen.' : '', phase === 'neustart')
  }
  service.on('error', error)
  service.on('update-not-available', () => report('ruht', manual ? 'Mitte ist aktuell.' : ''))
  service.on('update-available', () => report('laden', manual ? 'Update wird geladen …' : ''))
  service.on('update-downloaded', (event, _notes, name) => {
    version = (windows ? event?.releaseName || event?.version || name : name) || ''
    report('bereit')
  })

  function check(fromHand = false, distance = 120 * 60 * 1000) {
    if (!active) {
      const notice = windows ? 'Diese Windows-Testversion erhält noch keine automatischen Updates.'
        : 'Updates sind nur in der installierten App verfügbar.'
      return report('ruht', fromHand ? notice : '')
    }
    if (phase === 'bereit' || phase === 'neustart') return
    if (phase !== 'ruht') {
      if (fromHand) {
        manual = true
        report(phase, phase === 'laden' ? 'Update wird geladen …' : 'Suche nach Updates …')
      }
      return
    }
    const now = Date.now()
    if (!fromHand && last !== undefined && now >= last && now - last < distance) return
    last = now
    manual = fromHand
    report('suche', manual ? 'Suche nach Updates …' : '')
    try {
      if (!windows) service.setFeedURL({url: base + '/mac-aktuell/' + channel(process.arch), serverType: 'json'})
      // The Windows service reports errors both as an event and through its result.
      service.checkForUpdates()?.catch(() => { if (phase !== 'ruht') error() })
    } catch { error() }
  }

  return {
    pruefen: check,
    // On wake, several signals and the timer can coincide.
    wakeUp: () => check(false, 30 * 1000),
    get bereit() { return phase === 'bereit' },
    installieren() {
      if (phase !== 'bereit') return
      report('neustart', 'Mitte startet neu …')
      try {
        if (windows) service.quitAndInstall(true, true)
        else service.quitAndInstall()
      } catch { error() }
    }
  }
}

module.exports = {aktualisierung: update, kanal: channel, packageName, directory}
