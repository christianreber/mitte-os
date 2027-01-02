const {execFileSync} = require('node:child_process')
const {readFileSync, writeFileSync, mkdtempSync, rmSync, readdirSync, existsSync} = require('node:fs')
const {join} = require('node:path')
const {tmpdir} = require('node:os')
const sharp = require('sharp')
const {version} = require('../windows/package.json')

function manifest(publisher) {
  if (!publisher || /[\r\n]/.test(publisher)) throw Error('Herausgeber für Weblinks fehlt.')
  const name = publisher.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  return readFileSync(join(__dirname, '../windows/Weblinks.xml'), 'utf8')
    .replace('{VERSION}', version + '.0').replace('{HERAUSGEBER}', () => name)
}

function tool() {
  const base = join(process.env['ProgramFiles(x86)'], 'Windows Kits', '10', 'bin')
  for (const v of readdirSync(base).filter(v => /^10\.0\.\d+\.0$/.test(v)).sort((a,b) => b.localeCompare(a, 'en', {numeric: true}))) {
    const file = join(base, v, 'x64', 'makeappx.exe')
    if (existsSync(file)) return file
  }
  throw Error('Für die Weblinks wird MakeAppx aus dem Windows SDK benötigt.')
}

function signature(file) {
  // The package name must exactly match the certificate of the signed
  // program.
  const script = '$s = Get-AuthenticodeSignature -LiteralPath $env:MITTE_PRUEFDATEI; ' +
    'if ($s.Status -ne "Valid") { throw "Ungültige Signatur" }; ' +
    '[Console]::OutputEncoding = [Text.Encoding]::UTF8; $s.SignerCertificate.Subject'
  return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script],
    {env: {...process.env, MITTE_PRUEFDATEI: file}, encoding: 'utf8'}).trim()
}

async function weblinks(target, sign) {
  const source = join(__dirname, '../windows')
  const folder = mkdtempSync(join(tmpdir(), 'Mitte-Weblinks-'))
  try {
    const recipient = join(folder, 'Weblink.exe')
    const compiler = join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe')
    execFileSync(compiler, ['/nologo', '/target:winexe', '/platform:anycpu', '/optimize+', '/out:' + recipient,
      join(source, 'Weblink.cs')], {stdio: 'inherit'})
    if (sign) await sign(recipient)
    const name = sign ? signature(recipient) : 'CN=Mitte Lokaler Test'
    writeFileSync(join(folder, 'AppxManifest.xml'), manifest(name))
    for (const n of [44, 50, 150]) {
      await sharp(join(source, 'motifs/6.svg')).resize(n, n).png().toFile(join(folder, 'Symbol' + n + '.png'))
    }
    execFileSync(tool(), ['pack', '/o', '/d', folder, '/p', target], {stdio: 'inherit'})
    if (sign) {
      await sign(target)
      if (signature(target) !== name) throw Error('Abweichender Herausgeber beim Windows-Linkpaket.')
    }
  } finally { rmSync(folder, {recursive: true, force: true, maxRetries: 3}) }
}

module.exports = {manifest, weblinks}
if (require.main === module) {
  // Only check the package structure. Nothing is signed or installed here.
  const folder = mkdtempSync(join(tmpdir(), 'Mitte-Pruefung-'))
  weblinks(join(folder, 'Weblinks.appx')).finally(() => rmSync(folder, {recursive: true, force: true}))
}
