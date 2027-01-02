// After publishing, check without signing in. Do not store any photos on the test machine.
import assert from 'node:assert/strict'
import { publicUpdates } from '../apps/web/release-notes.js'

const origin=process.argv[2] || 'https://staging.mitte.de'
const retrieve=path=>fetch(new URL(path,origin),{redirect:'error',signal:AbortSignal.timeout(20000)})
const page=await retrieve('/updates/')
assert.equal(page.status,200)
const html=await page.text()
const {versionen: versions,namen: names}=publicUpdates()
const entries=versions.flatMap(v=>v.eintraege)
const people=[...html.matchAll(/class="person" href="https:\/\/github.com\/([^"]+)"([^]*?)<\/a>/g)]
assert.equal(people.length,entries.length,'Anzahl der Beiträge auf der Website prüfen')
for (const [i,[,account,content]] of people.entries()) {
  assert.equal(account,entries[i].konto)
  assert.ok(content.includes('src="/updates/mitwirkende/'+account.toLowerCase()+'.webp"'),'Porträt im Beitrag fehlt für '+account)
}
for (const account of Object.keys(names)) {
  const image=await retrieve('/updates/mitwirkende/'+account.toLowerCase()+'.webp')
  assert.equal(image.status,200,'Beitragskonto und Profilfoto prüfen für '+account)
  assert.equal(image.headers.get('content-type'),'image/webp')
  assert.equal(image.headers.has('set-cookie'),false)
  const data=Buffer.from(await image.arrayBuffer())
  assert.equal(data.toString('ascii',8,12),'WEBP')
  assert.equal(data.readUInt32LE(4)+8,data.length)
}
console.log(entries.length+' Beiträge und '+Object.keys(names).length+' Porträts geprüft.')
