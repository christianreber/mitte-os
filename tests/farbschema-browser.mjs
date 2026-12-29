// Ausschließlich erfundene Mitglieder und flüchtige Daten.
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {fileURLToPath} from 'node:url'
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {schwacheTexte} from './kontrast.mjs'

const datei=fileURLToPath(new URL('roadmap-vorschau.mjs',import.meta.url))
const vorschau=spawn(process.execPath,[datei,'0','--termine'],{
  env:{...process.env,LIVEKIT_URL:'ws://127.0.0.1:57999',LIVEKIT_API_KEY:'test',LIVEKIT_API_SECRET:'x'.repeat(32)},
  stdio:['ignore','pipe','inherit']
})

let browser
try {
  const [zeile]=await Promise.race([once(vorschau.stdout,'data'),once(vorschau,'exit').then(()=>{throw Error('Vorschau beendet')})])
  const basis=new URL(zeile.toString().split('\n')[0]).origin
  browser=await chromium.launch({channel:'chrome',headless:true})
  const kontext=await browser.newContext({viewport:{width:1200,height:800},colorScheme:'dark',reducedMotion:'reduce'})
  kontext.setDefaultTimeout(6000)
  const fehler=[]
  kontext.on('page',p=>p.on('pageerror',e=>fehler.push(e.message)))
  const kim=await kontext.newPage()
  const schema=p=>p.evaluate(()=>document.documentElement.dataset.farbschema)
  const grund=p=>p.evaluate(()=>getComputedStyle(document.documentElement).backgroundColor)
  await kim.goto(basis+'/anmelden?weiter=/os/')
  assert.equal(await schema(kim),'hell','Ein dunkles System ändert ohne Auswahl nichts')
  await kim.fill('[name=mail]','kim@example.org')
  await kim.fill('#passwort','Mitte-Roadmap-2026!')
  await kim.click('button[type=submit]')
  await kim.waitForURL(basis+'/os/')
  assert.equal(await grund(kim),'rgb(250, 247, 239)')

  // Auswahl über das Kontomenü, mit der Tastatur und in einem zweiten Fenster.
  const zweites=await kontext.newPage()
  await zweites.goto(basis+'/os/aufgabe/neu')
  await zweites.locator('.objekttitel').fill('Entwurf bleibt stehen')
  await kim.click('#profilknopf')
  await kim.getByRole('button',{name:'Darstellung'}).click()
  await kim.waitForURL(basis+'/os/konto/darstellung')
  const feld=kim.getByRole('combobox',{name:'Farben'})
  assert.equal(await feld.inputValue(),'hell')
  await feld.focus()
  await kim.keyboard.press('Space')
  await kim.keyboard.press('ArrowDown')
  await kim.keyboard.press('Enter')
  await kim.waitForFunction(()=>document.documentElement.dataset.farbschema==='dunkel')
  assert.equal(await feld.inputValue(),'dunkel')
  assert.ok(await feld.evaluate(el=>el===document.activeElement),'Der Fokus bleibt im Feld')
  assert.equal(await grund(kim),'rgb(27, 26, 23)')
  await zweites.waitForFunction(()=>document.documentElement.dataset.farbschema==='dunkel')
  assert.equal(await zweites.locator('.objekttitel').inputValue(),'Entwurf bleibt stehen')
  await zweites.close()

  await feld.selectOption('system')
  assert.equal(await schema(kim),'dunkel')
  await kim.emulateMedia({colorScheme:'light'})
  await kim.waitForFunction(()=>document.documentElement.dataset.farbschema==='hell')
  await feld.selectOption('dunkel')
  assert.equal(await schema(kim),'dunkel')

  // Beim Neuladen liegt die Auswahl schon vor, bevor der Inhalt erscheint.
  await kim.addInitScript(()=>new MutationObserver((_e,beobachter)=>{
    if (!document.body) return
    window.beimErstenInhalt=document.documentElement.dataset.farbschema
    beobachter.disconnect()
  }).observe(document,{childList:true,subtree:true}))
  await kim.reload()
  assert.equal(await kim.evaluate(()=>window.beimErstenInhalt),'dunkel')

  // Papier bleibt hell.
  await kim.emulateMedia({media:'print'})
  assert.equal(await grund(kim),'rgb(250, 247, 239)')
  await kim.emulateMedia({media:'screen'})

  await kim.keyboard.press('ControlOrMeta+k')
  await kim.keyboard.type('darkmode')
  await kim.getByRole('option',{name:/Darstellung/}).waitFor()
  await kim.keyboard.press('Escape')

  // Gegenprobe: Die Messung erkennt helle Schrift auf einer deckenden und einer durchscheinenden Fläche.
  const erkannt=await kim.evaluate(`(()=>{
    document.querySelector('#meldung').innerHTML='<b>Deckend</b><i>Durchscheinend</i>'
    const [a,b]=document.querySelector('#meldung').children
    a.style.cssText='background:#dcece2;color:#8fd0b2'
    b.style.cssText='background:#dcece2cc;color:#8fd0b2'
    const funde=(${schwacheTexte})()
    document.querySelector('#meldung').textContent=''
    return funde
  })()`)
  assert.equal(erkannt.length,2,String(erkannt))

  const schwach=[]
  const messen=async(p,ort)=>{ for (const fund of await p.evaluate(schwacheTexte)) schwach.push(ort+': '+fund) }
  const ziele=['','aufgaben/roadmap','aufgaben','aufgabe/a1','aufgabe/neu','fragen','frage/neu','frage/04abcde0-1234-41bc-beef-001122334456',
    'abstimmungen','entscheidungen','termine','projekte','projekt/neu','teams','mitglieder','mitglieder/einladen','wissen','wissen/neu','nachrichten',
    'nachrichten/neu','neuigkeiten','feedback','info','konto/profil','konto/sicherheit','konto/benachrichtigungen','konto/darstellung']
  await Promise.all([1200,1200,375,375].map(async breite=>{
    const p=await kontext.newPage()
    await p.setViewportSize({width:breite,height:800})
    for (let ziel;(ziel=ziele.shift())!==undefined;) {
      await p.goto(basis+'/os/'+ziel)
      await p.waitForSelector('#seite:not([aria-busy=true])')
      assert.equal(await schema(p),'dunkel')
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),ziel+' passt bei '+breite)
      await messen(p,'/os/'+ziel)
    }
    await p.close()
  }))
  await kim.goto(basis+'/os/termine')
  await kim.getByRole('button',{name:'Termin finden'}).click()
  await kim.locator('.termin-dialog[open]').waitFor()
  await messen(kim,'Termindialog')
  await kim.keyboard.press('Escape')
  await kim.goto(basis+'/os/')
  const raum=await kim.locator('a.termin-beitritt').first().getAttribute('href')
  await kim.goto(new URL(raum,basis).href)
  await kim.locator('#einstieg').waitFor()
  assert.equal(await grund(kim),'rgb(27, 26, 23)')
  await messen(kim,'Videoraum')
  const gast=await browser.newContext()
  await gast.addInitScript(()=>localStorage.setItem('mitte-farbschema','dunkel'))
  const g=await gast.newPage()
  for (const pfad of ['/anmelden','/registrieren']) {
    await g.goto(basis+pfad)
    assert.equal(await g.evaluate(()=>getComputedStyle(document.body).backgroundColor),'rgb(27, 26, 23)')
    await messen(g,pfad)
  }
  assert.deepEqual(schwach,[],'Text mit zu wenig Kontrast')
  assert.deepEqual(fehler,[])
  console.log('Hell, dunkel und Systemauswahl in zwei Fenstern, beim Drucken und auf allen Seiten geprüft.')
} finally {
  await browser?.close()
  vorschau.kill()
}
