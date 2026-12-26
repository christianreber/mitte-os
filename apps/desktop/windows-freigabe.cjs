const {createHash} = require('node:crypto')
const {execFileSync} = require('node:child_process')
const {readFileSync, writeFileSync, copyFileSync, mkdirSync, mkdtempSync, renameSync} = require('node:fs')
const {join} = require('node:path')
const {load} = require('js-yaml')
const {version, mitteVersion} = require('../windows/package.json')

const quelle = 'https://github.com/christianreber/mitte-os/releases/download/'
const marke = 'windows-v' + mitteVersion
const kanal = 'windows-aktuell'
const basis = quelle + kanal + '/'

function signatur(umgebung) {
  const publisherName = umgebung.MITTE_WINDOWS_HERAUSGEBER?.trim()
  if (!publisherName) throw new Error('Der Herausgeber der Windows-Signatur fehlt.')
  const endpoint = umgebung.MITTE_SIGNATUR_ENDPUNKT
  const codeSigningAccountName = umgebung.MITTE_SIGNATUR_KONTO
  const certificateProfileName = umgebung.MITTE_SIGNATUR_PROFIL
  const azure = endpoint || codeSigningAccountName || certificateProfileName
  const abdruck = umgebung.MITTE_WINDOWS_ZERTIFIKAT
  if (abdruck !== undefined) {
    if (!/^[0-9a-f]{40}$/i.test(abdruck)) throw new Error('Ungültiger Fingerabdruck des Windows-Zertifikats.')
    if (azure || umgebung.WIN_CSC_LINK) throw new Error('Bitte nur eine Signaturquelle für Windows angeben.')
  }
  if (azure) {
    if (!/^https:\/\/[a-z0-9-]+\.codesigning\.azure\.net\/?$/.test(endpoint) ||
        !codeSigningAccountName || !certificateProfileName) {
      throw new Error('Endpunkt, Konto und Zertifikatsprofil für Microsoft Artifact Signing prüfen.')
    }
    return {azureSignOptions: {publisherName, endpoint, codeSigningAccountName, certificateProfileName}}
  }
  // Der Windows-Fingerabdruck dient nur zur Auswahl. Die Signatur verwendet SHA-256.
  const auswahl = abdruck ? {certificateSha1: abdruck.toUpperCase()} :
    umgebung.WIN_CSC_LINK ? {} : {certificateSubjectName: publisherName}
  return {signtoolOptions: {publisherName, ...auswahl, signingHashAlgorithms: ['sha256']}}
}

function updateDatei(chip, daten) {
  if (!['x64', 'arm64'].includes(chip)) throw new Error('Unbekannter Windows-Prozessor.')
  const url = quelle + marke + '/Mitte-' + mitteVersion + '-' + chip + '.exe'
  const sha512 = createHash('sha512').update(daten).digest('base64')
  // Das Installationspaket bleibt unter seiner Version, nur der Verweis wechselt.
  return {version, releaseName: mitteVersion, files: [{url, sha512, size: daten.length}], path: url, sha512}
}

function kanalPruefen(inhalt, chip, herausgeber) {
  const eintrag = load(inhalt)
  const namen = [eintrag?.publisherName].flat()
  if (eintrag?.provider !== 'generic' || eintrag.url !== basis || eintrag.channel !== 'windows-' + chip ||
      !herausgeber || namen.length !== 1 || namen[0] !== herausgeber) {
    throw new Error('Falscher Updatekanal oder Herausgeber für ' + chip)
  }
}

function vorbereiten(ordner, herausgeber) {
  execFileSync('pwsh.exe', ['-NoProfile', '-NonInteractive', '-File',
    join(__dirname, '../windows/signaturen-pruefen.ps1'), ordner, mitteVersion, herausgeber],
  {windowsHide: true, stdio: 'inherit'})
  const ziel = mkdtempSync(join(ordner, 'Vorbereitung-'))
  mkdirSync(join(ziel, marke))
  mkdirSync(join(ziel, kanal))
  for (const chip of ['x64', 'arm64']) {
    const app = chip === 'x64' ? 'win-unpacked' : 'win-arm64-unpacked'
    kanalPruefen(readFileSync(join(ordner, chip, app, 'resources/app-update.yml'), 'utf8'), chip, herausgeber)
    const datei = 'Mitte-' + mitteVersion + '-' + chip + '.exe'
    const daten = readFileSync(join(ordner, chip, datei))
    writeFileSync(join(ziel, marke, datei), daten)
    // JSON ist gültiges YAML und lässt sich auch ohne spezielle Werkzeuge prüfen.
    writeFileSync(join(ziel, kanal, 'windows-' + chip + '.yml'), JSON.stringify(updateDatei(chip, daten), null, 2) + '\n')
  }
  copyFileSync(join(ordner, 'Mitte-Installieren.exe'), join(ziel, marke, 'Mitte-Installieren.exe'))
  const fertig = join(ordner, 'Freigabe-' + mitteVersion)
  renameSync(ziel, fertig)
  console.log('Signierte Dateien lokal vorbereitet', fertig)
}

module.exports = {basis, signatur, kanalPruefen, updateDatei, vorbereiten}

if (require.main === module) {
  signatur(process.env)
  vorbereiten(join(__dirname, 'ausgabe/windows/Signiert'), process.env.MITTE_WINDOWS_HERAUSGEBER.trim())
}
