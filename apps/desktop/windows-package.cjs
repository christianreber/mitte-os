const {build, Platform, Arch} = require('electron-builder')
const {resolve, join} = require('node:path')
const {dateien: files, electronFuses} = require('./package-base.cjs')
const {erstellen: create} = require('../windows/icons.cjs')
const {productName, main, description, author, devDependencies} = require('./package.json')
const {version, mitteVersion} = require('../windows/package.json')
const {readFileSync} = require('node:fs')
const {kennung: identifier} = require('./windows.cjs')
const {starter: launcher, setUpTool, nsisVersion} = require('./windows-launcher.cjs')
const {basis: base, signatur: signature} = require('./windows-approval.cjs')
const {weblinks} = require('./windows-weblinks.cjs')

const output = resolve(__dirname, 'ausgabe/windows')
const icons = join(output, 'symbole')

function settings(chip, publisher, environment = process.env, beta = false) {
  if (!['x64', 'arm64'].includes(chip)) throw new Error('Unbekannter Windows-Prozessor.')
  const icon = join(icons, '6.ico')
  const deliver = !!publisher
  if (beta && deliver) throw new Error('Zwei Updatekanäle gleichzeitig sind nicht zulässig.')
  const checkKey = beta && readFileSync(join(__dirname, '../windows/update-public-key.txt'), 'utf8').trim()
  return {
    projectDir: __dirname,
    targets: Platform.WINDOWS.createTarget(['nsis'], Arch[chip]),
    publish: 'never',
    config: {
      appId: identifier, productName,
      electronVersion: devDependencies.electron,
      extraMetadata: {productName, version, mitteVersion, main, description, author,
        windowsUpdates: beta ? 'beta' : deliver, ...(beta ? {pruefschluessel: checkKey} : {})},
      directories: {app: resolve(__dirname, '../windows'), output: join(output, beta ? 'Beta' : deliver ? 'Signiert' : '', chip)},
      toolsets: {nsis: nsisVersion},
      files: ['package.json', {from: __dirname, to: '.', filter: [...files, 'windows.cjs',
        ...(beta ? ['windows-beta.cjs'] : []), 'media/Wordmark.svg', 'media/valley.webp']}],
      extraResources: [{from: icons, to: 'symbole', filter: ['*.ico', 'neu-*.png']},
        ...(beta ? [{from: join(__dirname, '../windows/beta.yml'), to: 'app-update.yml'}] : [])],
      electronFuses: {...electronFuses},
      npmRebuild: false,
      forceCodeSigning: deliver,
      publish: deliver ? {provider: 'generic', channel: 'windows-' + chip, url: base} : null,
      win: {
        icon, executableName: productName,
        electronLanguages: ['de', 'en-US'],
        verifyUpdateCodeSignature: true,
        ...(deliver ? signature({...environment, MITTE_WINDOWS_HERAUSGEBER: publisher}) : {signExecutable: false})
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

async function pkg(args) {
  const signed = args.includes('--signiert')
  const beta = args.includes('--beta')
  if (beta && signed) throw new Error('Bitte nur einen Updatekanal wählen.')
  const chips = args.filter(value => value !== '--signiert' && value !== '--beta')
  if (!chips.length) chips.push('x64', 'arm64')
  const publisher = signed && process.env.MITTE_WINDOWS_HERAUSGEBER?.trim()
  if (signed) {
    signature(process.env)
    if (process.platform !== 'win32' || chips.length !== 2 || !chips.includes('x64') || !chips.includes('arm64')) {
      throw new Error('Signierte Pakete auf Windows für beide Prozessoren zusammen erstellen.')
    }
  }
  await create(icons)
  await setUpTool()
  let sign
  for (const chip of chips) {
    const job = settings(chip, publisher, process.env, beta)
    if (publisher) job.config.afterSign = async ({packager, appOutDir}) => {
      sign = file => packager.signIf(file)
      await weblinks(join(appOutDir, 'resources', 'Weblinks.appx'), sign)
    }
    await build(job)
  }
  if (!beta && chips.includes('x64') && chips.includes('arm64')) {
    if (publisher && !sign) throw new Error('Der Windows-Starter benötigt eine Signatur.')
    const target = signed ? join(output, 'Signiert') : output
    await launcher(target, sign)
  }
}
module.exports = {einstellungen: settings}
if (require.main === module) pkg(process.argv.slice(2)).catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
