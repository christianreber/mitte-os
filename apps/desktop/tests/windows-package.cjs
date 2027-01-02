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
const {groessen: sizes} = require('../../windows/icons.cjs')
const {mitteVersion, version} = require('../../windows/package.json')
const {electronFuses} = require('../package-base.cjs')

const signed = process.argv.includes('--signiert')
const beta = process.argv.includes('--beta')
const base = resolve(__dirname, '../ausgabe/windows', beta ? 'Beta' : signed ? 'Signiert' : '')
const read = path => readFileSync(path)

function images(ico) {
  assert.equal(ico.readUInt32LE(0), 65536)
  assert.equal(ico.readUInt16LE(4), sizes.length)
  return sizes.map((n, i) => {
    const pos = 6 + 16 * i
    assert.equal(ico[pos] || 256, n)
    assert.equal(ico[pos + 1] || 256, n)
    assert.equal(ico.readUInt16LE(pos + 6), 32)
    const start = ico.readUInt32LE(pos + 12)
    const length = ico.readUInt32LE(pos + 8)
    const entry = ico.subarray(start, start + length)
    assert.equal(entry.length, length)
    if (n <= 48) {
      assert.equal(entry.readUInt32LE(4), n)
      assert.equal(entry.readUInt32LE(8), n * 2)
      // At 16 pixels, part of the anti-aliased rounding still falls in the
      // corner pixel.
      for (const corner of [0, n - 1, n * (n - 1), n * n - 1]) {
        assert.ok(entry[43 + 4 * corner] <= (n === 16 ? 13 : 0), 'Transparenter Rand')
      }
    } else {
      assert.equal(entry.toString('ascii', 1, 4), 'PNG')
      assert.equal(entry.readUInt32BE(16), n)
      assert.equal(entry.readUInt32BE(20), n)
    }
    return entry
  })
}

function program(file, processor) {
  const data = read(file)
  const header = data.readUInt32LE(60)
  assert.equal(data.readUInt32LE(header), 0x4550)
  assert.equal(data.readUInt16LE(header + 4), processor)
  const exe = NtExecutable.from(data, {ignoreCert: true})
  const {entries} = NtExecutableResource.from(exe)
  const manifest = entries.find(e => e.type === 24)
  assert.match(Buffer.from(manifest.bin).toString(), /requestedExecutionLevel level="asInvoker"/)
  const motifs = entries.filter(e => e.type === 3).map(e => Buffer.from(e.bin))
  for (const image of images(read(join(__dirname, '../ausgabe/windows/symbole/6.ico')))) {
    assert.ok(motifs.some(b => b.equals(image)), 'Falsches Programmsymbol in ' + file)
  }
  return entries
}

async function unpack(installer, target) {
  // The bundled 7za for Windows understands 7z, but not the NSIS folders. NSIS
  // embeds the already compressed archive with a length prefix.
  const data = read(installer)
  const start = data.indexOf(Buffer.from('377abcaf271c', 'hex'))
  assert.ok(start >= 4 && start + 32 <= data.length, 'Eingebettetes 7z-Archiv fehlt')
  const length = data.readUInt32LE(start - 4)
  const headerEnd = 32n + data.readBigUInt64LE(start + 12) + data.readBigUInt64LE(start + 20)
  assert.equal(BigInt(length), headerEnd, 'Die Längenangaben von NSIS und 7z stimmen nicht überein')
  assert.ok(start + length <= data.length, 'Unvollständiges Archiv')
  const file = join(target, 'Mitte.7z')
  writeFileSync(file, data.subarray(start, start + length))
  execFileSync(await getPath7za(), ['x', '-y', '-o' + target, file], {stdio: 'pipe'})
}

async function check(chip) {
  const test = mkdtempSync(join(tmpdir(), 'mitte-paket-'))
  try {
    const installer = join(base, chip, 'Mitte-' + mitteVersion + '-' + chip + '.exe')
    program(installer, 0x14c)
    await unpack(installer, test)
    const app = join(test, 'Mitte.exe')
    const resources = program(app, chip === 'arm64' ? 0xaa64 : 0x8664)
    const toggle = await getCurrentFuseWire(app)
    for (const [field, value] of Object.entries(electronFuses)) {
      const name = field[0].toUpperCase() + field.slice(1)
      assert.equal(toggle[FuseV1Options[name]], value ? 49 : 48, name)
    }
    const content = join(test, 'resources/app.asar')
    const seal = JSON.parse(Buffer.from(resources.find(e => e.type === 'INTEGRITY').bin))
    assert.equal(seal[0].value, createHash('sha256').update(getRawHeader(content).headerString).digest('hex'))
    const metadata = JSON.parse(extractFile(content, 'package.json'))
    assert.equal(metadata.productName, 'Mitte')
    assert.equal(metadata.version, version)
    assert.equal(metadata.mitteVersion, mitteVersion)
    assert.equal(metadata.windowsUpdates, beta ? 'beta' : signed)
    assert.equal(beta || signed, existsSync(join(test, 'resources/app-update.yml')))
    if (beta) {
      assert.equal(metadata.pruefschluessel, read(join(__dirname, '../../windows/update-public-key.txt')).toString().trim())
      assert.deepEqual(read(join(test, 'resources/app-update.yml')), read(join(__dirname, '../../windows/beta.yml')))
    }
    if (signed) require('../windows-approval.cjs').checkChannel(
      read(join(test, 'resources/app-update.yml')).toString(), chip, process.env.MITTE_WINDOWS_HERAUSGEBER?.trim())
    const files = listPackage(content).map(p => p.replaceAll('\\', '/').slice(1))
    assert.equal(files.includes('windows-beta.cjs'), beta)
    assert.equal(existsSync(join(test, 'resources/Weblinks.appx')), signed)
    assert.ok(files.includes('web-targets.mjs'))
    for (const file of ['main.cjs', 'windows.cjs', 'profile.cjs', 'workspace.cjs', 'window.js', 'node_modules/electron-updater/package.json']) {
      assert.ok(files.includes(file), file)
    }
    for (const name of files) {
      if (name.startsWith('node_modules') || name === 'media' || name === 'package.json') continue
      assert.ok(extractFile(content, name).equals(read(join(__dirname, '..', name))), name)
    }
    const folder = join(test, 'resources/symbole')
    for (let i = 2; i <= 6; i++) images(read(join(folder, i + '.ico')))
    for (let i = 1; i <= 10; i++) assert.equal(read(join(folder, 'neu-' + i + '.png')).readUInt32BE(16), 32)
    assert.deepEqual(readdirSync(join(test, 'locales')).sort(), ['de.pak', 'en-US.pak'])
    console.log(chip, '· entpackter Installer, Programm, Sicherheitsoptionen, Symbole und Quellstand geprüft.')
  } finally { rmSync(test, {recursive: true, force: true, maxRetries: 3}) }
}

async function all() {
  const chips = process.argv.slice(2).filter(value => value !== '--signiert' && value !== '--beta')
  if (chips.length === 0) {
    if (!beta) {
      const launcher = join(base, 'Mitte-Installieren.exe')
      program(launcher, 0x14c)
      assert.ok(statSync(launcher).size < 1024 * 1024)
    }
    chips.push('x64', 'arm64')
  }
  for (const chip of chips) await check(chip)
}
all().catch(error => { console.error(error); process.exitCode = 1 })
