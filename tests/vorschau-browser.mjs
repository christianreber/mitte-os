// Prüft die beiden Skripte, die MITTE nach einem Agentenlauf in der VM startet, mit zwei lokalen Testdiensten.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const wurzel=fileURLToPath(new URL('..',import.meta.url)),prozesse=[]
const ordner=await mkdtemp(join(tmpdir(),'mitte-vorschau-'))
async function freierPort() {
  const s=createServer().listen(0,'127.0.0.1')
  await once(s,'listening')
  const {port}=s.address()
  await new Promise(r=>s.close(r))
  return port
}
function start(...a) {
  const p=spawn(process.execPath,a.map(String),{cwd:wurzel,stdio:['ignore','pipe','inherit']})
  prozesse.push(p)
  return p
}
async function bereit(p) {
  for await (const teil of p.stdout) if (String(teil).includes('/os/frage/')) return
  throw new Error('Der Testdienst ist nicht gestartet.')
}
let browser
try {
  const [alt,neu,tor]=[await freierPort(),await freierPort(),await freierPort()]
  await Promise.all([alt,neu].map(p=>bereit(start('tests/roadmap-vorschau.mjs',p,'--termine'))))
  start('apps/api/vorschau/tor.mjs',tor,neu)
  // Im alten Stand bricht der Ablauf ab, wie bei einer neuen Funktion. Beide Bilder entstehen trotzdem.
  await writeFile(join(ordner,'ablauf.mjs'),`export const start='/os/aufgaben/roadmap'
export default async({page,ort})=>{
  await page.getByRole('link',{name:'Mitglieder'}).first().click()
  if (ort.endsWith(':${alt}')) await page.getByText('Gibt es hier nicht').click({timeout:300})
}`)
  const aufnahme=start('apps/api/vorschau/aufnahme.mjs',wurzel,join(ordner,'ablauf.mjs'),join(ordner,'aus'),alt,neu)
  let ausgabe=''
  for await (const teil of aufnahme.stdout) ausgabe+=teil
  assert.deepEqual(JSON.parse(ausgabe),{start:'/os/aufgaben/roadmap',nachher:'vollstaendig',vorher:'unvollstaendig'})
  const film=spawnSync('ffmpeg',['-version']).status===0
  if (!film) console.log('ffmpeg fehlt, Videos nicht geprüft.')
  for (const name of ['vorher','nachher']) {
    assert.equal((await readFile(join(ordner,'aus',name+'.png'))).readUInt32BE(16),1280)
    assert.ok((await stat(join(ordner,'aus',name+'.png'))).size<512*1024)
    if (film) assert.ok((await stat(join(ordner,'aus',name+'.mp4'))).size<2*1024*1024)
  }
  browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
  const p=await browser.newPage(),fehler=[]
  p.setDefaultTimeout(8000)
  p.on('pageerror',e=>fehler.push(e.message))
  const ort='http://127.0.0.1:'+tor
  // Der Aufruf kommt wie aus MITTE OS von einer anderen Website.
  await p.setContent(`<a href="${ort}/os/aufgaben/roadmap">Live testen</a>`)
  await p.click('a')
  await p.waitForURL(ort+'/os/aufgaben/roadmap')
  await p.getByText('Kim Beispiel').first().waitFor()
  await p.goto(ort+'/os/aufgabe/neu')
  await p.fill('#aufgaben-editor [name=titel]','Durch die Vorschau gespeichert')
  await p.locator('#aufgaben-editor button[type=submit]').click()
  await p.getByText('Durch die Vorschau gespeichert').first().waitFor()
  await p.reload()
  await p.getByText('Durch die Vorschau gespeichert').first().waitFor()
  // Nach dem Abmelden bleibt die Anmeldung sichtbar.
  await p.context().request.post(ort+'/abmelden',{headers:{origin:ort}})
  await p.goto(ort+'/os/')
  await p.waitForURL(/\/anmelden/)
  assert.deepEqual(fehler,[])
  console.log('Aufnahme, Zugang, Speichern und Abmelden in der Vorschau geprüft.')
} finally {
  await browser?.close()
  for (const p of prozesse) p.kill()
  await rm(ordner,{recursive:true,force:true})
}
