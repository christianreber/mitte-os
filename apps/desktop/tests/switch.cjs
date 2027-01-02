const {build} = require('electron-builder')
const {execFileSync, spawn} = require('node:child_process')
const {mkdtempSync, createReadStream, statSync, existsSync, readFileSync, rmSync, realpathSync} = require('node:fs')
const {tmpdir} = require('node:os')
const {join} = require('node:path')
const {createHash} = require('node:crypto')
const {createServer} = require('node:http')
const {setTimeout: wait} = require('node:timers/promises')
const {once} = require('node:events')
const assert = require('node:assert/strict')
const {einstellungen: settings, updateArchive} = require('../build-package.cjs')
const {installation, newlyInstalled} = require('../profile-mac.cjs')
const {directory} = require('../update.cjs')
const {version: targetVersion, mitteVersion} = require('../package.json')
const {finderIcon} = require('../icon.cjs')
// Update the last public version using its own program ID.
const baseVersion = '0.2.3'

async function change() {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), 'mitte-wechsel-')))
  const zip = join(folder, 'wechsel.zip'), history = join(folder, 'verlauf')
  let data
  const server = createServer((request, reply) => {
    if (request.url === '/version.json') {
      reply.writeHead(200, {'Content-Type': 'application/json'})
      reply.end(JSON.stringify(data))
    } else if (request.url === '/wechsel.zip') {
      reply.writeHead(200, {'Content-Type': 'application/zip', 'Content-Length': statSync(zip).size})
      createReadStream(zip).pipe(reply)
    } else reply.writeHead(404).end()
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const place = 'http://127.0.0.1:' + server.address().port
  const name = 'Mitte Wechseltest'
  async function createVersion(version) {
    const output = join(folder, version)
    const job = settings(process.arch, output)
    Object.assign(job.config, {
      appId: 'de.mitte.wechseltest.' + process.pid,
      productName: name, protocols: [],
      extraMetadata: {main: 'tests/switch-start.cjs', version, pruefung: {ordner: folder, ort: place, zielversion: targetVersion}}
    })
    job.config.files.push('tests/switch-start.cjs')
    await build(job)
    const program = join(output, process.arch === 'arm64' ? 'mac-arm64' : 'mac', name + '.app')
    execFileSync('codesign', ['--verify', '--deep', '--strict', program])
    return program
  }
  try {
    const fresh = await createVersion(targetVersion)
    updateArchive(fresh, zip, targetVersion)
    assert.ok(newlyInstalled(installation(join(fresh, 'Contents/MacOS', name), targetVersion)))
    const hash = createHash('sha256')
    for await (const part of createReadStream(zip)) hash.update(part)
    data = directory(targetVersion, process.arch, hash.digest('hex'), statSync(zip).size, mitteVersion)
    data.releases[0].updateTo.url = place + '/wechsel.zip'
    const old = await createVersion(baseVersion)
    const program = join(old, 'Contents', 'MacOS', name)
    const icon = join(old, 'Icon\r')
    const resources = () => readFileSync(join(icon, '..namedfork', 'rsrc'))
    await finderIcon(program, '2', true)
    const before = resources()
    await finderIcon(program, '3', true)
    assert.notDeepEqual(resources(), before)
    await finderIcon(program, '6', true)
    assert.equal(existsSync(icon), false)
    execFileSync('codesign', ['--verify', '--deep', '--strict', old])
    await finderIcon(program, '2', true)
    execFileSync('codesign', ['--verify', '--deep', old])
    const run = spawn(program, [], {stdio: 'inherit'})
    run.unref()
    for (let i = 0; i < 200; i++) {
      await wait(500)
      const state = existsSync(history) ? readFileSync(history, 'utf8') : ''
      if (state.includes('Fehler')) throw new Error(state)
      if (!state.includes('Profil übernommen')) continue
      assert.equal(state, 'Start ' + baseVersion + '\nGeladen\nKlick\nNeustart\nStart ' + targetVersion + '\nProfil übernommen\n')
      await wait(1000)
      assert.equal(newlyInstalled(installation(program, targetVersion)), false, 'Automatisches Update erkannt')
      await finderIcon(program, '2')
      assert.ok(resources().length > 0)
      execFileSync('codesign', ['--verify', '--deep', old])
      await finderIcon(program, '6', true)
      execFileSync('codesign', ['--verify', '--deep', '--strict', old])
      console.log(state)
      await wait(1000)
      rmSync(folder, {recursive: true, force: true})
      return
    }
    throw new Error('Versionswechsel fehlgeschlagen. Prüfordner ' + folder)
  } finally { server.close() }
}
change().catch(error => { console.error(error.message); process.exit(1) })
