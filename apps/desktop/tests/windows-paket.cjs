const assert = require('node:assert/strict')
const {mkdtempSync, readFileSync, readdirSync, rmSync, statSync, existsSync, writeFileSync} = require('node:fs')
const {join, resolve} = require('node:path')
const {tmpdir} = require('node:os')
const {createHash} = require('node:crypto')
const {execFileSync} = require('node:child_process')
const {getPath7za} = require('app-builder-lib/out/toolsets/7zip')
const {getCurrentFuseWire, FuseV1Options} = require('@electron/fuses')
const {NtExecutable, NtExecutableResource} = require('resedit')
const {extractFile, getRawHeader, listPackage} = require('@electron/asar')
const {groessen} = require('../../windows/symbole.cjs')
const {mitteVersion, version} = require('../../windows/package.json')
const {electronFuses} = require('../paketbasis.cjs')

const signiert = process.argv.includes('--signiert')
const beta = process.argv.includes('--beta')
const basis = resolve(__dirname, '../ausgabe/windows', beta ? 'Beta' : signiert ? 'Signiert' : '')
const lesen = pfad => readFileSync(pfad)

function bilder(ico) {
  assert.equal(ico.readUInt32LE(0), 65536)
  assert.equal(ico.readUInt16LE(4), groessen.length)
  return groessen.map((n, i) => {
    const pos = 6 + 16 * i
    assert.equal(ico[pos] || 256, n)
    assert.equal(ico[pos + 1] || 256, n)
    assert.equal(ico.readUInt16LE(pos + 6), 32)
    const anfang = ico.readUInt32LE(pos + 12)
    const laenge = ico.readUInt32LE(pos + 8)
    const eintrag = ico.subarray(anfang, anfang + laenge)
    assert.equal(eintrag.length, laenge)
    if (n <= 48) {
      assert.equal(eintrag.readUInt32LE(4), n)
      assert.equal(eintrag.readUInt32LE(8), n * 2)
      // Bei 16 Pixeln liegt ein Teil der geglätteten Rundung noch im Eckpixel.
      for (const ecke of [0, n - 1, n * (n - 1), n * n - 1]) {
        assert.ok(eintrag[43 + 4 * ecke] <= (n === 16 ? 13 : 0), 'Transparenter Rand')
      }
    } else {
      assert.equal(eintrag.toString('ascii', 1, 4), 'PNG')
      assert.equal(eintrag.readUInt32BE(16), n)
      assert.equal(eintrag.readUInt32BE(20), n)
    }
    return eintrag
  })
}

function programm(datei, prozessor) {
  const daten = lesen(datei)
  const kopf = daten.readUInt32LE(60)
  assert.equal(daten.readUInt32LE(kopf), 0x4550)
  assert.equal(daten.readUInt16LE(kopf + 4), prozessor)
  const exe = NtExecutable.from(daten, {ignoreCert: true})
  const {entries} = NtExecutableResource.from(exe)
  const manifest = entries.find(e => e.type === 24)
  assert.match(Buffer.from(manifest.bin).toString(), /requestedExecutionLevel level="asInvoker"/)
  const motive = entries.filter(e => e.type === 3).map(e => Buffer.from(e.bin))
  for (const bild of bilder(lesen(join(__dirname, '../ausgabe/windows/symbole/6.ico')))) {
    assert.ok(motive.some(b => b.equals(bild)), 'Falsches Programmsymbol in ' + datei)
  }
  return entries
}

async function auspacken(installer, ziel) {
  // Das mitgelieferte 7za für Windows versteht 7z, aber nicht die NSIS-Ordner.
  // NSIS bettet das bereits komprimierte Archiv mit vorangestellter Länge ein.
  const daten = lesen(installer)
  const start = daten.indexOf(Buffer.from('377abcaf271c', 'hex'))
  assert.ok(start >= 4 && start + 32 <= daten.length, 'Eingebettetes 7z-Archiv fehlt')
  const laenge = daten.readUInt32LE(start - 4)
  const kopfende = 32n + daten.readBigUInt64LE(start + 12) + daten.readBigUInt64LE(start + 20)
  assert.equal(BigInt(laenge), kopfende, 'Die Längenangaben von NSIS und 7z stimmen nicht überein')
  assert.ok(start + laenge <= daten.length, 'Unvollständiges Archiv')
  const datei = join(ziel, 'Mitte.7z')
  writeFileSync(datei, daten.subarray(start, start + laenge))
  execFileSync(await getPath7za(), ['x', '-y', '-o' + ziel, datei], {stdio: 'pipe'})
}

async function pruefen(chip) {
  const test = mkdtempSync(join(tmpdir(), 'mitte-paket-'))
  try {
    const installer = join(basis, chip, 'Mitte-' + mitteVersion + '-' + chip + '.exe')
    programm(installer, 0x14c)
    await auspacken(installer, test)
    const app = join(test, 'Mitte.exe')
    const ressourcen = programm(app, chip === 'arm64' ? 0xaa64 : 0x8664)
    const schalter = await getCurrentFuseWire(app)
    for (const [feld, wert] of Object.entries(electronFuses)) {
      const name = feld[0].toUpperCase() + feld.slice(1)
      assert.equal(schalter[FuseV1Options[name]], wert ? 49 : 48, name)
    }
    const inhalt = join(test, 'resources/app.asar')
    const siegel = JSON.parse(Buffer.from(ressourcen.find(e => e.type === 'INTEGRITY').bin))
    assert.equal(siegel[0].value, createHash('sha256').update(getRawHeader(inhalt).headerString).digest('hex'))
    const metadaten = JSON.parse(extractFile(inhalt, 'package.json'))
    assert.equal(metadaten.productName, 'Mitte')
    assert.equal(metadaten.version, version)
    assert.equal(metadaten.mitteVersion, mitteVersion)
    assert.equal(metadaten.windowsUpdates, beta ? 'beta' : signiert)
    assert.equal(beta || signiert, existsSync(join(test, 'resources/app-update.yml')))
    if (beta) {
      assert.equal(metadaten.pruefschluessel, lesen(join(__dirname, '../../windows/update-pruefschluessel.txt')).toString().trim())
      assert.deepEqual(lesen(join(test, 'resources/app-update.yml')), lesen(join(__dirname, '../../windows/beta.yml')))
    }
    if (signiert) require('../windows-freigabe.cjs').kanalPruefen(
      lesen(join(test, 'resources/app-update.yml')).toString(), chip, process.env.MITTE_WINDOWS_HERAUSGEBER?.trim())
    const dateien = listPackage(inhalt).map(p => p.replaceAll('\\', '/').slice(1))
    assert.equal(dateien.includes('windows-beta.cjs'), beta)
    assert.equal(existsSync(join(test, 'resources/Weblinks.appx')), signiert)
    assert.ok(dateien.includes('webziele.mjs'))
    for (const datei of ['hauptprozess.cjs', 'windows.cjs', 'profil.cjs', 'arbeitsbereich.cjs', 'fenster.js', 'node_modules/electron-updater/package.json']) {
      assert.ok(dateien.includes(datei), datei)
    }
    for (const name of dateien) {
      if (name.startsWith('node_modules') || name === 'medien' || name === 'package.json') continue
      assert.ok(extractFile(inhalt, name).equals(lesen(join(__dirname, '..', name))), name)
    }
    const ordner = join(test, 'resources/symbole')
    for (let i = 2; i <= 6; i++) bilder(lesen(join(ordner, i + '.ico')))
    for (let i = 1; i <= 10; i++) assert.equal(lesen(join(ordner, 'neu-' + i + '.png')).readUInt32BE(16), 32)
    assert.deepEqual(readdirSync(join(test, 'locales')).sort(), ['de.pak', 'en-US.pak'])
    console.log(chip, '· entpackter Installer, Programm, Sicherheitsoptionen, Symbole und Quellstand geprüft.')
  } finally { rmSync(test, {recursive: true, force: true, maxRetries: 3}) }
}

async function alle() {
  const chips = process.argv.slice(2).filter(wert => wert !== '--signiert' && wert !== '--beta')
  if (chips.length === 0) {
    if (!beta) {
      const starter = join(basis, 'Mitte-Installieren.exe')
      programm(starter, 0x14c)
      assert.ok(statSync(starter).size < 1024 * 1024)
    }
    chips.push('x64', 'arm64')
  }
  for (const chip of chips) await pruefen(chip)
}
alle().catch(fehler => { console.error(fehler); process.exitCode = 1 })
