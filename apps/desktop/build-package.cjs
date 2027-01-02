const {build, Platform, Arch} = require('electron-builder')
const {execFileSync, spawnSync} = require('node:child_process')
const {createHash} = require('node:crypto')
const {mkdirSync, createReadStream, statSync, writeFileSync, renameSync, unlinkSync} = require('node:fs')
const {join, resolve} = require('node:path')
const {dateien: files, electronFuses} = require('./package-base.cjs')
const {gestaltung: styling} = require('./installation.cjs')
const apple = require('./apple-profile.cjs')
const {productName, version, mitteVersion} = require('./package.json')
const {kanal: channel, packageName, directory} = require('./update.cjs')
const {merkmal: feature} = require('./profile-mac.cjs')

function updateArchive(program, zip, version) {
  const file = join(program, 'Contents', 'Info.plist')
  execFileSync('/usr/bin/xattr', ['-w', feature, version, file])
  try {
    execFileSync('ditto', ['-c', '-k', '--sequesterRsrc', '--keepParent', program, zip])
  } finally {
    execFileSync('/usr/bin/xattr', ['-d', feature, file])
  }
}

function settings(architecture, output) {
  const helpers = join(output, 'Werkzeug', 'Mitte-Symbol')
  const passkey = join(output, 'Werkzeug', 'Mitte-Passkey.node')
  return {
    targets: Platform.MAC.createTarget(['dir'], Arch[architecture]),
    publish: 'never',
    config: {
      appId: apple.appId,
      productName,
      directories: {output: output},
      beforePack() {
        mkdirSync(join(output, 'Werkzeug'), {recursive: true})
        const target = architecture === 'arm64' ? 'arm64' : 'x86_64'
        // On Intel, too, the helper must already carry a provisional signature before the
        // main program is signed. The package build replaces it with the Developer ID.
        execFileSync('xcrun', ['swiftc', '-O', '-target', target + '-apple-macos13.0', '-Xlinker', '-adhoc_codesign',
          resolve('../macos/AppIcon.swift'), '-o', helpers])
        execFileSync('xcrun', ['clang', '-O2', '-Wall', '-Werror', '-fobjc-arc', '-bundle',
          '-target', target + '-apple-macos13.0', '-I', require('node-api-headers').include_dir,
          '-undefined', 'dynamic_lookup', '-framework', 'AppKit', '-framework', 'AuthenticationServices',
          '-Wl,-adhoc_codesign', resolve('../macos/Passkey.m'), '-o', passkey])
      },
      extraFiles: [{from: helpers, to: 'MacOS/Mitte-Symbol'}, {from: passkey, to: 'Frameworks/Mitte-Passkey.node'}],
      files: [...files, 'icon.cjs', 'passkey-mac.cjs', 'profile-mac.cjs', 'media/**'],
      forceCodeSigning: true,
      protocols: [{name: productName, schemes: ['mitte']}],
      electronFuses: {...electronFuses},
      mac: {
        electronLanguages: ['de', 'en'],
        // Data files are already protected by the signature of the enclosing bundle.
        signIgnore: ['\\.(pak|dat|bin|icns|asar)$'],
        icon: resolve('../macos/app-icon.icns'),
        category: 'public.app-category.productivity',
        hardenedRuntime: true,
        entitlements: resolve('../macos/permissions.plist'),
        entitlementsInherit: resolve('../macos/permissions.plist'),
        notarize: false,
        extendInfo: {CFBundleDevelopmentRegion: 'de',
          NSMicrophoneUsageDescription: 'Mitte braucht das Mikrofon für Anrufe, wenn du es einschaltest.',
          NSCameraUsageDescription: 'Mitte braucht die Kamera für Videoanrufe, wenn du sie einschaltest.'}
      }
    }
  }
}

// Only the explicitly requested Apple check run transfers files.
function certify(file, target, profile) {
  const reply = execFileSync('xcrun', ['notarytool', 'submit', file, '--keychain-profile', profile,
    '--wait', '--output-format', 'json'], {encoding: 'utf8'})
  if (JSON.parse(reply).status !== 'Accepted') throw new Error('Apple hat das Paket nicht bestätigt.')
  execFileSync('xcrun', ['stapler', 'staple', target])
  execFileSync('xcrun', ['stapler', 'validate', target])
}

async function pkg(architecture, profile) {
  const name = channel(architecture)
  const output = resolve('ausgabe', architecture)
  const base = packageName(mitteVersion, architecture)
  const appJob = settings(architecture, output)
  apple.include(appJob, output)
  await build(appJob)
  const folder = join(output, architecture === 'arm64' ? 'mac-arm64' : 'mac')
  const program = join(folder, productName + '.app')
  execFileSync('codesign', ['--verify', '--deep', '--strict', program])
  apple.pruefen(program)
  const zip = join(output, base + '.zip')
  const archive = () => updateArchive(program, zip, version)
  archive()
  if (profile) {
    certify(zip, program, profile)
    unlinkSync(zip)
    archive()
  }
  const hash = createHash('sha256')
  for await (const part of createReadStream(zip)) hash.update(part)
  const data = directory(version, architecture, hash.digest('hex'), statSync(zip).size, mitteVersion)
  writeFileSync(join(output, name), JSON.stringify(data, null, 2) + '\n')
  const interimState = base + '-Entwurf-' + process.pid + '.dmg'
  const dmg = join(output, interimState)
  const options = await styling(output)
  const job = settings(architecture, output)
  job.targets = Platform.MAC.createTarget(['dmg'], Arch[architecture])
  job.prepackaged = program
  job.config.dmg = {...options, artifactName: interimState}
  await build(job)
  const signature = spawnSync('codesign', ['-dv', '--verbose=4', program], {encoding: 'utf8'}).stderr
  const issuer = signature.match(/^Authority=(Developer ID Application: .+)$/m)?.[1]
  if (!issuer) throw new Error('Das Paket benötigt eine Developer-ID-Signatur.')
  execFileSync('codesign', ['--force', '--timestamp', '--sign', issuer, dmg])
  if (profile) certify(dmg, dmg, profile)
  execFileSync('xcrun', ['swift', resolve('../macos/Icon.swift'), dmg, options.icon])
  execFileSync('codesign', ['--verify', '--strict', dmg])
  renameSync(dmg, join(output, base + '.dmg'))
  console.log('Lokales Paket erstellt in ' + output)
}
module.exports = {einstellungen: settings, updateArchive}
if (require.main === module) {
  const [, , architecture = process.arch, option, profile] = process.argv
  if (option && (option !== '--apple-pruefung' || !profile)) {
    throw new Error('Für die Apple-Prüfung bitte --apple-pruefung und den Profilnamen angeben.')
  }
  pkg(architecture, option === '--apple-pruefung' ? profile : undefined).catch(error => {
    console.error(error.message)
    process.exit(1)
  })
}
