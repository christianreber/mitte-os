// Bot in Gespräch und Diskussion mit einem nachgebauten Devin-Dienst. Mit MITTE_BILDER=<Ordner> entstehen die Bilder der Dokumentation.
import {pruefumgebung} from './pruefumgebung.mjs'
import {devinNachbau} from './devin-nachbau.mjs'
import {beiAnmeldung,fassung} from '../apps/staging/teilnahme.mjs'
import {botAntwort,botregister,botsAnlegen} from '../apps/staging/bots.mjs'
import {botdienst} from '../apps/staging/botdienst.mjs'
import {karmadienst} from '../apps/staging/karma.mjs'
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
  const lea=await anmelden('Lea Beispiel','Hamburg')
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
  await kim.getByText(/Andere Gespräche und Diskussionen gehören nicht dazu/).waitFor()
  assert.equal(await kim.locator('[data-aktion=anrufen]').count(),0)
  assert.equal(await kim.getByText('Nachricht schreiben').count(),0)
  await bild(kim,'bot-profil')

  // Erwähnung mit der Tastatur, Hinweis vor dem Senden
  const eingabefeld=p=>p.locator('#direktnachricht .cm-content, #direktnachricht [contenteditable=true], #direktnachricht textarea').locator('visible=true').first()
  // In einer Direktnachricht fehlt der Bot in der Suche. Von Hand geschrieben bewirkt der Name nichts.
  await kim.goto(u.ort+'/os/nachrichten/mitglied-'+encodeURIComponent('Lea Beispiel'))
  await eingabefeld(kim).click()
  await kim.keyboard.type('@mitgebaut')
  await kim.locator('.bothinweis').getByText('arbeitet nur in Gruppengesprächen und Diskussionen. Es geht nichts an Devin.').waitFor()
  assert.equal(await kim.locator('#verweissuche [role=option]',{hasText:'mitgebaut'}).count(),0)
  assert.equal(await kim.locator('#direktnachricht [type=submit]').isEnabled(),true)
  await bild(kim,'bot-direktnachricht')
  await kim.keyboard.press('ControlOrMeta+A')
  await kim.keyboard.press('Backspace')

  // Eine Gruppe aus drei Personen
  const erste=randomUUID()
  await lea.evaluate(id=>{
    daten.nachrichten.push({id,von:'Lea Beispiel',an:['Kim Beispiel','Max Beispiel'],inhalt:'Hier planen wir den Kalender.',zeit:Date.now(),gelesen:[]})
    sichern()
  },erste)
  await lea.waitForFunction(()=>!offen && !schreibt)
  const gespraech='/os/nachrichten/gruppe-'+erste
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
  await max.locator('.gespraech',{hasText:'Lea Beispiel'}).locator('.ungelesen').waitFor()
  assert.equal(await max.locator('.gespraech').count(),1,'Die Gastantwort öffnet kein zweites Gespräch')
  devin.antworten('Ich habe die Ursache gefunden: Der erste Wochentag ist fest auf Sonntag gestellt. Soll die Woche überall am Montag beginnen?',{detail:'waiting_for_user'})
  await leiste.getByText('Wartet auf eure Antwort').waitFor()

  // Die zweite Person antwortet ohne Erwähnung. Ein Entwurf bleibt dabei erhalten.
  await feld.click()
  await kim.keyboard.type('Mein Entwurf')
  await max.locator('.gespraech').click()
  await max.locator('.nachricht',{hasText:'fest auf Sonntag'}).locator('.botmarke').waitFor()
  const maxFeld=eingabefeld(max)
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
  assert.equal(await kim.locator('.nachricht').count(),7)
  await bild(kim,'bot-gespraech')
  // Erst eine angezeigte Antwort gilt als gelesen.
  await max.locator('.nachricht').getByText('beginnt jetzt überall am Montag').waitFor()
  await max.waitForFunction(()=>!offen && !schreibt && !gemeinsam.ungelesen())
  await max.goto(u.ort+'/os/nachrichten')
  await max.locator('.gespraech').waitFor()
  await max.waitForFunction(()=>!document.querySelector('.gespraech .ungelesen'))

  // Diskussion: Erwähnung mit der Tastatur, Hinweis für alle Mitglieder, Antwort und Folgebeitrag
  await max.goto(u.ort+'/os/')
  await max.waitForFunction(()=>fragen && version)
  const id=await max.evaluate(()=>{
    const f={id:crypto.randomUUID(),titel:'Kalender beginnt am falschen Tag',grund:'In der Wochenansicht steht der Sonntag vorn. Das verwirrt bei der Planung.',
      projekt:'',entwurf:'',person:profil().name,zeit:Date.now(),beitraege:[],verlauf:[]}
    fragen.push(f)
    sichern()
    return f.id
  })
  await kim.waitForFunction(id=>fragen?.some(f=>f.id===id),id)
  await kim.goto(u.ort+'/os/frage/'+id)
  const eingabe=p=>p.locator('#beitrag [contenteditable=true], #beitrag textarea').locator('visible=true').first()
  await eingabe(kim).click()
  assert.equal(await kim.locator('#beitrag .bothinweis').innerText(),'')
  await kim.keyboard.type('@mitge')
  await vorschlag.locator('.botmarke').waitFor()
  await bild(kim,'bot-diskussion-erwaehnung')
  await kim.keyboard.press('Enter')
  await kim.keyboard.type('kannst du das bitte ändern?')
  await kim.locator('#beitrag .bothinweis').getByText(/ganze Diskussion.*Devin.*alle Mitglieder/).waitFor()
  await bild(kim,'bot-diskussion-hinweis')
  await kim.click('#beitrag [type=submit]')
  const stand=kim.locator('#beitrag .botleiste')
  await stand.getByText('Arbeitet …').waitFor()
  const beitraegeVon=p=>p.locator('.austausch')
  await beitraegeVon(kim).getByText('Ich arbeite daran').waitFor()
  await beitraegeVon(kim).locator('.botmarke').first().waitFor()
  assert.equal(await kim.locator('#beitrag .bothinweis').innerText(),'')
  assert.match(devin.letzte().prompt,/Titel: Kalender beginnt am falschen Tag/)
  assert.doesNotMatch(devin.letzte().prompt,/Pull Request #42|fest auf Sonntag/)

  // Der Entwurf übersteht die Antwort. Max sieht Stand und Link ohne eigenes Zutun.
  await eingabe(kim).click()
  await kim.keyboard.type('Mein Diskussionsentwurf')
  await max.goto(u.ort+'/os/frage/'+id)
  await max.locator('#beitrag .botleiste').getByText('Devin-Sitzung').waitFor()
  devin.antworten('Die Woche beginnt fest am Sonntag. Soll der Montag für alle gelten oder einstellbar sein?',{detail:'waiting_for_user'})
  await stand.getByText('Wartet auf eure Antwort').waitFor()
  await beitraegeVon(max).getByText('Soll der Montag für alle gelten').waitFor()
  assert.match(await kim.locator('#beitrag').evaluate(f=>f.elements.inhalt.value),/Mein Diskussionsentwurf/)

  // Schreibt der Bot, während Max sendet, bleiben beide Beiträge erhalten und Max sendet genau einmal.
  devin.letzte().detail='working'
  let gekreuzt=false
  await max.route('**/api/stand',async r=>{
    if (r.request().method()==='PUT' && !gekreuzt) {
      gekreuzt=true
      const db=await u.pool.connect()
      try {
        await db.query('BEGIN')
        await db.query('SELECT version FROM mitte.stand FOR UPDATE')
        await botAntwort(db,bot.id,{diskussion:id},'Ich sehe mir schon die Einstellungen an.')
        await db.query('UPDATE mitte.stand SET version=version+1')
        await db.query('COMMIT')
      } finally { db.release() }
    }
    await r.continue()
  })
  await eingabe(max).click()
  await max.keyboard.type('Für alle, bitte.')
  await max.click('#beitrag [type=submit]')
  await beitraegeVon(kim).getByText('Für alle, bitte.').waitFor()
  await max.unroute('**/api/stand')
  assert.ok(gekreuzt)
  assert.deepEqual(fehler.splice(0).map(f=>f.replace(/ .*/,'')),['409'],'Der Konflikt löst sich ohne Zutun')
  assert.equal(await max.locator('#speicherhinweis').isHidden(),true)
  for (let i=0;i<40 && !/Für alle, bitte/.test(devin.gesendet().at(-1));i++) await kim.waitForTimeout(100)
  assert.match(devin.gesendet().at(-1),/^Neue Beiträge aus der Diskussion:[^]*Max Beispiel:\nFür alle, bitte\.$/)
  devin.antworten('Erledigt. Der Kalender beginnt jetzt für alle am Montag.\n\n[Pull Request #43](https://github.com/beispiel/kalender/pull/43)',
    {detail:'finished',pr:'https://github.com/beispiel/kalender/pull/43'})
  await stand.getByText('Fertig').waitFor()
  assert.equal(await stand.getByText('Pull Request').getAttribute('href'),'https://github.com/beispiel/kalender/pull/43')
  assert.equal((await u.pool.query("SELECT jsonb_array_length(inhalt->'beitraege') AS n FROM mitte.eintrag WHERE id=$1",[id])).rows[0].n,6)
  await kim.setViewportSize({width:1280,height:1150})
  await kim.locator('.austausch').evaluate(e=>e.scrollIntoView({block:'start'}))
  await bild(kim,'bot-diskussion')
  await kim.setViewportSize({width:375,height:720})
  await passtInsFenster(kim)
  await bild(kim,'bot-diskussion-schmal')
  await kim.setViewportSize({width:1280,height:860})
  await kim.goto(u.ort+'/os/fragen')
  await kim.getByText('Antwort von mitgebaut').first().waitFor()
  await kim.locator('.botmarke').first().waitFor()
  await bild(kim,'bot-diskussionsliste')

  // Ein Merge belohnt Max für die Diskussion und Kim für den Auftrag in der Gruppe.
  await kim.goto(u.ort+'/os/frage/'+id)
  for (const p of [kim,lea]) {
    await p.goto(u.ort+'/os/frage/'+id)
    await p.getByRole('button',{name:'Dafür stimmen'}).first().click()
    await p.waitForFunction(()=>!offen && !schreibt)
  }
  await eingabe(kim).click()
  await kim.keyboard.type('Entwurf während des Merges')
  await max.goto(u.ort+'/os/mitglieder/'+(await max.evaluate(()=>profil().id)))
  await max.locator('.profilangaben .karma').waitFor()
  assert.equal(await max.locator('.profilangaben').getByText('Pull Request').count(),0)
  const karma=karmadienst(u.pool,async()=>'gemergt')
  assert.equal(await karma.pruefen(),2)
  await beitraegeVon(kim).getByText('+14 Karma').waitFor()
  assert.match(await kim.locator('#beitrag').evaluate(f=>f.elements.inhalt.value),/Entwurf während des Merges/)
  // Das geöffnete Profil aktualisiert sich ohne neues Laden. Zwei Punkte stammen aus den Stimmen selbst.
  await max.locator('.profilangaben').getByText('davon 14 aus einem gemergten Pull Request').waitFor()
  assert.equal(await max.locator('.profilangaben .karma').innerText(),'16')
  await bild(max,'karma-profil')
  const versatz=await max.locator('.profilangaben .karma').evaluate(k=>{
    const unten=e=>{ const r=document.createRange(); r.selectNodeContents(e); return r.getClientRects()[0].bottom }
    return Math.abs(unten(k.lastChild)-unten(k.nextElementSibling))
  })
  assert.ok(versatz<1,'Zahl und Zusatz stehen auf einer Linie')
  await max.setViewportSize({width:375,height:720})
  await passtInsFenster(max)
  await max.waitForTimeout(500)
  await bild(max,'karma-profil-schmal')
  await max.setViewportSize({width:1280,height:860})
  await beitraegeVon(kim).getByText('+14 Karma').evaluate(e=>e.scrollIntoView({block:'center'}))
  await bild(kim,'karma-diskussion')
  await lea.goto(u.ort+'/os/mitglieder')
  assert.deepEqual(await lea.locator('tr.personenreihe').evaluateAll(l=>l.map(z=>[z.dataset.leseziel,z.dataset.karma])),
    [['Kim Beispiel','10'],['Lea Beispiel','0'],['Max Beispiel','16'],['mitgebaut','0']])
  await bild(lea,'karma-mitgliederliste')
  await lea.goto(u.ort+gespraech)
  await lea.locator('.nachricht',{hasText:'+10 Karma'}).locator('.botmarke').waitFor()
  await bild(lea,'karma-gespraech')
  await lea.goto(u.ort+'/os/')
  await kim.keyboard.press('ControlOrMeta+A')
  await kim.keyboard.press('Backspace')

  // Auch der Startbeitrag einer neuen Diskussion nennt die Weitergabe vor dem Senden.
  await max.goto(u.ort+'/os/fragen')
  await max.getByRole('button',{name:'Neue Frage'}).click()
  await max.fill('[name=titel]','@mitgebaut Suche verbessern')
  await max.locator('.bothinweis').getByText(/ganze Diskussion/).waitFor()
  await max.fill('[name=titel]','')
  await max.waitForFunction(()=>!document.querySelector('.bothinweis').textContent)

  // stopp im Browser: Der Hinweis erscheint ohne Konflikt, die Leiste endet.
  await max.goto(u.ort+'/os/frage/'+id)
  await eingabe(max).click()
  await max.keyboard.type('@mitgebaut stopp')
  await max.keyboard.press('Escape')
  await max.click('#beitrag [type=submit]')
  await beitraegeVon(max).getByText('Ich lese hier nicht mehr mit').waitFor()
  await max.locator('#beitrag .botleiste[data-status=beendet]').waitFor()
  await max.goto(u.ort+'/os/')
  await kim.goto(u.ort+gespraech)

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
  await max.locator('.bothinweis').getByText(/Füge mindestens eine weitere Person hinzu/).waitFor()
  await eingabefeld(max).click()
  await max.keyboard.type('Hallo')
  assert.equal(await max.locator('#direktnachricht [type=submit]').isDisabled(),true)
  await max.fill('#empfang','Kim')
  await max.locator('#empfangsliste [role=option]').first().waitFor()
  await max.keyboard.press('Enter')
  await max.waitForFunction(()=>!document.querySelector('.bothinweis').textContent && !document.querySelector('#direktnachricht [type=submit]').disabled)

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
  console.log('Bot in Nachrichten und Diskussionen erwähnen, Antwort, Rückfrage, Weiterarbeit, Lesestand und Verwaltung in Chrome geprüft.')
} catch (e) {
  console.error('Seitenfehler',fehler)
  for (const k of browser.contexts()) for (const p of k.pages()) if (process.env.MITTE_FEHLERBILD) await p.screenshot({path:join(process.env.MITTE_FEHLERBILD,'fehler-'+randomUUID().slice(0,4)+'.png')})
  throw e
} finally {
  await browser.close()
  for (const fn of ende.reverse()) await fn()
}
