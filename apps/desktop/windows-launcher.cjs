const {execFileSync} = require('node:child_process')
const {createHash} = require('node:crypto')
const {readFileSync, copyFileSync, mkdirSync} = require('node:fs')
const {dirname, join} = require('node:path')
const {getMakeNsisPath} = require('app-builder-lib/out/toolsets/windows')
const {mitteVersion} = require('../windows/package.json')
const nsisVersion = '1.2.1'

async function setUpTool() {
  const tool = await getMakeNsisPath(nsisVersion)
  if (process.platform !== 'win32' || !tool.path.endsWith('.cmd')) return tool
  // The CMD script alters quotation marks in the version fields. Use the bundled
  // program directly for both packages and the launcher.
  process.env.ELECTRON_BUILDER_NSIS_DIR = join(dirname(tool.path), 'windows')
  const direct = await getMakeNsisPath(nsisVersion)
  if (!direct.path.endsWith('.exe')) throw new Error('Das Windows-Installationswerkzeug fehlt.')
  return direct
}

// The small launcher file knows both immutable checksums. A test version uses only
// local packages. Only signed revisions download from GitHub.
async function launcher(folder, sign) {
  const {path, env} = await setUpTool()
  if (sign) {
    mkdirSync(join(folder, 'symbole'), {recursive: true})
    copyFileSync(join(folder, '../symbole/6.ico'), join(folder, 'symbole/6.ico'))
  }
  const header = ['!include "StdUtils.nsh"', '!define VERSION "' + mitteVersion.split('.').concat('0').slice(0, 4).join('.') + '"']
  const template = join(dirname(require.resolve('app-builder-lib/package.json')), 'templates/nsis/include/StdUtils.nsh')
  copyFileSync(template, join(folder, 'StdUtils.nsh'))
  for (const chip of ['x64', 'arm64']) {
    const name = 'Mitte-' + mitteVersion + '-' + chip + '.exe'
    const hash = createHash('sha512').update(readFileSync(join(folder, chip, name))).digest('hex')
    header.push('!define FILE_' + chip.toUpperCase() + ' "' + name + '"',
      '!define HASH_' + chip.toUpperCase() + ' "' + hash + '"')
  }
  if (sign) header.push('!define SOURCE_URL "https://github.com/christianreber/mitte-os/releases/download/windows-v' + mitteVersion + '"')
  const input = header.join('\n') + '\n' + readFileSync(join(__dirname, '../windows/launcher.nsi'), 'utf8')
  execFileSync(path, ['-V2', '-INPUTCHARSET', 'UTF8', '-'], {
    env: {...process.env, ...env}, cwd: folder, input: input
  })
  const file = join(folder, 'Mitte-Installieren.exe')
  if (sign) {
    if (!await sign(file)) throw new Error('Der Windows-Starter wurde nicht signiert.')
    return
  }
  const target = join(folder, 'Testpaket')
  mkdirSync(target, {recursive: true})
  for (const chip of ['x64', 'arm64']) {
    const name = 'Mitte-' + mitteVersion + '-' + chip + '.exe'
    copyFileSync(join(folder, chip, name), join(target, name))
  }
  copyFileSync(file, join(target, 'Mitte-Installieren.exe'))
  copyFileSync(join(__dirname, '../windows/testing.txt'), join(target, 'Testen.txt'))
}
module.exports = {starter: launcher, setUpTool, nsisVersion}
