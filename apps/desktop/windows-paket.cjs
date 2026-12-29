const {build, Platform, Arch} = require('electron-builder')
const {resolve, join} = require('node:path')
const {dateien, electronFuses} = require('./paketbasis.cjs')
const {erstellen} = require('../windows/symbole.cjs')
const {productName, main, description, author, devDependencies} = require('./package.json')
const {version, mitteVersion} = require('../windows/package.json')
const {readFileSync} = require('node:fs')
const {kennung} = require('./windows.cjs')
const {starter, werkzeugEinrichten, nsisVersion} = require('./windows-starter.cjs')
const {basis, signatur} = require('./windows-freigabe.cjs')
const {weblinks} = require('./windows-weblinks.cjs')

const ausgabe = resolve(__dirname, 'ausgabe/windows')
const symbole = join(ausgabe, 'symbole')

function einstellungen(chip, herausgeber, umgebung = process.env, beta = false) {
  if (!['x64', 'arm64'].includes(chip)) throw new Error('Unbekannter Windows-Prozessor.')
  const icon = join(symbole, '6.ico')
  const ausliefern = !!herausgeber
  if (beta && ausliefern) throw new Error('Zwei Updatekanäle gleichzeitig sind nicht zulässig.')
  const pruefschluessel = beta && readFileSync(join(__dirname, '../windows/update-pruefschluessel.txt'), 'utf8').trim()
  return {
    projectDir: __dirname,
    targets: Platform.WINDOWS.createTarget(['nsis'], Arch[chip]),
    publish: 'never',
    config: {
      appId: kennung, productName,
      electronVersion: devDependencies.electron,
      extraMetadata: {productName, version, mitteVersion, main, description, author,
        windowsUpdates: beta ? 'beta' : ausliefern, ...(beta ? {pruefschluessel} : {})},
      directories: {app: resolve(__dirname, '../windows'), output: join(ausgabe, beta ? 'Beta' : ausliefern ? 'Signiert' : '', chip)},
      toolsets: {nsis: nsisVersion},
      files: ['package.json', {from: __dirname, to: '.', filter: [...dateien, 'windows.cjs',
        ...(beta ? ['windows-beta.cjs'] : []), 'medien/Wortmarke.svg', 'medien/Tal.webp']}],
      extraResources: [{from: symbole, to: 'symbole', filter: ['*.ico', 'neu-*.png']},
        ...(beta ? [{from: join(__dirname, '../windows/beta.yml'), to: 'app-update.yml'}] : [])],
      electronFuses: {...electronFuses},
      npmRebuild: false,
      forceCodeSigning: ausliefern,
      publish: ausliefern ? {provider: 'generic', channel: 'windows-' + chip, url: basis} : null,
      win: {
        icon, executableName: productName,
        electronLanguages: ['de', 'en-US'],
        verifyUpdateCodeSignature: true,
        ...(ausliefern ? signatur({...umgebung, MITTE_WINDOWS_HERAUSGEBER: herausgeber}) : {signExecutable: false})
      },
      nsis: {
        oneClick: true, perMachine: false, allowElevation: false, packElevateHelper: false,
        installerIcon: icon, uninstallerIcon: icon, installerHeaderIcon: icon,
        installerLanguages: ['de_DE'], language: '1031', multiLanguageInstaller: false,
        shortcutName: productName, createDesktopShortcut: true, createStartMenuShortcut: true,
        include: resolve(__dirname, '../windows/installation.nsh'),
        differentialPackage: false,
        artifactName: 'Mitte-' + mitteVersion + '-' + chip + '.exe'
      }
    }
  }
}

async function paket(argumente, signaturfunktion) {
  const signiert = argumente.includes('--signiert')
  const beta = argumente.includes('--beta')
  if (beta && signiert) throw new Error('Bitte nur einen Updatekanal wählen.')
  const chips = argumente.filter(wert => wert !== '--signiert' && wert !== '--beta')
  if (!chips.length) chips.push('x64', 'arm64')
  const herausgeber = signiert && process.env.MITTE_WINDOWS_HERAUSGEBER?.trim()
  if (signiert) {
    signatur(process.env)
    if (process.platform !== 'win32' || chips.length !== 2 || !chips.includes('x64') || !chips.includes('arm64')) {
      throw new Error('Signierte Pakete auf Windows für beide Prozessoren zusammen erstellen.')
    }
  }
  await erstellen(symbole)
  await werkzeugEinrichten()
  let signieren
  for (const chip of chips) {
    const auftrag = einstellungen(chip, herausgeber, process.env, beta)
    if (herausgeber && signaturfunktion) {
      auftrag.config.win.signtoolOptions = {publisherName: herausgeber, signingHashAlgorithms: ['sha256'], sign: signaturfunktion}
    }
    if (herausgeber) auftrag.config.afterSign = async ({packager, appOutDir}) => {
      signieren = datei => packager.signIf(datei)
      await weblinks(join(appOutDir, 'resources', 'Weblinks.appx'), signieren)
    }
    await build(auftrag)
  }
  if (!beta && chips.includes('x64') && chips.includes('arm64')) {
    if (herausgeber && !signieren) throw new Error('Der Windows-Starter benötigt eine Signatur.')
    const ziel = signiert ? join(ausgabe, 'Signiert') : ausgabe
    await starter(ziel, signieren)
  }
}
module.exports = {einstellungen, paket}
if (require.main === module) paket(process.argv.slice(2)).catch(fehler => {
  console.error(fehler.message)
  process.exitCode = 1
})
