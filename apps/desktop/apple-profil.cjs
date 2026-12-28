const {execFileSync} = require('node:child_process')
const {existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync} = require('node:fs')
const {homedir} = require('node:os')
const {join, resolve} = require('node:path')
const plist = require('plist')

const appId = 'de.mitte.os'
const app = 'com.apple.application-identifier'
const team = 'com.apple.developer.team-identifier'
const domains = 'com.apple.developer.associated-domains'
const zuordnungen = ['webcredentials:mitte.de', 'applinks:mitte.de']

function geeignet(profil) {
  const rechte = profil.Entitlements
  const erlaubt = rechte?.[domains]
  return Array.isArray(profil.Platform) && profil.Platform.includes('OSX') && profil.ProvisionsAllDevices === true &&
    profil.ExpirationDate > new Date() && /^[A-Z0-9]{10}$/.test(rechte?.[team]) &&
    rechte[app] === rechte[team] + '.' + appId &&
    (erlaubt === '*' || (Array.isArray(erlaubt) && (erlaubt.includes('*') || zuordnungen.every(w => erlaubt.includes(w)))))
}

function lesen(datei) {
  const inhalt = execFileSync('/usr/bin/security', ['cms', '-D', '-i', datei], {stdio: 'pipe'})
  return plist.parse(inhalt.toString())
}

function auswaehlen() {
  if (process.env.MITTE_MAC_PROFIL) {
    const datei = resolve(process.env.MITTE_MAC_PROFIL)
    const profil = lesen(datei)
    if (geeignet(profil)) return {datei, profil}
    throw new Error('MITTE_MAC_PROFIL muss auf ein gültiges Developer-ID-Profil für Mitte mit Domainfreigabe zeigen.')
  }
  const passend = []
  for (const ort of ['Developer/Xcode/UserData', 'MobileDevice']) {
    const ordner = join(homedir(), 'Library', ort, 'Provisioning Profiles')
    if (!existsSync(ordner)) continue
    for (const name of readdirSync(ordner).filter(name => name.endsWith('.provisionprofile'))) {
      const datei = join(ordner, name)
      let profil
      try { profil = lesen(datei) } catch { continue }
      if (geeignet(profil)) passend.push({datei, profil})
    }
  }
  if (!passend.length) throw new Error('Apple-Profil für Mitte fehlt. Bitte MITTE_MAC_PROFIL wie in apps/macos/README.md beschrieben setzen.')
  return passend.sort((a, b) => b.profil.ExpirationDate - a.profil.ExpirationDate)[0]
}

function einbinden(auftrag, ausgabe) {
  const {datei, profil} = auswaehlen()
  const mac = auftrag.config.mac
  mac.extendInfo.NSUserActivityTypes = ['NSUserActivityTypeBrowsingWeb']
  const rechte = plist.parse(readFileSync(mac.entitlements, 'utf8'))
  rechte[app] = profil.Entitlements[app]
  rechte[team] = profil.Entitlements[team]
  rechte[domains] = zuordnungen
  mkdirSync(join(ausgabe, 'Werkzeug'), {recursive: true})
  mac.entitlements = join(ausgabe, 'Werkzeug', 'Mitte.plist')
  writeFileSync(mac.entitlements, plist.build(rechte))
  mac.provisioningProfile = datei
}

function pruefen(programm) {
  const profil = lesen(join(programm, 'Contents', 'embedded.provisionprofile'))
  const signatur = execFileSync('/usr/bin/codesign', ['-d', '--entitlements', ':-', programm], {stdio: 'pipe'})
  const rechte = plist.parse(signatur.toString())
  if (!geeignet(profil) || rechte[app] !== profil.Entitlements[app] || rechte[team] !== profil.Entitlements[team] ||
      !Array.isArray(rechte[domains]) || rechte[domains].length !== zuordnungen.length ||
      !zuordnungen.every(w => rechte[domains].includes(w))) {
    throw new Error('Apple-Profil, Signatur und Domains für Passkeys und Links stimmen nicht überein.')
  }
  return rechte[app]
}

module.exports = {appId, geeignet, einbinden, pruefen}
