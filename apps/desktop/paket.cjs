const {build, Platform, Arch} = require('electron-builder')
const {execFileSync, spawnSync} = require('node:child_process')
const {createHash} = require('node:crypto')
const {mkdirSync, createReadStream, statSync, writeFileSync, renameSync, unlinkSync} = require('node:fs')
const {join, resolve} = require('node:path')
const {dateien, electronFuses} = require('./paketbasis.cjs')
const {gestaltung} = require('./installation.cjs')
const apple = require('./apple-profil.cjs')
const {productName, version, mitteVersion} = require('./package.json')
const {kanal, paketname, verzeichnis} = require('./aktualisierung.cjs')
const {merkmal} = require('./profil-mac.cjs')

function aktualisierungsarchiv(programm, zip, version) {
  const datei = join(programm, 'Contents', 'Info.plist')
  execFileSync('/usr/bin/xattr', ['-w', merkmal, version, datei])
  try {
    execFileSync('ditto', ['-c', '-k', '--sequesterRsrc', '--keepParent', programm, zip])
  } finally {
    execFileSync('/usr/bin/xattr', ['-d', merkmal, datei])
  }
}

function einstellungen(architektur, ausgabe) {
  const helfer = join(ausgabe, 'Werkzeug', 'Mitte-Symbol')
  const passkey = join(ausgabe, 'Werkzeug', 'Mitte-Passkey.node')
  return {
    targets: Platform.MAC.createTarget(['dir'], Arch[architektur]),
    publish: 'never',
    config: {
      appId: apple.appId,
      productName,
      directories: {output: ausgabe},
      beforePack() {
        mkdirSync(join(ausgabe, 'Werkzeug'), {recursive: true})
        const ziel = architektur === 'arm64' ? 'arm64' : 'x86_64'
        // Auch auf Intel muss der Helfer vor dem Signieren des Hauptprogramms bereits
        // eine vorläufige Signatur tragen. Der Paketbau ersetzt sie durch die Developer ID.
        execFileSync('xcrun', ['swiftc', '-O', '-target', ziel + '-apple-macos13.0', '-Xlinker', '-adhoc_codesign',
          resolve('../macos/AppSymbol.swift'), '-o', helfer])
        execFileSync('xcrun', ['clang', '-O2', '-Wall', '-Werror', '-fobjc-arc', '-bundle',
          '-target', ziel + '-apple-macos13.0', '-I', require('node-api-headers').include_dir,
          '-undefined', 'dynamic_lookup', '-framework', 'AppKit', '-framework', 'AuthenticationServices',
          '-Wl,-adhoc_codesign', resolve('../macos/Passkey.m'), '-o', passkey])
      },
      extraFiles: [{from: helfer, to: 'MacOS/Mitte-Symbol'}, {from: passkey, to: 'Frameworks/Mitte-Passkey.node'}],
      files: [...dateien, 'symbol.cjs', 'passkey-mac.cjs', 'profil-mac.cjs', 'medien/**'],
      forceCodeSigning: true,
      protocols: [{name: productName, schemes: ['mitte']}],
      electronFuses: {...electronFuses},
      mac: {
        electronLanguages: ['de', 'en'],
        // Datendateien sind bereits durch die Signatur des umgebenden Pakets geschützt.
        signIgnore: ['\\.(pak|dat|bin|icns|asar)$'],
        icon: resolve('../macos/Aussicht.icns'),
        category: 'public.app-category.productivity',
        hardenedRuntime: true,
        entitlements: resolve('../macos/rechte.plist'),
        entitlementsInherit: resolve('../macos/rechte.plist'),
        notarize: false,
        extendInfo: {CFBundleDevelopmentRegion: 'de',
          NSMicrophoneUsageDescription: 'Mitte braucht das Mikrofon für Anrufe, wenn du es einschaltest.',
          NSCameraUsageDescription: 'Mitte braucht die Kamera für Videoanrufe, wenn du sie einschaltest.'}
      }
    }
  }
}

// Nur der ausdrücklich angeforderte Apple-Prüflauf überträgt Dateien.
function beglaubigen(datei, ziel, profil) {
  const antwort = execFileSync('xcrun', ['notarytool', 'submit', datei, '--keychain-profile', profil,
    '--wait', '--output-format', 'json'], {encoding: 'utf8'})
  if (JSON.parse(antwort).status !== 'Accepted') throw new Error('Apple hat das Paket nicht bestätigt.')
  execFileSync('xcrun', ['stapler', 'staple', ziel])
  execFileSync('xcrun', ['stapler', 'validate', ziel])
}

async function paket(architektur, profil) {
  const name = kanal(architektur)
  const ausgabe = resolve('ausgabe', architektur)
  const basis = paketname(mitteVersion, architektur)
  const appAuftrag = einstellungen(architektur, ausgabe)
  apple.einbinden(appAuftrag, ausgabe)
  await build(appAuftrag)
  const ordner = join(ausgabe, architektur === 'arm64' ? 'mac-arm64' : 'mac')
  const programm = join(ordner, productName + '.app')
  execFileSync('codesign', ['--verify', '--deep', '--strict', programm])
  apple.pruefen(programm)
  const zip = join(ausgabe, basis + '.zip')
  const archivieren = () => aktualisierungsarchiv(programm, zip, version)
  archivieren()
  if (profil) {
    beglaubigen(zip, programm, profil)
    unlinkSync(zip)
    archivieren()
  }
  const hash = createHash('sha256')
  for await (const teil of createReadStream(zip)) hash.update(teil)
  const daten = verzeichnis(version, architektur, hash.digest('hex'), statSync(zip).size, mitteVersion)
  writeFileSync(join(ausgabe, name), JSON.stringify(daten, null, 2) + '\n')
  const zwischenstand = basis + '-Entwurf-' + process.pid + '.dmg'
  const dmg = join(ausgabe, zwischenstand)
  const optionen = await gestaltung(ausgabe)
  const auftrag = einstellungen(architektur, ausgabe)
  auftrag.targets = Platform.MAC.createTarget(['dmg'], Arch[architektur])
  auftrag.prepackaged = programm
  auftrag.config.dmg = {...optionen, artifactName: zwischenstand}
  await build(auftrag)
  const signatur = spawnSync('codesign', ['-dv', '--verbose=4', programm], {encoding: 'utf8'}).stderr
  const aussteller = signatur.match(/^Authority=(Developer ID Application: .+)$/m)?.[1]
  if (!aussteller) throw new Error('Das Paket benötigt eine Developer-ID-Signatur.')
  execFileSync('codesign', ['--force', '--timestamp', '--sign', aussteller, dmg])
  if (profil) beglaubigen(dmg, dmg, profil)
  execFileSync('xcrun', ['swift', resolve('../macos/Symbol.swift'), dmg, optionen.icon])
  execFileSync('codesign', ['--verify', '--strict', dmg])
  renameSync(dmg, join(ausgabe, basis + '.dmg'))
  console.log('Lokales Paket erstellt in ' + ausgabe)
}
module.exports = {einstellungen, aktualisierungsarchiv}
if (require.main === module) {
  const [, , architektur = process.arch, option, profil] = process.argv
  if (option && (option !== '--apple-pruefung' || !profil)) {
    throw new Error('Für die Apple-Prüfung bitte --apple-pruefung und den Profilnamen angeben.')
  }
  paket(architektur, option === '--apple-pruefung' ? profil : undefined).catch(fehler => {
    console.error(fehler.message)
    process.exit(1)
  })
}
