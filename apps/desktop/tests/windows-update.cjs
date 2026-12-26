const test = require('node:test')
const assert = require('node:assert/strict')
const {createServer, request} = require('node:http')
const {once} = require('node:events')
const {mkdtemp, writeFile, readFile, rm} = require('node:fs/promises')
const {tmpdir} = require('node:os')
const {join} = require('node:path')
const {createRequire} = require('node:module')
const {execFileSync} = require('node:child_process')
const {createHash, generateKeyPairSync, sign} = require('node:crypto')
const ausWindows = createRequire(require.resolve('../../windows/package.json'))
const {NsisUpdater} = ausWindows('electron-updater')
const {Provider} = ausWindows('electron-updater')
const {angebot, kanal, liste, betadienst} = require('../windows-beta.cjs')
const {aktualisierung} = require('../aktualisierung.cjs')
const {ElectronHttpExecutor} = ausWindows('electron-updater/out/electronHttpExecutor')
const {basis, signatur, kanalPruefen, updateDatei} = require('../windows-freigabe.cjs')
const {einstellungen} = require('../windows-paket.cjs')
const {version, mitteVersion} = require('../../windows/package.json')

test('Lokale Tests, Beta und Windows mit Herausgeber verwenden getrennte Update-Einstellungen', () => {
  const name = 'Testverlag'
  const cloud = {MITTE_SIGNATUR_ENDPUNKT: 'https://weu.codesigning.azure.net',
    MITTE_SIGNATUR_KONTO: 'beispiel', MITTE_SIGNATUR_PROFIL: 'test'}
  assert.throws(() => signatur({}), /Herausgeber/)
  assert.throws(() => einstellungen('x64', name, {MITTE_SIGNATUR_KONTO: 'test'}), /Endpunkt/)
  for (const chip of ['x64', 'arm64']) {
    const lokal = einstellungen(chip, undefined, cloud)
    assert.equal(lokal.publish, 'never')
    assert.equal(lokal.config.extraMetadata.windowsUpdates, false)
    assert.equal(lokal.config.publish, null)
    assert.equal(lokal.config.win.signExecutable, false)
    const beta = einstellungen(chip, undefined, {}, true).config
    assert.equal(beta.extraMetadata.windowsUpdates, 'beta')
    assert.ok(beta.extraMetadata.pruefschluessel)
    assert.equal(beta.win.signExecutable, false)
    assert.throws(() => einstellungen(chip, name, {}, true), /Updatekanäle/)
    const auftrag = einstellungen(chip, name, cloud)
    const {config} = auftrag
    assert.equal(auftrag.publish, 'never')
    assert.equal(config.forceCodeSigning, true)
    assert.equal(config.extraMetadata.windowsUpdates, true)
    assert.equal(config.win.azureSignOptions.publisherName, name)
    assert.equal(einstellungen(chip, name, {}).config.win.signtoolOptions.certificateSubjectName, name)
    const korrekt = {...config.publish, publisherName: [name]}
    kanalPruefen(JSON.stringify(korrekt), chip, name)
    for (const falsch of [{channel: 'latest'}, {url: 'https://example.org/'},
      {publisherName: null}, {publisherName: ['Fremd', name]}]) {
      assert.throws(() => kanalPruefen(JSON.stringify({...korrekt, ...falsch}), chip, name))
    }
  }
})

test('Beide Windows-Pakete verwenden genau das gewählte Zertifikat und signieren mit SHA-256', () => {
  const abdruck = 'ab12'.repeat(10)
  const umgebung = {MITTE_WINDOWS_HERAUSGEBER: 'Testverlag', MITTE_WINDOWS_ZERTIFIKAT: abdruck}
  for (const chip of ['x64', 'arm64']) {
    const optionen = einstellungen(chip, 'Testverlag', umgebung).config.win.signtoolOptions
    assert.deepEqual(optionen, {publisherName: 'Testverlag', certificateSha1: abdruck.toUpperCase(),
      signingHashAlgorithms: ['sha256']})
    for (const beta of [false, true]) {
      const {win} = einstellungen(chip, undefined, umgebung, beta).config
      assert.equal(win.signExecutable, false)
      assert.equal(win.signtoolOptions, undefined)
    }
  }
  for (const wert of ['', ' ', abdruck.slice(1), 'g'.repeat(40)]) {
    assert.throws(() => signatur({...umgebung, MITTE_WINDOWS_ZERTIFIKAT: wert}), /Fingerabdruck/)
  }
  for (const quelle of ['MITTE_SIGNATUR_KONTO', 'MITTE_SIGNATUR_PROFIL', 'MITTE_SIGNATUR_ENDPUNKT', 'WIN_CSC_LINK']) {
    assert.throws(() => signatur({...umgebung, [quelle]: 'weiteres Zertifikat'}), /Signaturquelle/)
  }
})

test('Windows wählt das Certum-Zertifikat eindeutig aus und prüft es bei allen fünf Dateien',
  {skip: process.platform !== 'win32'}, () => {
    execFileSync('pwsh.exe', ['-NoProfile', '-NonInteractive', '-File', join(__dirname, 'windows-signatur.ps1')],
      {windowsHide: true, env: {SystemRoot: process.env.SystemRoot, PATH: process.env.PATH}})
  })

// Dieser einmalige Schlüssel gilt nur für die erfundenen Testpakete.
const paar = generateKeyPairSync('ec', {namedCurve: 'prime256v1'})
const offen = paar.publicKey.export({format: 'der', type: 'spki'}).toString('base64')
const pakete = {x64: Buffer.from('Beispiel für Intel und AMD'), arm64: Buffer.from('Beispiel für ARM64')}
function beispiel(felder = {}) {
  const daten = {kanal, version: '0.2.4', mitteVersion: '0.2.0.4', beta: 3}
  for (const [chip, paket] of Object.entries(pakete)) {
    daten[chip] = {size: paket.length, sha512: createHash('sha512').update(paket).digest('base64')}
  }
  const inhalt = JSON.stringify({...daten, ...felder})
  const signatur = sign('sha256', Buffer.from(inhalt), paar.privateKey).toString('base64')
  return JSON.stringify({inhalt, signatur})
}

test('Die Beta akzeptiert nur ihre signierte Versionsliste und bildet die festen Downloadadressen selbst', () => {
  const text = beispiel()
  const echt = einstellungen('x64', undefined, {}, true).config.extraMetadata.pruefschluessel
  assert.throws(() => angebot(text, 'x64', echt), /Signatur/)
  assert.throws(() => angebot(text.replace('0.2.4', '9.9.9'), 'x64', offen), /Signatur/)
  assert.throws(() => angebot(text, 'ia32', offen))
  for (const falsch of [{kanal: 'fremd'}, {beta: -1}, {mitteVersion: '../'}, {version: '1'}, {x64: {size: 0}}]) {
    assert.throws(() => angebot(beispiel(falsch), 'x64', offen))
  }
  const info = angebot(beispiel({path: 'https://example.org/', files: [], packages: {}}), 'arm64', offen)
  assert.equal(info.path, 'https://github.com/christianreber/mitte-os/releases/download/windows-v0.2.0.4-beta.3/Mitte-0.2.0.4-arm64.exe')
  assert.equal(info.packages, undefined)
})

for (const chip of ['x64', 'arm64']) test('Beta für ' + chip + ' prüft Version, Download und Cache vor dem Neustart', async t => {
  const ordner = await mkdtemp(join(tmpdir(), 'mitte-beta-'))
  const appUpdateConfigPath = join(ordner, 'app-update.yml')
  await writeFile(appUpdateConfigPath, await readFile(join(__dirname, '../../windows/beta.yml')))
  let text = beispiel({version: '0.2.2'}), versuch = 0, neustarts = 0, bereit = 0
  const paket = pakete[chip]
  const server = createServer((anfrage, antwort) => {
    if (anfrage.url === '/liste') return antwort.end(text)
    versuch++
    if (versuch === 1) return antwort.destroy()
    antwort.writeHead(200, {'Content-Length': paket.length})
    antwort.end(versuch === 2 ? Buffer.alloc(paket.length) : paket)
  })
  t.after(async () => {
    server.closeAllConnections()
    await new Promise(fertig => server.close(fertig))
    await rm(ordner, {recursive: true, force: true, maxRetries: 5})
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const dienst = new NsisUpdater(null, {isPackaged: true, version: '0.2.3', name: 'Test',
    userDataPath: ordner, baseCachePath: ordner, appUpdateConfigPath, whenReady: async () => {}})
  dienst.logger = null
  dienst.httpExecutor = new ElectronHttpExecutor()
  dienst.httpExecutor.createRequest = (optionen, antwort) => {
    assert.equal(optionen.hostname, 'github.com')
    const weg = optionen.path.split('?')[0]
    const abfrage = weg === new URL(liste).pathname
    if (!abfrage) assert.equal(weg, '/christianreber/mitte-os/releases/download/windows-v0.2.0.4-beta.3/Mitte-0.2.0.4-' + chip + '.exe')
    return request({hostname: '127.0.0.1', port: server.address().port, path: abfrage ? '/liste' : '/paket'}, antwort)
  }
  dienst.quitAndInstall = (...werte) => {
    assert.deepEqual(werte, [true, true])
    neustarts++
  }
  const beta = betadienst(dienst, Provider, chip, offen)
  beta.on('error', () => {})
  beta.on('update-downloaded', () => bereit++)
  await beta.checkForUpdates()
  text = beispiel({version: '0.2.3'})
  await beta.checkForUpdates()
  text = beispiel().replace('0.2.4', '0.2.9')
  await assert.rejects(beta.checkForUpdates(), /Signatur/)
  assert.equal(versuch, 0)
  text = beispiel()
  await assert.rejects(beta.checkForUpdates(), /socket hang up|ECONNRESET/)
  await assert.rejects(beta.checkForUpdates(), /checksum|sha512/i)
  assert.equal(bereit, 0)
  assert.throws(() => beta.quitAndInstall())
  await beta.checkForUpdates()
  assert.equal(bereit, 1)
  assert.equal(neustarts, 0)
  assert.equal(dienst.autoInstallOnAppQuit, false)
  await writeFile(dienst.installerPath, Buffer.alloc(paket.length))
  assert.throws(() => beta.quitAndInstall(), /Prüfsumme/)
  assert.equal(neustarts, 0)
  await writeFile(dienst.installerPath, paket)
  let stand
  const updates = aktualisierung(beta, wert => { stand = wert }, true, true)
  const fertig = once(beta, 'update-downloaded')
  updates.pruefen()
  updates.pruefen()
  await fertig
  assert.equal(stand.version, '0.2.0.4')
  assert.equal(stand.bereit, true)
  assert.equal(neustarts, 0)
  updates.installieren()
  updates.installieren()
  assert.equal(neustarts, 1)
})

// Der echte NSIS-Updater bekommt nur lokale Testdaten. Keine EXE wird ausgeführt.
for (const chip of ['x64', 'arm64']) test('Update für ' + chip + ' nach Abbruch erneut laden und prüfen', async t => {
  const ordner = await mkdtemp(join(tmpdir(), 'mitte-update-'))
  const paket = Buffer.from('Fiktives Paket für ' + chip)
  const info = updateDatei(chip, paket)
  const ziel = 'Mitte-' + mitteVersion + '-' + chip + '.exe'
  assert.equal(info.files[0].url, basis.replace('windows-aktuell/', 'windows-v' + mitteVersion + '/') + ziel)
  let versuch = 0, pruefungen = 0, bereit = 0
  const server = createServer((anfrage, antwort) => {
    const pfad = new URL(anfrage.url, ort).pathname
    if (pfad === '/windows-' + chip + '.yml') return antwort.end(JSON.stringify(info))
    if (pfad !== '/' + ziel) return antwort.writeHead(404).end()
    versuch++
    if (versuch === 1) return antwort.destroy()
    antwort.writeHead(200, {'Content-Length': paket.length})
    antwort.end(versuch === 2 ? Buffer.alloc(paket.length) : paket)
  })
  t.after(async () => {
    server.closeAllConnections()
    await new Promise(fertig => server.close(fertig))
    await rm(ordner, {recursive: true, force: true, maxRetries: 5})
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const ort = 'http://127.0.0.1:' + server.address().port + '/'
  info.path = info.files[0].url = ort + ziel
  const appUpdateConfigPath = join(ordner, 'app-update.yml')
  await writeFile(appUpdateConfigPath, JSON.stringify({provider: 'generic', channel: 'windows-' + chip,
    publisherName: ['Testverlag'], url: ort, updaterCacheDirName: 'test'}))
  const dienst = new NsisUpdater(null, {isPackaged: true, version: '0.0.1', name: 'Test',
    userDataPath: ordner, baseCachePath: ordner, appUpdateConfigPath, whenReady: async () => {}})
  dienst.logger = null
  dienst.autoDownload = false
  dienst.autoInstallOnAppQuit = false
  dienst.disableDifferentialDownload = true
  dienst.disableWebInstaller = true
  dienst._testOnlyOptions = {platform: 'win32'}
  dienst.httpExecutor = new ElectronHttpExecutor()
  dienst.httpExecutor.createRequest = (optionen, antwort) => {
    assert.equal(optionen.hostname, '127.0.0.1')
    assert.equal(Number(optionen.port), server.address().port)
    return request(optionen, antwort)
  }
  dienst.on('update-downloaded', () => bereit++)
  // Ausschließlich die Windows-Zertifikatsprüfung ist hier simuliert.
  dienst.verifyUpdateCodeSignature = async (namen, datei) => {
    assert.deepEqual(namen, ['Testverlag'])
    assert.deepEqual(await readFile(datei), paket)
    return ++pruefungen === 1 ? 'Fremder Herausgeber' : null
  }
  const ergebnis = await dienst.checkForUpdates()
  assert.equal(ergebnis.updateInfo.version, version)
  assert.equal(ergebnis.updateInfo.releaseName, mitteVersion)
  await assert.rejects(dienst.downloadUpdate(), /socket hang up|ECONNRESET/)
  await assert.rejects(dienst.downloadUpdate(), /checksum|sha512/i)
  await assert.rejects(dienst.downloadUpdate(), /Fremder Herausgeber/)
  assert.equal(bereit, 0)
  const [datei] = await dienst.downloadUpdate()
  assert.deepEqual(await readFile(datei), paket)
  assert.equal(versuch, 4)
  assert.equal(pruefungen, 2)
  assert.equal(bereit, 1)
})
