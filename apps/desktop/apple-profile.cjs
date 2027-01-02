const {execFileSync} = require('node:child_process')
const {existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync} = require('node:fs')
const {homedir} = require('node:os')
const {join, resolve} = require('node:path')
const plist = require('plist')

const appId = 'de.mitte.os'
const app = 'com.apple.application-identifier'
const team = 'com.apple.developer.team-identifier'
const domains = 'com.apple.developer.associated-domains'
const associations = ['webcredentials:mitte.de', 'applinks:mitte.de']

function suitable(profile) {
  const permissions = profile.Entitlements
  const allowed = permissions?.[domains]
  return Array.isArray(profile.Platform) && profile.Platform.includes('OSX') && profile.ProvisionsAllDevices === true &&
    profile.ExpirationDate > new Date() && /^[A-Z0-9]{10}$/.test(permissions?.[team]) &&
    permissions[app] === permissions[team] + '.' + appId &&
    (allowed === '*' || (Array.isArray(allowed) && (allowed.includes('*') || associations.every(w => allowed.includes(w)))))
}

function read(file) {
  const content = execFileSync('/usr/bin/security', ['cms', '-D', '-i', file], {stdio: 'pipe'})
  return plist.parse(content.toString())
}

function select() {
  if (process.env.MITTE_MAC_PROFIL) {
    const file = resolve(process.env.MITTE_MAC_PROFIL)
    const profile = read(file)
    if (suitable(profile)) return {datei: file, profil: profile}
    throw new Error('MITTE_MAC_PROFIL muss auf ein gültiges Developer-ID-Profil für Mitte mit Domainfreigabe zeigen.')
  }
  const matching = []
  for (const place of ['Developer/Xcode/UserData', 'MobileDevice']) {
    const folder = join(homedir(), 'Library', place, 'Provisioning Profiles')
    if (!existsSync(folder)) continue
    for (const name of readdirSync(folder).filter(name => name.endsWith('.provisionprofile'))) {
      const file = join(folder, name)
      let profile
      try { profile = read(file) } catch { continue }
      if (suitable(profile)) matching.push({datei: file, profil: profile})
    }
  }
  if (!matching.length) throw new Error('Apple-Profil für Mitte fehlt. Bitte MITTE_MAC_PROFIL wie in apps/macos/README.md beschrieben setzen.')
  return matching.sort((a, b) => b.profil.ExpirationDate - a.profil.ExpirationDate)[0]
}

function include(job, output) {
  const {datei: file, profil: profile} = select()
  const mac = job.config.mac
  mac.extendInfo.NSUserActivityTypes = ['NSUserActivityTypeBrowsingWeb']
  const permissions = plist.parse(readFileSync(mac.entitlements, 'utf8'))
  permissions[app] = profile.Entitlements[app]
  permissions[team] = profile.Entitlements[team]
  permissions[domains] = associations
  mkdirSync(join(output, 'Werkzeug'), {recursive: true})
  mac.entitlements = join(output, 'Werkzeug', 'Mitte.plist')
  writeFileSync(mac.entitlements, plist.build(permissions))
  mac.provisioningProfile = file
}

function check(program) {
  const profile = read(join(program, 'Contents', 'embedded.provisionprofile'))
  const signature = execFileSync('/usr/bin/codesign', ['-d', '--entitlements', ':-', program], {stdio: 'pipe'})
  const permissions = plist.parse(signature.toString())
  if (!suitable(profile) || permissions[app] !== profile.Entitlements[app] || permissions[team] !== profile.Entitlements[team] ||
      !Array.isArray(permissions[domains]) || permissions[domains].length !== associations.length ||
      !associations.every(w => permissions[domains].includes(w))) {
    throw new Error('Apple-Profil, Signatur und Domains für Passkeys und Links stimmen nicht überein.')
  }
  return permissions[app]
}

module.exports = {appId, geeignet: suitable, include, pruefen: check}
