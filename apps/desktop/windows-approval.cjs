const {createHash} = require('node:crypto')
const {execFileSync} = require('node:child_process')
const {readFileSync, writeFileSync, copyFileSync, mkdirSync, mkdtempSync, renameSync} = require('node:fs')
const {join} = require('node:path')
const {load} = require('js-yaml')
const {version, mitteVersion} = require('../windows/package.json')

const source = 'https://github.com/christianreber/mitte-os/releases/download/'
const marker = 'windows-v' + mitteVersion
const channel = 'windows-aktuell'
const base = source + channel + '/'

function signature(environment) {
  const publisherName = environment.MITTE_WINDOWS_HERAUSGEBER?.trim()
  if (!publisherName) throw new Error('Der Herausgeber der Windows-Signatur fehlt.')
  const endpoint = environment.MITTE_SIGNATUR_ENDPUNKT
  const codeSigningAccountName = environment.MITTE_SIGNATUR_KONTO
  const certificateProfileName = environment.MITTE_SIGNATUR_PROFIL
  const azure = endpoint || codeSigningAccountName || certificateProfileName
  const imprint = environment.MITTE_WINDOWS_ZERTIFIKAT
  if (imprint !== undefined) {
    if (!/^[0-9a-f]{40}$/i.test(imprint)) throw new Error('Ungültiger Fingerabdruck des Windows-Zertifikats.')
    if (azure || environment.WIN_CSC_LINK) throw new Error('Bitte nur eine Signaturquelle für Windows angeben.')
  }
  if (azure) {
    if (!/^https:\/\/[a-z0-9-]+\.codesigning\.azure\.net\/?$/.test(endpoint) ||
        !codeSigningAccountName || !certificateProfileName) {
      throw new Error('Endpunkt, Konto und Zertifikatsprofil für Microsoft Artifact Signing prüfen.')
    }
    return {azureSignOptions: {publisherName, endpoint, codeSigningAccountName, certificateProfileName}}
  }
  // The Windows thumbprint is only used for selection. The signature uses SHA-256.
  const selection = imprint ? {certificateSha1: imprint.toUpperCase()} :
    environment.WIN_CSC_LINK ? {} : {certificateSubjectName: publisherName}
  return {signtoolOptions: {publisherName, ...selection, signingHashAlgorithms: ['sha256']}}
}

function updateFile(chip, data) {
  if (!['x64', 'arm64'].includes(chip)) throw new Error('Unbekannter Windows-Prozessor.')
  const url = source + marker + '/Mitte-' + mitteVersion + '-' + chip + '.exe'
  const sha512 = createHash('sha512').update(data).digest('base64')
  // The installation package stays under its version, only the reference changes.
  return {version, releaseName: mitteVersion, files: [{url, sha512, size: data.length}], path: url, sha512}
}

function checkChannel(content, chip, publisher) {
  const entry = load(content)
  const names = [entry?.publisherName].flat()
  if (entry?.provider !== 'generic' || entry.url !== base || entry.channel !== 'windows-' + chip ||
      !publisher || names.length !== 1 || names[0] !== publisher) {
    throw new Error('Falscher Updatekanal oder Herausgeber für ' + chip)
  }
}

function prepare(folder, publisher) {
  execFileSync('pwsh.exe', ['-NoProfile', '-NonInteractive', '-File',
    join(__dirname, '../windows/signatures-check.ps1'), folder, mitteVersion, publisher],
  {windowsHide: true, stdio: 'inherit'})
  const target = mkdtempSync(join(folder, 'Vorbereitung-'))
  mkdirSync(join(target, marker))
  mkdirSync(join(target, channel))
  for (const chip of ['x64', 'arm64']) {
    const app = chip === 'x64' ? 'win-unpacked' : 'win-arm64-unpacked'
    checkChannel(readFileSync(join(folder, chip, app, 'resources/app-update.yml'), 'utf8'), chip, publisher)
    const file = 'Mitte-' + mitteVersion + '-' + chip + '.exe'
    const data = readFileSync(join(folder, chip, file))
    writeFileSync(join(target, marker, file), data)
    // JSON is valid YAML and can be checked without special tools.
    writeFileSync(join(target, channel, 'windows-' + chip + '.yml'), JSON.stringify(updateFile(chip, data), null, 2) + '\n')
  }
  copyFileSync(join(folder, 'Mitte-Installieren.exe'), join(target, marker, 'Mitte-Installieren.exe'))
  const done = join(folder, 'Freigabe-' + mitteVersion)
  renameSync(target, done)
  console.log('Signierte Dateien lokal vorbereitet', done)
}

module.exports = {basis: base, signatur: signature, checkChannel, updateFile, vorbereiten: prepare}

if (require.main === module) {
  signature(process.env)
  prepare(join(__dirname, 'ausgabe/windows/Signiert'), process.env.MITTE_WINDOWS_HERAUSGEBER.trim())
}
