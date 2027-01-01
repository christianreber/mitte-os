import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { lokalerDienst } from '../apps/api/dienst.mjs'
import { registrierung } from './profil.mjs'
import { arbeitsbereich } from './arbeitsbereich.mjs'
import { medienPruefen } from '../apps/api/agentenmedien.mjs'
import { boatProbe } from './boat-probe.mjs'

const ordner=process.env.MITTE_AGENTENVORSCHAU
const sperre=Promise.withResolvers()
const testbild=await readFile(new URL('../apps/web/medien/favicon.png',import.meta.url))
const antwort=`## Zusammenfassung

**Umgesetzt:** Die Suche öffnet sich per Tastatur (\`apps/web/suche.js\`).

- Der Fokus steht im Suchfeld.
- Die Anleitung steht in README.md.

| Prüfung | Ergebnis |
| --- | --- |
| Tastatur | bestanden |

\`\`\`js
const offen=true
\`\`\`

<img src=x onerror="document.title='Eingriff'">

![Bild](https://example.invalid/bild.png) [Ziel](javascript:alert(1)) ![Anhang](bild:0123456789abcdef)`
const probe=boatProbe({antwort,fehler:({pfad,daten})=>{
  if (pfad==='/events' && probe.starts().length===4) return Response.json({events:[
    {type:'usage_limit',taskId:'abf8a280-066b-46c2-9fb5-83daecfc2eee',data:{limitType:'auth_expiry',provider:'claude'}}]})
  if (pfad!=='/commands' || probe.starts().length!==3) return
  const ausgabe=stdout=>Response.json({success:true,exitCode:0,stdout})
  if (daten.command===medienPruefen) return ausgabe('vorher.png '+testbild.length+'\nnachher.png '+testbild.length)
  if (daten.command.includes('if=mitte-aufnahme/')) return ausgabe(testbild.toString('base64'))
},blockieren:async({pfad},signal)=>{
  if (pfad.startsWith('/prompts/')) await Promise.race([sperre.promise,once(signal,'abort')])
}})
const server=lokalerDienst(':memory:',process.env.MITTE_WEBSITE,probe.optionen)
const fehler=[]
let browser
try {
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const ort='http://127.0.0.1:'+server.address().port
  console.log('Prüfdienst',process.pid,ort)
  const konto=await fetch(ort+'/registrieren',{method:'POST',headers:{origin:ort},redirect:'manual',
    body:registrierung({name:'Kim Beispiel',mail:'kim@example.invalid',passwort:randomUUID()})})
  const cookie=konto.headers.get('set-cookie').split(';')[0]
  const headers={cookie,origin:ort,'X-Mitte-Profil':'1','Content-Type':'application/json'}
  const stand=async()=>(await fetch(ort+'/api/stand',{headers})).json()
  const {daten}=arbeitsbereich()
  Object.assign(daten.konten.find(k=>k.konto===1),(await stand()).mitglieder[0])
  const aufgabe={id:randomUUID(),nummer:142,titel:'Schneller zur Suche mit der Tastatur',inhalt:'Die Suche soll sich auf jeder Seite per Tastatur öffnen lassen. Der Fokus soll direkt im Suchfeld stehen.',
    status:'offen',fertig:false,prioritaet:'normal',person:'',projekt:'',erstelltVon:'Kim Beispiel',kommentare:[]}
  daten.aufgaben.unshift(aufgabe)
  const speichern=await fetch(ort+'/api/stand',{method:'PUT',headers,body:JSON.stringify({daten,bilder:[],version:0})})
  assert.equal(speichern.status,200)
  browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
  const kontext=await browser.newContext({viewport:{width:1360,height:900},acceptDownloads:true})
  const [name,value]=cookie.split('=')
  await kontext.addCookies([{name,value,url:ort}])
  async function fenster() {
    const p=await kontext.newPage()
    p.setDefaultTimeout(6500)
    p.on('pageerror',e=>{fehler.push(e.message);console.error(e.message,e.stack?.slice(0,320))})
    await p.goto(ort+'/os/aufgabe/'+aufgabe.id)
    await p.waitForSelector('#kommentar textarea')
    await p.evaluate(()=>document.fonts.ready)
    return p
  }
  async function bild(p,name) {
    if (ordner) await p.screenshot({path:join(ordner,name+'.png'),animations:'disabled'})
  }
  const verbunden=p=>p.waitForFunction(()=>agenten.verbunden())
  const a=await fenster(),b=await fenster()
  // Das Textfeld hält den gespeicherten Text. Sobald etwas gestaltet ist, liegt die Schreibansicht darüber.
  const kommentar=a.locator('#kommentar textarea')
  const eingabe=p=>p.locator('#kommentar :is(textarea,.schreibansicht):visible')
  const flagge=ort=>ort.evaluate(e=>{ const s=getComputedStyle(e); return s.backgroundImage.includes('zeichen.webp') && parseFloat(s.paddingLeft)>10 })
  await bild(a,'Aufgabe')
  await eingabe(a).pressSequentially('@mi')
  await a.getByRole('option',{name:/@mitte/}).waitFor()
  await eingabe(a).press('Enter')
  assert.equal(await kommentar.inputValue(),'@mitte ')
  const marke=a.locator('#kommentar .auftragsmarke')
  assert.equal(await marke.innerText(),'@mitte')
  assert.equal(await flagge(marke),true)
  // Ein halbes oder anderes Wort ist keine Anrede. Danach geht es an derselben Stelle weiter.
  await a.keyboard.press('Backspace')
  await a.keyboard.type('n')
  assert.equal(await kommentar.inputValue(),'@mitten')
  assert.equal(await marke.count(),0)
  await a.keyboard.press('Backspace')
  await a.keyboard.type(' ')
  assert.equal(await kommentar.inputValue(),'@mitte ')
  assert.equal(await marke.count(),1)
  await eingabe(a).pressSequentially('Öffne die Suche per Tastatur und prüfe den Fokus.')
  // Mit bestehender Verbindung steht zwischen Kommentar und Senden keine weitere Abfrage.
  await verbunden(a)
  assert.equal(await a.locator('.agentenwahl').isVisible(),false)
  await eingabe(a).fill('@mitte codex Öffne die Suche per Tastatur und prüfe den Fokus.')
  await bild(a,'Auftrag')
  await eingabe(b).fill('@ mitte claude Kontrolliere die Suche.')
  await verbunden(b)
  await a.route('**/api/stand',route=>route.request().method()==='PUT'?route.abort():route.continue(),{times:1})
  await eingabe(a).press('Control+Enter')
  await a.waitForFunction(()=>document.querySelector('#meldung').textContent.includes('Bestätigung'))
  assert.match(await kommentar.inputValue(),/prüfe den Fokus/)
  assert.equal(probe.starts().length,0)
  // Beim zweiten Versuch geht nur die Antwort verloren. Das Speichern hat geklappt.
  await a.route('**/api/stand',async route=>{
    const r=await route.fetch()
    assert.equal(r.status(),200)
    await route.abort()
  },{times:1})
  await eingabe(a).press('Control+Enter')
  await a.locator('.agentenlauf .laeuft').waitFor()
  await bild(a,'In-Arbeit')
  await eingabe(b).press('Control+Enter')
  await b.waitForFunction(()=>/Stand|bereits|noch ein Agent/.test(document.querySelector('#meldung').textContent))
  assert.match(await b.locator('#kommentar textarea').inputValue(),/Kontrolliere/)
  assert.equal(probe.starts().length,1)
  sperre.resolve()
  const gepostet=a.locator('.beitragszeile .auftragsmarke')
  assert.equal(await gepostet.innerText(),'@mitte')
  assert.equal(await flagge(gepostet),true)
  assert.match(await a.locator('.beitragszeile .lesefassung').first().innerText(),/^@mitte codex Öffne die Suche/)
  const ergebnis=a.locator('.agentenlauf')
  await ergebnis.locator('.bereit').waitFor()
  assert.equal(await ergebnis.locator('strong').first().evaluate(k=>getComputedStyle(k).fontSynthesisWeight),'none')
  const lesbar=ergebnis.locator('.agententext')
  assert.equal(await lesbar.locator('h2').innerText(),'Zusammenfassung')
  assert.equal(await lesbar.locator('strong').innerText(),'Umgesetzt:')
  assert.deepEqual(await lesbar.locator('li').allInnerTexts(),['Der Fokus steht im Suchfeld.','Die Anleitung steht in README.md.'])
  assert.equal(await lesbar.locator('td').last().innerText(),'bestanden')
  assert.equal((await lesbar.locator('pre code').innerText()).trim(),'const offen=true')
  // Weder HTML noch Bilder oder Anhänge aus der Antwort laden. Dateinamen sind keine Webadressen.
  assert.equal(await lesbar.locator('img,video,.dokumentblock').count(),0)
  assert.match(await lesbar.innerText(),/<img src=x/)
  assert.deepEqual(await lesbar.locator('a').evaluateAll(l=>l.map(a=>a.getAttribute('href'))),['https://example.invalid/bild.png'])
  assert.equal(probe.aufgaben()[0].provider,'codex')
  await bild(a,'Ergebnis')
  const live=ergebnis.getByRole('link',{name:'Live testen'})
  assert.match(await live.getAttribute('href'),/^https:\/\/box-probe-\d+\.on\.boat\.dev\/os\/aufgaben\/roadmap\?_token=/)
  assert.equal(await live.getAttribute('rel'),'noopener noreferrer')
  assert.match(await ergebnis.locator('.agentenlive').innerText(),/Offen bis \d\d:\d\d Uhr/)
  await ergebnis.locator('summary').click()
  await ergebnis.locator('[data-aenderungen] pre').waitFor()
  assert.match(await ergebnis.locator('[data-aenderungen] pre').textContent(),/\+const offen=true/)
  const gespeichert=a.waitForEvent('download')
  await ergebnis.getByText('Patch speichern').click()
  const download=await gespeichert
  assert.equal(await readFile(await download.path(),'utf8'),probe.patch)
  await download.delete()
  await bild(a,'Änderungen')
  await a.setViewportSize({width:390,height:844})
  await ergebnis.locator('summary').click()
  await ergebnis.scrollIntoViewIfNeeded()
  assert.equal(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  await bild(a,'Ergebnis-mobil')
  await eingabe(a).fill('Privater Entwurf')
  await ergebnis.getByText('Als Kommentar übernehmen').click()
  assert.equal(await kommentar.inputValue(),'Privater Entwurf')
  await eingabe(a).fill('')
  await ergebnis.getByText('Als Kommentar übernehmen').click()
  assert.match(await kommentar.inputValue(),/Ergebnis von Codex/)
  assert.ok((await kommentar.inputValue()).includes(probe.antwort))
  assert.equal((await stand()).daten.aufgaben[0].kommentare.length,1)
  assert.equal((await stand()).daten.aufgaben[0].status,'offen')
  await eingabe(a).fill('Privater Entwurf')
  await ergebnis.getByRole('button',{name:'Weiter daran arbeiten'}).click()
  assert.equal(await kommentar.inputValue(),'Privater Entwurf')
  await eingabe(a).fill('')
  await a.reload()
  await a.locator('.agentenlauf .bereit').waitFor()
  assert.equal(probe.starts().length,1)
  // Der Folgeauftrag baut ohne weitere Auswahl auf dem letzten Ergebnis auf.
  await a.getByRole('button',{name:'Weiter daran arbeiten'}).click()
  assert.equal(await kommentar.inputValue(),'@mitte codex ')
  await a.keyboard.type('Zeige den Fokus deutlicher.')
  assert.equal(await kommentar.inputValue(),'@mitte codex Zeige den Fokus deutlicher.')
  assert.equal(await a.locator('.agentenwahl').isVisible(),false)
  assert.equal(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  await bild(a,'Folgeauftrag-mobil')
  // Auch direkt nach einem Neuzeichnen lässt sich senden, bevor der Dienst erneut geantwortet hat.
  const abfrage=Promise.withResolvers(),standabfrage='**/api/agenten?aufgabe=*'
  await a.route(standabfrage,async r=>{ await abfrage.promise; await r.continue().catch(()=>{}) })
  assert.equal(await a.evaluate(()=>{ zeichnen(); return document.querySelectorAll('.agentenlauf').length }),1)
  await eingabe(a).press('Control+Enter')
  await a.locator('[data-auftraege="2"]').waitFor({state:'attached'})
  abfrage.resolve()
  await a.unroute(standabfrage)
  const folge=a.locator('[data-auftraege="2"] .agentenlauf')
  await folge.locator('.bereit').waitFor()
  assert.match(probe.aufgaben().at(-1).prompt,/Folgeauftrag/)
  assert.equal(await a.getByRole('button',{name:'Weiter daran arbeiten'}).count(),1)
  await a.setViewportSize({width:1360,height:1000})
  const breiten=await a.locator('.agentenlauf').evaluateAll(l=>l.map(k=>Math.round(k.getBoundingClientRect().width)))
  assert.equal(breiten[0],breiten[1])
  await folge.scrollIntoViewIfNeeded()
  await bild(a,'Folgeergebnis')
  await a.setViewportSize({width:390,height:844})
  await a.goto(ort+'/os/aufgabe/neu')
  await a.fill('#aufgaben-editor [name=titel]','@mitte Erstelle eine Testanleitung')
  await a.fill('#aufgaben-editor textarea','Halte die Anleitung kurz.')
  await verbunden(a)
  await bild(a,'Auftrag-mobil')
  await a.locator('#aufgaben-editor button[type=submit]').click()
  await a.locator('[data-auftraege="0"] .bereit').waitFor()
  assert.equal(probe.starts().length,3)
  assert.equal(probe.aufgaben()[2].provider,'claude')
  // Der neue Stand ist ohne weiteren Klick zu sehen, der Vergleich erst auf Wunsch.
  await a.waitForFunction(()=>document.querySelector('[data-agentenvideo] img')?.naturalWidth>0)
  assert.equal(await a.locator('.agentenbilder').count(),0)
  await a.getByText('Vorher und nachher vergleichen').click()
  await a.waitForFunction(()=>document.querySelector('.agentenbilder img')?.naturalWidth>0)
  assert.deepEqual(await a.locator('.agentenbilder figcaption').allInnerTexts(),['Vorher · Der Bedienablauf kam hier nicht bis zum Ende.','Nachher'])
  await bild(a,'Vorschau-mobil')
  await a.getByRole('button',{name:'Ansicht nachher vergrößern'}).first().click()
  await a.locator('dialog.medienvorschau img').waitFor()
  await a.keyboard.press('Escape')
  await a.locator('dialog.medienvorschau').waitFor({state:'detached'})
  await a.getByRole('button',{name:'Vorschau beenden'}).click()
  await a.locator('.agentenlive').waitFor({state:'detached'})
  assert.equal(await a.locator('.agentenlauf .bereit').count(),1)
  assert.equal((await stand()).daten.aufgaben[0].status,'offen')
  // Ohne Modellzugang führt ein Link direkt zur Anmeldung in Boat.
  await eingabe(a).fill('@mitte claude Noch einmal')
  await verbunden(a)
  await eingabe(a).press('Control+Enter')
  const anmelden=a.locator('.agentenlauf').getByRole('link',{name:'Für Claude Code in Boat anmelden'})
  await anmelden.waitFor()
  assert.equal(await anmelden.getAttribute('href'),'https://boat.dev/dashboard?tab=agents')
  assert.equal(await anmelden.getAttribute('rel'),'noopener noreferrer')
  assert.equal(probe.starts().length,4)
  await bild(a,'Anmeldung-mobil')
  // Ohne Boat-Verbindung steht vor der Freigabe, wer was erhält. Gesendet wird nichts.
  let verbindung={eingerichtet:true,verbunden:false,trennbar:false,anmeldung:'https://boat.dev/api/boat/oauth2/authorize?state=erfunden',auftraege:[]}
  await a.route('**/api/agenten*',route=>route.fulfill({json:verbindung}))
  await a.goto(ort+'/os/aufgabe/'+aufgabe.id)
  await eingabe(a).fill('@mitte Noch ein Auftrag')
  const verbinden=a.getByRole('link',{name:'Boat verbinden'})
  await verbinden.waitFor()
  assert.match(await a.locator('.agentenwahl').innerText(),/Boat und der Modellanbieter erhalten.*deine Anweisung.*Kosten/s)
  assert.equal(await verbinden.getAttribute('rel'),'noopener noreferrer')
  await bild(a,'Verbinden-mobil')
  await eingabe(a).press('Control+Enter')
  await a.waitForFunction(()=>document.querySelector('#meldung').textContent.includes('Verbinde zuerst'))
  assert.equal(await a.locator('#kommentar textarea').inputValue(),'@mitte Noch ein Auftrag')
  verbindung={...verbindung,verbunden:true}
  await a.evaluate(()=>window.dispatchEvent(new Event('focus')))
  await a.locator('.agentenwahl').waitFor({state:'hidden'})
  assert.equal(probe.starts().length,4)
  // Trennen steht unter Sicherheit, aber nur bei einer lösbaren Verbindung.
  const trennen=a.getByRole('button',{name:'Boat trennen'})
  await a.goto(ort+'/os/konto/sicherheit')
  await a.locator('#sitzungen .geraet').first().waitFor()
  assert.equal(await trennen.count(),0)
  verbindung={...verbindung,trennbar:true}
  await a.route('**/api/agenten/trennen',route=>route.fulfill({json:{widerrufen:true}}))
  await a.reload()
  await trennen.scrollIntoViewIfNeeded()
  await bild(a,'Trennen-mobil')
  await trennen.click()
  await a.getByText('Boat ist getrennt.').waitFor()
  assert.equal(await trennen.count(),0)
  assert.deepEqual(probe.fehlerliste,[])
  assert.deepEqual(fehler,[])
  await kontext.close()
  console.log('Aufgabe, Kommentar, Tastatur, zwei Fenster, Netzabbruch, Mobilansicht und Patch geprüft.')
} finally {
  sperre.resolve()
  await browser?.close()
  await new Promise(resolve=>server.close(resolve))
  assert.equal(server.listening,false)
  assert.ok(!browser?.isConnected())
  console.log('Browser und Prüfdienst beendet.')
}
