const {createHash} = require('node:crypto')
const {execFileSync} = require('node:child_process')
const {readFileSync, writeFileSync} = require('node:fs')
const {join} = require('node:path')
const {version, mitteVersion, beta} = require('../windows/package.json')
const {kanal: channel, offer} = require('./windows-beta.cjs')

const source = join(__dirname, '../windows')
const target = join(__dirname, 'ausgabe/windows/Beta')
const key = readFileSync(join(source, 'update-public-key.txt'), 'utf8').trim()
const data = {kanal: channel, version, mitteVersion, beta}
const sums = []
for (const chip of ['x64', 'arm64']) {
  const name = 'Mitte-' + mitteVersion + '-' + chip + '.exe'
  const pkg = readFileSync(join(target, chip, name))
  data[chip] = {size: pkg.length, sha512: createHash('sha512').update(pkg).digest('base64')}
  sums.push(createHash('sha256').update(pkg).digest('hex') + '  ' + name)
}
const content = JSON.stringify(data)
const signature = execFileSync('pwsh.exe', ['-NoProfile', '-NonInteractive', '-File', join(source, 'update-sign.ps1')],
  {input: content, windowsHide: true, encoding: 'utf8'}).trim()
const list = JSON.stringify({inhalt: content, signatur: signature}) + '\n'
for (const chip of ['x64', 'arm64']) console.log(offer(list, chip, key).path)
writeFileSync(join(target, 'mitte-windows.json'), list)
writeFileSync(join(target, 'SHA256SUMS.txt'), sums.join('\n') + '\n')
