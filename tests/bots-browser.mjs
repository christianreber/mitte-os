// Bot im Gespräch mit einem nachgebauten Devin-Dienst. Mit MITTE_BILDER=<Ordner> entstehen die Bilder der Dokumentation.
import {pruefumgebung} from './pruefumgebung.mjs'
import {devinNachbau} from './devin-nachbau.mjs'
import {beiAnmeldung,fassung} from '../apps/staging/teilnahme.mjs'
import {botregister,botsAnlegen} from '../apps/staging/bots.mjs'
import {botdienst} from '../apps/staging/botdienst.mjs'
import {chromium} from 'playwright-core'
import {randomUUID} from 'node:crypto'
import {join} from 'node:path'
import assert from 'node:assert/strict'

const ende=[],fehler=[]
const t={after:fn=>ende.push(fn)}
const devin=await devinNachbau(t)
const u=await pruefumgebung(t,4384,false,false,'127.0.0.1',undefined,undefined,false,false,false,undefined,undefined,undefined,
  pool=>botdienst(pool,botregister(devin.env),{takt:200,abstand:()=>0.3,schonfrist:0}))
const browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
const passwort=randomUUID()
const bild=async(p,name)=>{ if (process.env.MITTE_BILDER) await p.screenshot({path:join(process.env.MITTE_BILDER,name+'.png')}) }

async function anmelden(name,ort,verwaltung=false) {
  const uid=randomUUID(),mail=name.split(' ')[0].toLowerCase()+'@example.org'
  u.konten.set(uid,passwort)
  u.faktoren.add(uid)
  await u.pool.query('INSERT INTO mitte.konto(mail,name,uid,verwaltung,ort,teilnahme) VALUES ($1,$2,$3,$4,$5,$6)',
    [mail,name,uid,verwaltung,ort,beiAnmeldung({meinungen:fassung})])
  const kontext=await browser.newContext({viewport:{width:1280,height:860},deviceScaleFactor:2,reducedMotion:'reduce'})
  const p=await kontext.newPage()
  p.setDefaultTimeout(8000)
  p.on('pageerror',e=>fehler.push(e.message))
  p.on('response',r=>{ if (r.status()>=400) fehler.push(r.status()+' '+r.url()) })
  await p.goto(u.ort+'/anmelden')
  await p.fill('[name=mail]',mail)
  await p.fill('[name=passwort]',passwort)
  await p.click('form button.weiter[type=submit]')
  await p.fill('input[name=code]','123456')
  await p.click('form button.weiter[type=submit]')
  await p.waitForURL(u.ort+'/os/')
  return p
}
const passtInsFenster=async p=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))

try {
  const kim=await anmelden('Kim Beispiel','Berlin',true)
  const max=await anmelden('Max Beispiel','Bremen')
  await anmelden('Lea Beispiel','Hamburg')
  await botsAnlegen(u.pool)
  const {rows:[bot]}=await u.pool.query("SELECT id FROM mitte.konto WHERE bot='devin'")

  // Mitgliederliste und Profil
  await kim.goto(u.ort+'/os/mitglieder')
  const zeile=kim.locator('tr.personenreihe',{hasText:'mitgebaut'})
  await zeile.locator('.botmarke').waitFor()
  assert.equal(await kim.locator('tr.personenreihe .botmarke').count(),1)
  await bild(kim,'bot-mitgliederliste')
  await zeile.locator('a.profilverweis').click()
  await kim.locator('h1 .botmarke').waitFor()
  await kim.getByText(/Andere Gespräche bleiben privat/).waitFor()
  assert.equal(await kim.locator('[data-aktion=anrufen]').count(),0)
  await bild(kim,'bot-profil')

  // Erwähnung mit der Tastatur, Hinweis vor dem Senden
  const gespraech='/os/nachrichten/mitglied-'+encodeURIComponent('Max Beispiel')
  await kim.goto(u.ort+gespraech)
  const feld=kim.locator('#direktnachricht .cm-content, #direktnachricht [contenteditable=true], #direktnachricht textarea').locator('visible=true').first()
  await feld.click()
  await kim.keyboard.type('Der Kalender zeigt den falschen Wochentag.')
  assert.equal(await kim.locator('.bothinweis').innerText(),'')
  await kim.click('#direktnachricht [type=submit]')
  await kim.locator('.nachricht').getByText('falschen Wochentag').waitFor()
  await feld.click()
  await kim.keyboard.type('@mitge')
  const vorschlag=kim.locator('#verweissuche [role=option]',{hasText:'mitgebaut'})
  await vorschlag.locator('.botmarke').waitFor()
  await bild(kim,'bot-erwaehnung')
  await kim.keyboard.press('Enter')
  await kim.keyboard.type('kannst du das bitte beheben?')
  await kim.locator('.bothinweis').getByText(/gesamte bisherige Verlauf.*an Devin/).waitFor()
  await kim.click('#direktnachricht [type=submit]')

  // Zustand, Antwort und Lesestand kommen ohne neues Laden der Seite
  const leiste=kim.locator('.botleiste')
  await leiste.getByText('Arbeitet …').waitFor()
  await leiste.locator('.botpuls').waitFor()
  const antwort=kim.locator('.nachricht',{hasText:'Ich arbeite daran'})
  await antwort.locator('.botmarke').waitFor()
  assert.match(await leiste.getByText('Devin-Sitzung').getAttribute('href'),/^https:\/\/app\.devin\.ai\//)
  await bild(kim,'bot-arbeitet')
  await max.goto(u.ort+'/os/nachrichten')
  await max.locator('.gespraech',{hasText:'Kim Beispiel'}).locator('.ungelesen').waitFor()
  assert.equal(await max.locator('.gespraech').count(),1,'Die Gastantwort öffnet kein zweites Gespräch')
  devin.antworten('Ich habe die Ursache gefunden: Der erste Wochentag ist fest auf Sonntag gestellt. Soll die Woche überall am Montag beginnen?',{detail:'waiting_for_user'})
  await leiste.getByText('Wartet auf eure Antwort').waitFor()

  // Die zweite Person antwortet ohne Erwähnung. Ein Entwurf bleibt dabei erhalten.
  await feld.click()
  await kim.keyboard.type('Mein Entwurf')
  await max.locator('.gespraech').click()
  await max.locator('.nachricht',{hasText:'fest auf Sonntag'}).locator('.botmarke').waitFor()
  const maxFeld=max.locator('#direktnachricht .cm-content, #direktnachricht [contenteditable=true], #direktnachricht textarea').locator('visible=true').first()
  await maxFeld.click()
  devin.letzte().detail='working'
  await max.keyboard.type('Ja, überall am Montag.')
  await max.keyboard.press('ControlOrMeta+Enter')
  await kim.locator('.nachricht').getByText('Ja, überall am Montag.').waitFor()
  await leiste.getByText('Arbeitet …').waitFor()
  for (let i=0;i<40 && !/überall am Montag/.test(devin.gesendet().at(-1));i++) await kim.waitForTimeout(100)
  assert.match(devin.gesendet().at(-1),/Max Beispiel:\nJa, überall am Montag/)
  devin.antworten('Erledigt. Die Woche beginnt jetzt überall am Montag, die Tests laufen durch.\n\n[Pull Request #42](https://github.com/beispiel/kalender/pull/42)',
    {detail:'finished',pr:'https://github.com/beispiel/kalender/pull/42'})
  await leiste.getByText('Fertig').waitFor()
  assert.equal(await leiste.getByText('Pull Request').getAttribute('href'),'https://github.com/beispiel/kalender/pull/42')
  assert.match(await kim.locator('#direktnachricht').evaluate(f=>f.elements.inhalt.value),/Mein Entwurf/)
  assert.equal(await kim.locator('.nachricht').count(),6)
  await bild(kim,'bot-gespraech')
  await max.goto(u.ort+'/os/nachrichten')
  await max.locator('.gespraech').waitFor()
  await max.waitForFunction(()=>!document.querySelector('.gespraech .ungelesen'))

  // Schmal, Profilvorschau und Empfängersuche
  await kim.setViewportSize({width:375,height:720})
  await passtInsFenster(kim)
  await kim.locator('.nachricht a.profilverweis',{hasText:'mitgebaut'}).last().click()
  await kim.locator('dialog.profilvorschau .botmarke').waitFor()
  await bild(kim,'bot-schmal')
  await kim.keyboard.press('Escape')
  await max.goto(u.ort+'/os/nachrichten/neu')
  await max.fill('#empfang','mitgeb')
  await max.locator('#empfangsliste [role=option] .botmarke').waitFor()
  await max.keyboard.press('Enter')
  await max.locator('.ausgewaehlt .botmarke').waitFor()
  await max.locator('.bothinweis').getByText(/an Devin/).waitFor()

  // Bots stehen nicht für Aufgaben zur Wahl. Die Verwaltung kann sie anlegen und sperren.
  assert.equal(await max.evaluate(()=>teamnamen().includes('mitgebaut')),false)
  await kim.setViewportSize({width:1280,height:860})
  await kim.goto(u.ort+'/verwaltung')
  await kim.getByText(/mitgebaut · Bot mit Devin · eingerichtet/).waitFor()
  await kim.locator('#bots').evaluate(el=>el.scrollIntoView({block:'start'}))
  await bild(kim,'bot-verwaltung')
  await kim.getByRole('button',{name:'Bot sperren'}).click()
  await kim.getByText(/mitgebaut · Bot mit Devin · gesperrt/).waitFor()
  await kim.goto(u.ort+gespraech)
  // Auch die früheren Antworten eines gesperrten Bots bleiben erkennbar.
  await kim.locator('.nachricht',{hasText:'fest auf Sonntag'}).locator('.botmarke').waitFor()
  assert.ok(bot.id)
  assert.deepEqual(fehler,[])
  console.log('Bot erwähnen, Antwort, Rückfrage, Weiterarbeit, Lesestand und Verwaltung in Chrome geprüft.')
} catch (e) {
  console.error('Seitenfehler',fehler)
  for (const k of browser.contexts()) for (const p of k.pages()) if (process.env.MITTE_FEHLERBILD) await p.screenshot({path:join(process.env.MITTE_FEHLERBILD,'fehler-'+randomUUID().slice(0,4)+'.png')})
  throw e
} finally {
  await browser.close()
  for (const fn of ende.reverse()) await fn()
}
