const {build, Platform, Arch} = require('electron-builder')
const {resolve, join} = require('node:path')
const {dateien, electronFuses} = require('./paketbasis.cjs')
const {erstellen} = require('../windows/symbole.cjs')
const {productName, version, mitteVersion, main, description, author, devDependencies} = require('./package.json')
const {kennung} = require('./windows.cjs')
const {starter, werkzeugEinrichten, nsisVersion} = require('./windows-starter.cjs')

const ausgabe = resolve(__dirname, 'ausgabe/windows')
const symbole = join(ausgabe, 'symbole')

function einstellungen(chip, herausgeber) {
  if (!['x64', 'arm64'].includes(chip)) throw new Error('Unbekannter Windows-Prozessor.')
  const icon = join(symbole, '6.ico')
  const ausliefern = !!herausgeber
  return {
    projectDir: __dirname,
    targets: Platform.WINDOWS.createTarget(['nsis'], Arch[chip]),
    publish: 'never',
    config: {
      appId: kennung, productName,
      electronVersion: devDependencies.electron,
      extraMetadata: {productName, version, mitteVersion, main, description, author, windowsUpdates: ausliefern},
      directories: {app: resolve(__dirname, '../windows'), output: join(ausgabe, chip)},
      toolsets: {nsis: nsisVersion},
      files: ['package.json', {from: __dirname, to: '.', filter: [...dateien, 'windows.cjs',
        'medien/Wortmarke.svg', 'medien/Tal.webp']}],
      extraResources: [{from: symbole, to: 'symbole', filter: ['*.ico', 'neu-*.png']}],
      electronFuses: {...electronFuses},
      npmRebuild: false,
      forceCodeSigning: ausliefern,
      publish: ausliefern ? {provider: 'generic', channel: 'windows-' + chip,
        url: 'https://github.com/christianreber/mitte-os/releases/download/windows-aktuell/'} : null,
      win: {
        icon, executableName: productName,
        electronLanguages: ['de', 'en-US'],
        ...(ausliefern ? {signtoolOptions: {publisherName: herausgeber}} : {signExecutable: false})
      },
      nsis: {
        oneClick: true, perMachine: false, allowElevation: false, packElevateHelper: false,
        installerIcon: icon, uninstallerIcon: icon, installerHeaderIcon: icon,
        installerLanguages: ['de_DE'], language: '1031', multiLanguageInstaller: false,
        shortcutName: productName, createDesktopShortcut: true, createStartMenuShortcut: true,
        include: resolve(__dirname, '../windows/installation.nsh'),
        differentialPackage: ausliefern,
        artifactName: 'Mitte-' + mitteVersion + '-' + chip + '.exe'
      }
    }
  }
}

async function paket(chips) {
  const herausgeber = process.env.MITTE_WINDOWS_HERAUSGEBER
  await erstellen(symbole)
  await werkzeugEinrichten()
  let signieren
  for (const chip of chips) {
    const auftrag = einstellungen(chip, herausgeber)
    if (herausgeber) auftrag.config.afterSign = async ({packager}) => {
      signieren = datei => packager.signIf(datei)
    }
    await build(auftrag)
  }
  if (chips.includes('x64') && chips.includes('arm64')) {
    if (herausgeber && !signieren) throw new Error('Der Windows-Starter benötigt eine Signatur.')
    await starter(ausgabe, signieren)
  }
}
module.exports = {einstellungen}
if (require.main === module) paket(process.argv.length > 2 ? process.argv.slice(2) : ['x64', 'arm64']).catch(fehler => {
  console.error(fehler.message)
  process.exitCode = 1
})
