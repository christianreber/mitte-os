const assert = require('node:assert/strict')
const {execFileSync} = require('node:child_process')
const {readFileSync, writeFileSync} = require('node:fs')
const {createHash} = require('node:crypto')
const {join, basename} = require('node:path')
const {paket} = require('../windows-paket.cjs')
const {vorbereiten} = require('../windows-freigabe.cjs')
const {mitteVersion} = require('../../windows/package.json')

const test = process.env.MITTE_JSIGN_TEST
const signiert = []
function signieren({path, hash, isNest}) {
  assert.equal(hash, 'sha256')
  assert.equal(isNest, false)
  execFileSync('java', ['-Djsign.cachedir=' + join(test, 'cache'), '-jar', join(test, 'jsign.jar'),
    '--storetype', 'PKCS12', '--keystore', join(test, 'test.p12'), '--storepass', 'env:MITTE_TESTPASSWORT',
    '--alg', 'SHA-256', '--tsaurl', 'http://timestamp.digicert.com', '--tsmode', 'RFC3161', path],
  {cwd: test, stdio: 'inherit', timeout: 120000})
  execFileSync('pwsh.exe', ['-NoProfile', '-NonInteractive', '-Command',
    '$s = Get-AuthenticodeSignature -LiteralPath $env:MITTE_PRUEFDATEI; ' +
    'if ($s.Status -ne "Valid" -or !$s.TimeStamperCertificate -or $s.SignerCertificate.Thumbprint -ne $env:MITTE_WINDOWS_ZERTIFIKAT) ' +
    '{ throw "Signatur, Zeitstempel oder Zertifikat falsch. $($s.StatusMessage)" }'],
  {env: {...process.env, MITTE_PRUEFDATEI: path}, stdio: 'inherit'})
  signiert.push(basename(path))
  console.log('Signatur und Zeitstempel geprüft', basename(path))
}

async function pruefen() {
  assert.equal(process.env.RUNNER_ENVIRONMENT, 'github-hosted')
  assert.equal(process.env.GITHUB_REF, 'refs/heads/versuch-jsign')
  assert.equal(process.env.MITTE_WINDOWS_HERAUSGEBER, 'Mitte Testsignatur')
  assert.match(process.env.MITTE_WINDOWS_ZERTIFIKAT, /^[A-F0-9]{40}$/)
  await paket(['--signiert'], signieren)
  for (const name of ['Weblink.exe', 'Weblinks.appx', 'Mitte.exe']) {
    assert.equal(signiert.filter(datei => datei === name).length, 2, name)
  }
  assert.equal(signiert.filter(datei => /uninstaller/i.test(datei)).length, 2)
  execFileSync(process.execPath, ['tests/windows-paket.cjs', '--signiert'], {stdio: 'inherit'})
  const ordner = join(__dirname, '../ausgabe/windows/Signiert')
  vorbereiten(ordner, process.env.MITTE_WINDOWS_HERAUSGEBER)
  const ziel = join(ordner, 'Freigabe-' + mitteVersion)
  for (const chip of ['x64', 'arm64']) {
    const liste = JSON.parse(readFileSync(join(ziel, 'windows-aktuell/windows-' + chip + '.yml')))
    const name = 'Mitte-' + mitteVersion + '-' + chip + '.exe'
    const daten = readFileSync(join(ziel, 'windows-v' + mitteVersion, name))
    const summe = createHash('sha512').update(daten).digest('base64')
    assert.equal(liste.sha512, summe)
    assert.equal(liste.files[0].sha512, summe)
    assert.equal(liste.files[0].size, daten.length)
    assert.equal(basename(liste.files[0].url), name)
  }
  for (const name of ['Mitte-Installieren.exe', 'Mitte-' + mitteVersion + '-x64.exe', 'Mitte-' + mitteVersion + '-arm64.exe']) {
    assert.equal(signiert.filter(datei => datei === name).length, 1, name)
  }
  writeFileSync(join(test, 'abschluss'), String(signiert.length), {flag: 'wx'})
  console.log(signiert.length, 'Signaturen und beide Update-Listen geprüft. Keine Veröffentlichung.')
}
pruefen().catch(fehler => { console.error(fehler); process.exitCode = 1 })
