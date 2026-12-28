const {execFileSync} = require('node:child_process')
const {readFileSync, writeFileSync, mkdtempSync, rmSync, readdirSync, existsSync} = require('node:fs')
const {join} = require('node:path')
const {tmpdir} = require('node:os')
const sharp = require('sharp')
const {version} = require('../windows/package.json')

function manifest(herausgeber) {
  if (!herausgeber || /[\r\n]/.test(herausgeber)) throw Error('Herausgeber für Weblinks fehlt.')
  const name = herausgeber.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  return readFileSync(join(__dirname, '../windows/Weblinks.xml'), 'utf8')
    .replace('{VERSION}', version + '.0').replace('{HERAUSGEBER}', () => name)
}

function werkzeug() {
  const basis = join(process.env['ProgramFiles(x86)'], 'Windows Kits', '10', 'bin')
  for (const v of readdirSync(basis).filter(v => /^10\.0\.\d+\.0$/.test(v)).sort((a,b) => b.localeCompare(a, 'en', {numeric: true}))) {
    const datei = join(basis, v, 'x64', 'makeappx.exe')
    if (existsSync(datei)) return datei
  }
  throw Error('Für die Weblinks wird MakeAppx aus dem Windows SDK benötigt.')
}

function signatur(datei) {
  // Der Paketname muss genau zum Zertifikat des signierten Programms passen.
  const skript = '$s = Get-AuthenticodeSignature -LiteralPath $env:MITTE_PRUEFDATEI; ' +
    'if ($s.Status -ne "Valid") { throw "Ungültige Signatur" }; ' +
    '[Console]::OutputEncoding = [Text.Encoding]::UTF8; $s.SignerCertificate.Subject'
  return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', skript],
    {env: {...process.env, MITTE_PRUEFDATEI: datei}, encoding: 'utf8'}).trim()
}

async function weblinks(ziel, signieren) {
  const quelle = join(__dirname, '../windows')
  const ordner = mkdtempSync(join(tmpdir(), 'Mitte-Weblinks-'))
  try {
    const empfaenger = join(ordner, 'Weblink.exe')
    const compiler = join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe')
    execFileSync(compiler, ['/nologo', '/target:winexe', '/platform:anycpu', '/optimize+', '/out:' + empfaenger,
      join(quelle, 'Weblink.cs')], {stdio: 'inherit'})
    if (signieren) await signieren(empfaenger)
    const name = signieren ? signatur(empfaenger) : 'CN=Mitte Lokaler Test'
    writeFileSync(join(ordner, 'AppxManifest.xml'), manifest(name))
    for (const n of [44, 50, 150]) {
      await sharp(join(quelle, 'motive/6.svg')).resize(n, n).png().toFile(join(ordner, 'Symbol' + n + '.png'))
    }
    execFileSync(werkzeug(), ['pack', '/o', '/d', ordner, '/p', ziel], {stdio: 'inherit'})
    if (signieren) {
      await signieren(ziel)
      if (signatur(ziel) !== name) throw Error('Abweichender Herausgeber beim Windows-Linkpaket.')
    }
  } finally { rmSync(ordner, {recursive: true, force: true, maxRetries: 3}) }
}

module.exports = {manifest, weblinks}
if (require.main === module) {
  // Nur die Paketstruktur prüfen. Hier wird weder signiert noch installiert.
  const ordner = mkdtempSync(join(tmpdir(), 'Mitte-Pruefung-'))
  weblinks(join(ordner, 'Weblinks.appx')).finally(() => rmSync(ordner, {recursive: true, force: true}))
}
