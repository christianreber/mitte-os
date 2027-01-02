// Only on the short-lived check machine. A dedicated test key authorizes
// only the installer already built there for the local test.
const assert = require('node:assert/strict')
const {createHash, generateKeyPairSync, sign} = require('node:crypto')
const {execFileSync} = require('node:child_process')
const {createReadStream, readFileSync} = require('node:fs')
const {createServer, request} = require('node:http')
const {once} = require('node:events')
const {join, resolve} = require('node:path')
const {createRequire} = require('node:module')
const {kanal: channel, liste: list, betaService} = require('../windows-beta.cjs')
const {version, mitteVersion, beta} = require('../../windows/package.json')
const fromWindows = createRequire(require.resolve('../../windows/package.json'))
const {NsisUpdater, Provider} = fromWindows('electron-updater')
const {ElectronHttpExecutor} = fromWindows('electron-updater/out/electronHttpExecutor')

async function change() {
  assert.equal(process.env.RUNNER_ENVIRONMENT, 'github-hosted')
  assert.equal(process.env.RUNNER_OS, 'Windows')
  const folder = join(process.env.RUNNER_TEMP, 'Mitte-Test')
  const chip = process.env.RUNNER_ARCH === 'ARM64' ? 'arm64' : 'x64'
  const name = 'Mitte-' + mitteVersion + '-' + chip + '.exe'
  const source = resolve(__dirname, '../ausgabe/windows', chip, name)
  const pkg = readFileSync(source)
  const {privateKey, publicKey} = generateKeyPairSync('ec', {namedCurve: 'prime256v1'})
  const content = JSON.stringify({kanal: channel, version, mitteVersion, beta,
    [chip]: {size: pkg.length, sha512: createHash('sha512').update(pkg).digest('base64')}})
  const signature = sign('sha256', Buffer.from(content), privateKey).toString('base64')
  const server = createServer((request, reply) => {
    if (request.url === '/liste') return reply.end(JSON.stringify({inhalt: content, signatur: signature}))
    reply.writeHead(200, {'Content-Length': pkg.length})
    createReadStream(source).pipe(reply)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    // Report an older version and install the same checked build as an update.
    const service = new NsisUpdater(null, {isPackaged: true, name: 'Test', version: '0.2.2',
      baseCachePath: folder, userDataPath: folder, whenReady: async () => {},
      appUpdateConfigPath: resolve(__dirname, '../../windows/beta.yml')})
    service.httpExecutor = new ElectronHttpExecutor()
    service.httpExecutor.createRequest = (options, reply) => {
      assert.equal(options.hostname, 'github.com')
      const route = options.path.split('?')[0]
      const query = route === new URL(list).pathname
      if (!query) assert.ok(route.endsWith('/' + name))
      return request({hostname: '127.0.0.1', port: server.address().port, path: query ? '/liste' : '/paket'}, reply)
    }
    let installed = false
    // The check window is not in the Electron process. Wait for the
    // installation to finish and do not start the app against the real web
    // service.
    service.quitAndInstall = (still, restart) => assert.ok(service.install(still, restart))
    service.spawnLog = (file, args) => {
      assert.deepEqual(args, ['--updated', '/S', '--force-run'])
      assert.ok(readFileSync(file).equals(pkg))
      execFileSync(file, ['--updated', '/S'], {windowsHide: true, timeout: 120000})
      installed = true
      return Promise.resolve(true)
    }
    const updates = betaService(service, Provider, chip, publicKey.export({format: 'der', type: 'spki'}).toString('base64'))
    await updates.checkForUpdates()
    assert.equal(installed, false)
    updates.quitAndInstall()
    assert.equal(installed, true)
    console.log('Update mit lokalem Download und Windows-Installation geprüft.')
  } finally { server.close() }
}
change().catch(error => { console.error(error); process.exitCode = 1 })
