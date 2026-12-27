// Ausschließlich erfundene Mitglieder und flüchtige Daten. Es wird kein Cloud-Projekt verwendet.
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {fileURLToPath} from 'node:url'
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'

const datei=fileURLToPath(new URL('roadmap-vorschau.mjs',import.meta.url))
const vorschau=spawn(process.execPath,[datei,'0'],{stdio:['ignore','pipe','inherit']})
const bilder=process.env.MITTE_BILDER
let browser
try {
  const [zeile]=await Promise.race([once(vorschau.stdout,'data'),once(vorschau,'exit').then(()=>{throw Error('Vorschau beendet')})])
  const basis=new URL(zeile.toString().split('\n')[0]).origin
  assert.ok(basis.startsWith('http://127.0.0.1:'))
  browser=await chromium.launch({channel:'chrome',headless:true})
  const fehler=[]
  async function anmelden(wer,ziel,breite) {
    const kontext=await browser.newContext({viewport:{width:breite,height:850}})
    const p=await kontext.newPage()
    p.setDefaultTimeout(5000)
    p.on('pageerror',e=>fehler.push(e.message))
    await p.goto(basis+'/anmelden?weiter='+encodeURIComponent(ziel))
    await p.fill('[name=mail]',wer+'@example.org')
    await p.fill('#passwort','Mitte-Roadmap-2026!')
    await p.click('button[type=submit]')
    await p.waitForURL(basis+ziel)
    return p
  }
  const kim=await anmelden('kim','/os/frage/neu',1200)
  const gespeichert=(p,pfad)=>p.waitForResponse(r=>r.url().includes(pfad) && r.request().method()==='PUT' && r.ok())
  const bild=async(p,name)=>{ if (bilder) await p.screenshot({path:bilder+'/'+name+'.png',fullPage:false}) }
  const passt=async p=>assert.ok(await p.evaluate(()=>{
    const e=document.querySelector('dialog[open]')??document.querySelector('main')
    return e.scrollWidth<=e.clientWidth && document.documentElement.scrollWidth<=innerWidth
  }))
  async function absenden(p) {
    await Promise.all([gespeichert(p,'/api/beschlussvorlagen/'),p.click('.vorschlag-dialog [type=submit]')])
    await p.waitForSelector('.vorschlag-dialog',{state:'detached'})
  }

  await kim.fill('[name=titel]','Wann treffen wir uns?')
  await kim.fill('[name=grund]','Bisher kommen wenige zu den Treffen.')
  await Promise.all([gespeichert(kim,'/api/stand'),kim.click('form[data-editor] [type=submit]')])
  await kim.click('[data-vorschlag=fassung]')
  const nr=new URL(kim.url()).pathname.split('/').at(-1)
  assert.equal(await kim.inputValue('.vorschlag-dialog [name=ziel]'),'Bisher kommen wenige zu den Treffen.')
  await kim.fill('.vorschlag-dialog [name=aenderung]','Wir treffen uns **montags** um 18 Uhr.')
  await kim.fill('.vorschlag-dialog [name=ergebnis]','20 Personen kommen regelmäßig.')
  // Ein geschlossenes Fenster verliert keine Eingabe.
  await kim.keyboard.press('Escape')
  await kim.click('[data-vorschlag=fassung]')
  assert.equal(await kim.inputValue('.vorschlag-dialog [name=ergebnis]'),'20 Personen kommen regelmäßig.')
  await kim.fill('.vorschlag-dialog [name=quellen]','https://example.org/umfrage')
  await absenden(kim)
  await kim.waitForURL('**/os/vorschlag/'+nr+'*')
  await kim.locator('.vorschlag-verlauf li').first().waitFor()

  const max=await anmelden('max','/os/vorschlag/'+nr,375)
  assert.equal(await max.locator('[data-vorschlag=abstimmung]').count(),0)
  for (const [art,inhalt] of [['einwand','Montags arbeiten viele im Schichtdienst.'],['aenderung','Bitte auch online anbieten.'],['argument','Ein fester Tag ist leicht zu merken.']]) {
    await max.click('[data-vorschlag=punkt]')
    await max.selectOption('.vorschlag-dialog [name=art]',art)
    await max.fill('.vorschlag-dialog [name=inhalt]',inhalt)
    await passt(max)
    await absenden(max)
  }
  await passt(max)
  await kim.reload()
  await kim.click('[data-vorschlag=antwort][data-nr="1"]')
  await kim.fill('.vorschlag-dialog [name=grund]','Der Wechsel wäre schwer zu planen.')
  await absenden(kim)
  await kim.click('[data-vorschlag=fassung]')
  await kim.locator('.vorschlag-dialog label').filter({hasText:'online anbieten'}).locator('input').check()
  await kim.fill('.vorschlag-dialog [name=aenderung]','Wir treffen uns **montags** um 18 Uhr, vor Ort und online.')
  await kim.fill('.vorschlag-dialog [name=grund]','Online können mehr mitmachen.')
  await bild(kim,'fassung')
  await absenden(kim)
  await kim.getByText('Eingearbeitet in Fassung 2').waitFor()
  assert.match(await kim.innerText('.vorschlag-verlauf'),/Geändert: Konkrete Änderung/)
  await kim.click('[data-vorschlag=abstimmung]')
  await bild(kim,'abstimmung')
  // Die Oberfläche kennt nur Minuten. Für den Test endet die Frist nach wenigen Sekunden.
  await kim.route('**/api/beschlussvorlagen/*',async r=>{
    const befehl=r.request().postDataJSON()
    await r.continue({postData:JSON.stringify(befehl.aktion==='abstimmung'?{...befehl,frist:Date.now()+9000}:befehl)})
  })
  await absenden(kim)
  await kim.unroute('**/api/beschlussvorlagen/*')
  const stimmen=async(p,wahl)=>{
    await p.check('#stimme-'+wahl)
    await Promise.all([gespeichert(p,'/api/beschlussvorlagen/'),p.click('#vorschlag-stimme [type=submit]')])
  }
  await max.goto(basis+'/os/')
  await max.getByText('Deine Stimme fehlt').click()
  await max.waitForSelector('#stimme-ja')
  // Auswahl und Beschriftung stehen auch auf dem Handy nebeneinander in einer Zeile.
  assert.ok(await max.evaluate(()=>[...document.querySelectorAll('.vorschlag-wahl .wahloption')].every(e=>e.offsetHeight<=48 && e.querySelector('input').offsetLeft-e.offsetLeft<30)))
  await stimmen(max,'nein')
  await stimmen(max,'ja')
  await stimmen(kim,'ja')
  assert.doesNotMatch(await max.innerText('.vorschlag-wahl'),/Angenommen/)
  await bild(max,'stimme-mobil')
  await kim.goto(basis+'/os/frage/'+nr)
  await kim.waitForFunction(()=>document.querySelector('[data-aktion=beschluss]')?.disabled)
  await new Promise(r=>setTimeout(r,9000))
  await kim.goto(basis+'/os/vorschlag/'+nr)
  await kim.locator('.vorschlag-wahl[data-ausgang=angenommen]').waitFor()
  await bild(kim,'ergebnis')
  await kim.click('[data-aktion=beschluss]')
  assert.match(await kim.inputValue('[name=grund]'),/2 dafür, 0 dagegen[\s\S]*Verbleibende Einwände:\n- Montags arbeiten/)
  await kim.fill('[name=ergebnis]','Treffen montags, vor Ort und online')
  await Promise.all([gespeichert(kim,'/api/stand'),kim.click('form[data-editor] [type=submit]')])
  await kim.getByText('Noch keine Aufgaben.').waitFor()
  for (const titel of ['Raum buchen','Videolink einrichten']) {
    await kim.click('[data-aktion=aufgabe]')
    await kim.fill('[name=titel]',titel)
    await Promise.all([gespeichert(kim,'/api/stand'),kim.click('form[data-editor] [type=submit]')])
    // Von jeder Aufgabe führt ein Link zurück zum Beschluss.
    await kim.click('a.ursprung')
    await kim.waitForURL('**/os/entscheidung/'+nr+'*')
  }
  assert.match(await kim.innerText('.umsetzungsstand'),/0 von 2 Aufgaben erledigt · 2 offene ohne Zuständigkeit/)
  await kim.click('[data-vorschlag=pruefung]')
  assert.equal(await kim.inputValue('.vorschlag-dialog [name=erwartet]'),'20 Personen kommen regelmäßig.')
  await absenden(kim)
  await kim.click('[data-vorschlag=bericht]')
  await kim.fill('.vorschlag-dialog [name=wirkung]','Es kamen zwölf Personen.')
  await kim.selectOption('.vorschlag-dialog [name=bewertung]','teilweise')
  await kim.check('.vorschlag-dialog [name=neubewertung]')
  await absenden(kim)
  await kim.getByRole('button',{name:'Neubewertung starten'}).waitFor()
  const titel=await kim.locator('.vorschlag-verlauf li>div>strong').allInnerTexts()
  assert.deepEqual(titel,['Vorschlag erstellt','Einwand zu Fassung 1','Änderungsvorschlag zu Fassung 1','Argument zu Fassung 1','Einwand nicht übernommen','Fassung 2',
    'Abstimmung über Fassung 2 gestartet','Angenommen','Entscheidung: Treffen montags, vor Ort und online',titel[9],'Teilweise erreicht'])
  await kim.locator('.vorschlag-verlauf').scrollIntoViewIfNeeded()
  await bild(kim,'verlauf')
  await max.goto(basis+'/os/entscheidung/'+nr)
  await max.locator('.vorschlag-verlauf').scrollIntoViewIfNeeded()
  await passt(max)
  await bild(max,'verlauf-mobil')
  assert.equal(await max.getByRole('button',{name:'Neubewertung starten'}).count(),0)
  assert.deepEqual(fehler,[])
  console.log('Vorschlag, Einwände, Abstimmung, Entscheidung, Umsetzung und Überprüfung in Chrome geprüft.')
} finally {
  vorschau.kill()
  await browser?.close()
}
