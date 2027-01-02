const {createHash, createPublicKey, verify} = require('node:crypto')
const {EventEmitter} = require('node:events')
const {openSync, fstatSync, readSync, closeSync} = require('node:fs')
const {basename} = require('node:path')

const source = 'https://github.com/christianreber/mitte-os/releases/download/'
const channel = 'mitte-windows-beta-v1'
const list = source + 'windows-beta-aktuell/mitte-windows.json'

// Only evaluate the payload after signature verification. Do not take
// URLs, paths, or installation options from the remote file.
function offer(text, chip, accessKey) {
  if (!['x64', 'arm64'].includes(chip) || !text || text.length > 16384) throw new Error('Ungültiger Windows-Kanal')
  const {inhalt: content, signatur: signature} = JSON.parse(text)
  const key = createPublicKey({key: Buffer.from(accessKey, 'base64'), format: 'der', type: 'spki'})
  if (typeof content !== 'string' || typeof signature !== 'string' ||
      key.asymmetricKeyDetails?.namedCurve !== 'prime256v1' ||
      !verify('sha256', Buffer.from(content), key, Buffer.from(signature, 'base64'))) {
    throw new Error('Die Signatur der Windows-Version ist ungültig.')
  }
  const data = JSON.parse(content)
  const {version, mitteVersion, beta} = data
  const {size, sha512} = data[chip] || {}
  if (data.kanal !== channel || typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version) ||
      typeof mitteVersion !== 'string' || !/^\d+\.\d+\.\d+\.\d+$/.test(mitteVersion) ||
      !Number.isSafeInteger(beta) || beta < 1 || !Number.isSafeInteger(size) || size < 1 ||
      typeof sha512 !== 'string' || !/^[A-Za-z0-9+/]{86}==$/.test(sha512)) {
    throw new Error('Die Windows-Version ist unvollständig.')
  }
  const url = source + 'windows-v' + mitteVersion + '-beta.' + beta + '/Mitte-' + mitteVersion + '-' + chip + '.exe'
  return {version, releaseName: mitteVersion, files: [{url, sha512, size}], path: url, sha512}
}

// The cache can change between the download and the click on "Neu starten".
function checkPackage(file, target) {
  if (!file || !target || basename(file) !== basename(target.url)) throw new Error('Falscher Installer')
  const fd = openSync(file, 'r')
  try {
    const hash = createHash('sha512')
    const block = Buffer.alloc(1024 * 1024)
    if (fstatSync(fd).size !== target.size) throw new Error('Unvollständiger Installer')
    let n
    while ((n = readSync(fd, block)) > 0) hash.update(block.subarray(0, n))
    if (hash.digest('base64') !== target.sha512) throw new Error('Ungültige Prüfsumme des Installers')
  } finally { closeSync(fd) }
}

function betaService(service, Provider, chip, key) {
  class Beta extends Provider {
    constructor(_options, _service, runtime) { super(runtime) }
    async getLatestVersion() {
      const url = new URL(list)
      url.searchParams.set('zeit', Date.now())
      return offer(await this.httpRequest(url), chip, key)
    }
    resolveFiles(info) {
      return [{url: new URL(info.path), info: info.files[0]}]
    }
  }
  service.setFeedURL({provider: 'custom', updateProvider: Beta})
  service.allowDowngrade = false
  service.autoDownload = false
  service.autoInstallOnAppQuit = false
  service.disableDifferentialDownload = true
  service.disableWebInstaller = true
  let ready
  const reports = new EventEmitter()
  service.on('error', error => reports.emit('error', error))
  reports.checkForUpdates = async () => {
    ready = undefined
    const result = await service.checkForUpdates()
    if (!result?.isUpdateAvailable) return reports.emit('update-not-available')
    reports.emit('update-available')
    const [file] = await service.downloadUpdate()
    const target = result.updateInfo.files[0]
    checkPackage(file, target)
    ready = target
    reports.emit('update-downloaded', result.updateInfo)
  }
  reports.quitAndInstall = () => {
    checkPackage(service.installerPath, ready)
    ready = undefined
    service.quitAndInstall(true, true)
  }
  return reports
}

module.exports = {kanal: channel, liste: list, offer, betaService}
