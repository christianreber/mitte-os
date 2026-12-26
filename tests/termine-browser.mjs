// Ausschließlich erfundene Mitglieder und flüchtige Daten. Es wird kein Cloud-Projekt verwendet.
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {fileURLToPath} from 'node:url'
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'

const datei=fileURLToPath(new URL('roadmap-vorschau.mjs',import.meta.url))
const vorschau=spawn(process.execPath,[datei,'0','--termine'],{
  env:{...process.env,LIVEKIT_URL:'',LIVEKIT_API_KEY:'',LIVEKIT_API_SECRET:''},
  stdio:['ignore','pipe','inherit']
})
let browser
try {
  const [zeile]=await Promise.race([once(vorschau.stdout,'data'),once(vorschau,'exit').then(()=>{throw Error('Vorschau beendet')})])
  const basis=new URL(zeile.toString().split('\n')[0]).origin
  assert.ok(basis.startsWith('http://127.0.0.1:'))
  browser=await chromium.launch({channel:'chrome',headless:true})
  const fehler=[]
  async function anmelden(wer,ziel,breite) {
    const p=await browser.newPage({viewport:{width:breite,height:800}})
    p.setDefaultTimeout(5000)
    p.on('pageerror',e=>fehler.push(e.message))
    await p.goto(basis+'/anmelden?weiter='+encodeURIComponent(ziel))
    await p.fill('[name=mail]',wer+'@example.org')
    await p.fill('#passwort','Mitte-Roadmap-2026!')
    await p.click('button[type=submit]')
    await p.waitForURL(basis+ziel)
    return p
  }
  const kim=await anmelden('kim','/os/',1200)
  const zentral=kim.locator('section').filter({hasText:'Aktive Abstimmungen'})
  await zentral.getByText('Was wollen wir beim nächsten Treffen vertiefen?').waitFor()
  assert.equal(await zentral.getByText(/Wochenrückblick/).count(),0)
  await kim.click('nav a[href="/os/abstimmungen"]')
  await kim.getByText('Neue Abstimmung').click()
  assert.ok(await kim.isChecked('input[name=zentral]'))
  assert.ok(await kim.locator('input[name=frist]').evaluate(f=>f.required))
  await kim.getByText('Abbrechen',{exact:true}).click()
  await kim.click('nav a[href="/os/termine"]')
  await kim.click('[data-planen]')
  await kim.selectOption('dialog [name=gruppe]',{label:'Team Offene Runde'})
  assert.equal(await kim.locator('dialog input[name=gast]:checked').count(),2)
  await kim.keyboard.press('Escape')
  await kim.getByText('Offene Runde zur Bürgerbeteiligung').first().click()
  await kim.click('[data-bestaetigen]')
  await kim.locator('dialog input[type=radio]').first().check()
  const pfad=new URL(kim.url()).pathname
  const lea=await anmelden('lea',pfad,375)
  const jonas=await anmelden('jonas',pfad,390)
  await jonas.getByText('Dieser Termin ist für dich nicht verfügbar.').waitFor()
  assert.equal(await lea.locator('[data-bestaetigen]').count(),0)
  await lea.locator('label').filter({hasText:'Ja ·'}).first().click()
  await lea.locator('label').filter({hasText:'Nein ·'}).last().click()
  await lea.click('[data-terminantwort] button')
  await lea.waitForSelector('[data-version="2"]')
  assert.ok(await lea.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await kim.click('dialog button[type=submit]')
  await kim.getByText('Aktuellen Stand laden').click()
  await kim.waitForSelector('[data-version="2"]')
  await kim.click('[data-bestaetigen]')
  await kim.locator('dialog input[type=radio]').first().check()
  await kim.selectOption('dialog [name=art]','adresse')
  await kim.fill('dialog input[name=ort]','Forum')
  await kim.click('dialog button[type=submit]')
  await kim.waitForSelector('a[download]')
  await lea.reload()
  const ics=await lea.locator('a[download]').getAttribute('href')
  assert.match(await (await lea.request.get(basis+ics)).text(),/LOCATION:Forum/)
  assert.equal((await jonas.request.get(basis+ics)).status(),404)
  await kim.click('[data-absagen]')
  await kim.click('dialog button[type=submit]')
  await kim.waitForSelector('[data-version="4"]')
  assert.match(await (await lea.request.get(basis+ics)).text(),/METHOD:CANCEL/)
  assert.deepEqual(fehler,[])
  console.log('Abstimmungen, Terminwahl, gleichzeitige Eingaben, Berechtigungen und Kalender in Chrome geprüft.')
} finally {
  vorschau.kill()
  await browser?.close()
}
