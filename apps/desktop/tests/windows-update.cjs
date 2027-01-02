const test = require('node:test')
const assert = require('node:assert/strict')
const {createServer, request} = require('node:http')
const {once} = require('node:events')
const {mkdtemp, writeFile, readFile, rm} = require('node:fs/promises')
const {tmpdir} = require('node:os')
const {join} = require('node:path')
const {createRequire} = require('node:module')
const {execFileSync} = require('node:child_process')
const {createHash, generateKeyPairSync, sign} = require('node:crypto')
const fromWindows = createRequire(require.resolve('../../windows/package.json'))
const {NsisUpdater} = fromWindows('electron-updater')
const {Provider} = fromWindows('electron-updater')
const {offer, kanal: channel, liste: list, betaService} = require('../windows-beta.cjs')
const {aktualisierung: update} = require('../update.cjs')
const {ElectronHttpExecutor} = fromWindows('electron-updater/out/electronHttpExecutor')
const {basis: base, signatur: signature, checkChannel, updateFile} = require('../windows-approval.cjs')
const {einstellungen: settings} = require('../windows-package.cjs')
const {version, mitteVersion} = require('../../windows/package.json')

test('Local tests, beta, and Windows with publisher use separate update settings', () => {
  const name = 'Testverlag'
  const cloud = {MITTE_SIGNATUR_ENDPUNKT: 'https://weu.codesigning.azure.net',
    MITTE_SIGNATUR_KONTO: 'beispiel', MITTE_SIGNATUR_PROFIL: 'test'}
  assert.throws(() => signature({}), /Herausgeber/)
  assert.throws(() => settings('x64', name, {MITTE_SIGNATUR_KONTO: 'test'}), /Endpunkt/)
  for (const chip of ['x64', 'arm64']) {
    const local = settings(chip, undefined, cloud)
    assert.equal(local.publish, 'never')
    assert.equal(local.config.extraMetadata.windowsUpdates, false)
    assert.equal(local.config.publish, null)
    assert.equal(local.config.win.signExecutable, false)
    const beta = settings(chip, undefined, {}, true).config
    assert.equal(beta.extraMetadata.windowsUpdates, 'beta')
    assert.ok(beta.extraMetadata.pruefschluessel)
    assert.equal(beta.win.signExecutable, false)
    assert.throws(() => settings(chip, name, {}, true), /Updatekanäle/)
    const job = settings(chip, name, cloud)
    const {config} = job
    assert.equal(job.publish, 'never')
    assert.equal(config.forceCodeSigning, true)
    assert.equal(config.extraMetadata.windowsUpdates, true)
    assert.equal(config.win.azureSignOptions.publisherName, name)
    assert.equal(settings(chip, name, {}).config.win.signtoolOptions.certificateSubjectName, name)
    const correct = {...config.publish, publisherName: [name]}
    checkChannel(JSON.stringify(correct), chip, name)
    for (const wrong of [{channel: 'latest'}, {url: 'https://example.org/'},
      {publisherName: null}, {publisherName: ['Fremd', name]}]) {
      assert.throws(() => checkChannel(JSON.stringify({...correct, ...wrong}), chip, name))
    }
  }
})

test('Both Windows packages use exactly the selected certificate and sign with SHA-256', () => {
  const imprint = 'ab12'.repeat(10)
  const environment = {MITTE_WINDOWS_HERAUSGEBER: 'Testverlag', MITTE_WINDOWS_ZERTIFIKAT: imprint}
  for (const chip of ['x64', 'arm64']) {
    const options = settings(chip, 'Testverlag', environment).config.win.signtoolOptions
    assert.deepEqual(options, {publisherName: 'Testverlag', certificateSha1: imprint.toUpperCase(),
      signingHashAlgorithms: ['sha256']})
    for (const beta of [false, true]) {
      const {win} = settings(chip, undefined, environment, beta).config
      assert.equal(win.signExecutable, false)
      assert.equal(win.signtoolOptions, undefined)
    }
  }
  for (const value of ['', ' ', imprint.slice(1), 'g'.repeat(40)]) {
    assert.throws(() => signature({...environment, MITTE_WINDOWS_ZERTIFIKAT: value}), /Fingerabdruck/)
  }
  for (const source of ['MITTE_SIGNATUR_KONTO', 'MITTE_SIGNATUR_PROFIL', 'MITTE_SIGNATUR_ENDPUNKT', 'WIN_CSC_LINK']) {
    assert.throws(() => signature({...environment, [source]: 'weiteres Zertifikat'}), /Signaturquelle/)
  }
})

test('Windows selects the Certum certificate unambiguously and checks it on all five files',
  {skip: process.platform !== 'win32'}, () => {
    execFileSync('pwsh.exe', ['-NoProfile', '-NonInteractive', '-File', join(__dirname, 'windows-signature.ps1')],
      {windowsHide: true, env: {SystemRoot: process.env.SystemRoot, PATH: process.env.PATH}})
  })

// This one-time key is only valid for the made-up test packages.
const pair = generateKeyPairSync('ec', {namedCurve: 'prime256v1'})
const isOpen = pair.publicKey.export({format: 'der', type: 'spki'}).toString('base64')
const packages = {x64: Buffer.from('Beispiel für Intel und AMD'), arm64: Buffer.from('Beispiel für ARM64')}
function example(fields = {}) {
  const data = {kanal: channel, version: '0.2.4', mitteVersion: '0.2.0.4', beta: 3}
  for (const [chip, pkg] of Object.entries(packages)) {
    data[chip] = {size: pkg.length, sha512: createHash('sha512').update(pkg).digest('base64')}
  }
  const content = JSON.stringify({...data, ...fields})
  const signature = sign('sha256', Buffer.from(content), pair.privateKey).toString('base64')
  return JSON.stringify({inhalt: content, signatur: signature})
}

test('The beta accepts only its signed version list and builds the fixed download addresses itself', () => {
  const text = example()
  const real = settings('x64', undefined, {}, true).config.extraMetadata.pruefschluessel
  assert.throws(() => offer(text, 'x64', real), /Signatur/)
  assert.throws(() => offer(text.replace('0.2.4', '9.9.9'), 'x64', isOpen), /Signatur/)
  assert.throws(() => offer(text, 'ia32', isOpen))
  for (const wrong of [{kanal: 'fremd'}, {beta: -1}, {mitteVersion: '../'}, {version: '1'}, {x64: {size: 0}}]) {
    assert.throws(() => offer(example(wrong), 'x64', isOpen))
  }
  const info = offer(example({path: 'https://example.org/', files: [], packages: {}}), 'arm64', isOpen)
  assert.equal(info.path, 'https://github.com/christianreber/mitte-os/releases/download/windows-v0.2.0.4-beta.3/Mitte-0.2.0.4-arm64.exe')
  assert.equal(info.packages, undefined)
})

for (const chip of ['x64', 'arm64']) test('Beta for ' + chip + ' checks version, download, and cache before the restart', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'mitte-beta-'))
  const appUpdateConfigPath = join(folder, 'app-update.yml')
  await writeFile(appUpdateConfigPath, await readFile(join(__dirname, '../../windows/beta.yml')))
  let text = example({version: '0.2.2'}), attempt = 0, restarts = 0, ready = 0
  const pkg = packages[chip]
  const server = createServer((request, reply) => {
    if (request.url === '/liste') return reply.end(text)
    attempt++
    if (attempt === 1) return reply.destroy()
    reply.writeHead(200, {'Content-Length': pkg.length})
    reply.end(attempt === 2 ? Buffer.alloc(pkg.length) : pkg)
  })
  t.after(async () => {
    server.closeAllConnections()
    await new Promise(done => server.close(done))
    await rm(folder, {recursive: true, force: true, maxRetries: 5})
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const service = new NsisUpdater(null, {isPackaged: true, version: '0.2.3', name: 'Test',
    userDataPath: folder, baseCachePath: folder, appUpdateConfigPath, whenReady: async () => {}})
  service.logger = null
  service.httpExecutor = new ElectronHttpExecutor()
  service.httpExecutor.createRequest = (options, reply) => {
    assert.equal(options.hostname, 'github.com')
    const route = options.path.split('?')[0]
    const query = route === new URL(list).pathname
    if (!query) assert.equal(route, '/christianreber/mitte-os/releases/download/windows-v0.2.0.4-beta.3/Mitte-0.2.0.4-' + chip + '.exe')
    return request({hostname: '127.0.0.1', port: server.address().port, path: query ? '/liste' : '/paket'}, reply)
  }
  service.quitAndInstall = (...values) => {
    assert.deepEqual(values, [true, true])
    restarts++
  }
  const beta = betaService(service, Provider, chip, isOpen)
  beta.on('error', () => {})
  beta.on('update-downloaded', () => ready++)
  await beta.checkForUpdates()
  text = example({version: '0.2.3'})
  await beta.checkForUpdates()
  text = example().replace('0.2.4', '0.2.9')
  await assert.rejects(beta.checkForUpdates(), /Signatur/)
  assert.equal(attempt, 0)
  text = example()
  await assert.rejects(beta.checkForUpdates(), /socket hang up|ECONNRESET/)
  await assert.rejects(beta.checkForUpdates(), /checksum|sha512/i)
  assert.equal(ready, 0)
  assert.throws(() => beta.quitAndInstall())
  await beta.checkForUpdates()
  assert.equal(ready, 1)
  assert.equal(restarts, 0)
  assert.equal(service.autoInstallOnAppQuit, false)
  await writeFile(service.installerPath, Buffer.alloc(pkg.length))
  assert.throws(() => beta.quitAndInstall(), /Prüfsumme/)
  assert.equal(restarts, 0)
  await writeFile(service.installerPath, pkg)
  let state
  const updates = update(beta, value => { state = value }, true, true)
  const done = once(beta, 'update-downloaded')
  updates.pruefen()
  updates.pruefen()
  await done
  assert.equal(state.version, '0.2.0.4')
  assert.equal(state.bereit, true)
  assert.equal(restarts, 0)
  updates.installieren()
  updates.installieren()
  assert.equal(restarts, 1)
})

// The real NSIS updater only gets local test data. No EXE is executed.
for (const chip of ['x64', 'arm64']) test('Update for ' + chip + ' download and verify again after cancellation', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'mitte-update-'))
  const pkg = Buffer.from('Fiktives Paket für ' + chip)
  const info = updateFile(chip, pkg)
  const target = 'Mitte-' + mitteVersion + '-' + chip + '.exe'
  assert.equal(info.files[0].url, base.replace('windows-aktuell/', 'windows-v' + mitteVersion + '/') + target)
  let attempt = 0, checks = 0, ready = 0
  const server = createServer((request, reply) => {
    const path = new URL(request.url, place).pathname
    if (path === '/windows-' + chip + '.yml') return reply.end(JSON.stringify(info))
    if (path !== '/' + target) return reply.writeHead(404).end()
    attempt++
    if (attempt === 1) return reply.destroy()
    reply.writeHead(200, {'Content-Length': pkg.length})
    reply.end(attempt === 2 ? Buffer.alloc(pkg.length) : pkg)
  })
  t.after(async () => {
    server.closeAllConnections()
    await new Promise(done => server.close(done))
    await rm(folder, {recursive: true, force: true, maxRetries: 5})
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const place = 'http://127.0.0.1:' + server.address().port + '/'
  info.path = info.files[0].url = place + target
  const appUpdateConfigPath = join(folder, 'app-update.yml')
  await writeFile(appUpdateConfigPath, JSON.stringify({provider: 'generic', channel: 'windows-' + chip,
    publisherName: ['Testverlag'], url: place, updaterCacheDirName: 'test'}))
  const service = new NsisUpdater(null, {isPackaged: true, version: '0.0.1', name: 'Test',
    userDataPath: folder, baseCachePath: folder, appUpdateConfigPath, whenReady: async () => {}})
  service.logger = null
  service.autoDownload = false
  service.autoInstallOnAppQuit = false
  service.disableDifferentialDownload = true
  service.disableWebInstaller = true
  service._testOnlyOptions = {platform: 'win32'}
  service.httpExecutor = new ElectronHttpExecutor()
  service.httpExecutor.createRequest = (options, reply) => {
    assert.equal(options.hostname, '127.0.0.1')
    assert.equal(Number(options.port), server.address().port)
    return request(options, reply)
  }
  service.on('update-downloaded', () => ready++)
  // Only the Windows certificate check is simulated here.
  service.verifyUpdateCodeSignature = async (names, file) => {
    assert.deepEqual(names, ['Testverlag'])
    assert.deepEqual(await readFile(file), pkg)
    return ++checks === 1 ? 'Fremder Herausgeber' : null
  }
  const result = await service.checkForUpdates()
  assert.equal(result.updateInfo.version, version)
  assert.equal(result.updateInfo.releaseName, mitteVersion)
  await assert.rejects(service.downloadUpdate(), /socket hang up|ECONNRESET/)
  await assert.rejects(service.downloadUpdate(), /checksum|sha512/i)
  await assert.rejects(service.downloadUpdate(), /Fremder Herausgeber/)
  assert.equal(ready, 0)
  const [file] = await service.downloadUpdate()
  assert.deepEqual(await readFile(file), pkg)
  assert.equal(attempt, 4)
  assert.equal(checks, 2)
  assert.equal(ready, 1)
})
