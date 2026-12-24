const {execFileSync} = require('node:child_process')
const {createHash} = require('node:crypto')
const {readFileSync, copyFileSync, mkdirSync} = require('node:fs')
const {dirname, join} = require('node:path')
const {getMakeNsisPath} = require('app-builder-lib/out/toolsets/windows')
const {mitteVersion} = require('./package.json')
const nsisVersion = '1.2.1'

async function werkzeugEinrichten() {
  const werkzeug = await getMakeNsisPath(nsisVersion)
  if (process.platform !== 'win32' || !werkzeug.path.endsWith('.cmd')) return werkzeug
  // Das CMD-Skript verändert Anführungszeichen in den Versionsangaben.
  // Für beide Pakete und den Starter direkt das mitgelieferte Programm verwenden.
  process.env.ELECTRON_BUILDER_NSIS_DIR = join(dirname(werkzeug.path), 'windows')
  const direkt = await getMakeNsisPath(nsisVersion)
  if (!direkt.path.endsWith('.exe')) throw new Error('Das Windows-Installationswerkzeug fehlt.')
  return direkt
}

// Die kleine Startdatei kennt beide unveränderlichen Prüfsummen. Eine Testversion
// verwendet ausschließlich lokale Pakete. Nur signierte Fassungen laden von GitHub.
async function starter(ordner, signieren) {
  const {path, env} = await werkzeugEinrichten()
  const kopf = ['!include "StdUtils.nsh"', '!define VERSION "' + mitteVersion.split('.').concat('0').slice(0, 4).join('.') + '"']
  const vorlage = join(dirname(require.resolve('app-builder-lib/package.json')), 'templates/nsis/include/StdUtils.nsh')
  copyFileSync(vorlage, join(ordner, 'StdUtils.nsh'))
  for (const chip of ['x64', 'arm64']) {
    const name = 'Mitte-' + mitteVersion + '-' + chip + '.exe'
    const hash = createHash('sha512').update(readFileSync(join(ordner, chip, name))).digest('hex')
    kopf.push('!define DATEI_' + chip.toUpperCase() + ' "' + name + '"',
      '!define HASH_' + chip.toUpperCase() + ' "' + hash + '"')
  }
  if (signieren) kopf.push('!define QUELLE "https://github.com/christianreber/mitte-os/releases/download/windows-v' + mitteVersion + '"')
  const eingabe = kopf.join('\n') + '\n' + readFileSync(join(__dirname, '../windows/starter.nsi'), 'utf8')
  execFileSync(path, ['-V2', '-INPUTCHARSET', 'UTF8', '-'], {
    env: {...process.env, ...env}, cwd: ordner, input: eingabe
  })
  const datei = join(ordner, 'Mitte-Installieren.exe')
  if (signieren) {
    if (!await signieren(datei)) throw new Error('Der Windows-Starter wurde nicht signiert.')
    return
  }
  const ziel = join(ordner, 'Testpaket')
  mkdirSync(ziel, {recursive: true})
  for (const chip of ['x64', 'arm64']) {
    const name = 'Mitte-' + mitteVersion + '-' + chip + '.exe'
    copyFileSync(join(ordner, chip, name), join(ziel, name))
  }
  copyFileSync(datei, join(ziel, 'Mitte-Installieren.exe'))
  copyFileSync(join(__dirname, '../windows/Testen.txt'), join(ziel, 'Testen.txt'))
}
module.exports = {starter, werkzeugEinrichten, nsisVersion}
