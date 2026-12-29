// Prüft Direktnachrichten und Gruppenchats in mehreren Fenstern. Alle Personen und Inhalte sind erfunden.
// Mit MITTE_BILDER=<Ordner> entstehen dabei die Bildschirmfotos.
import {pruefumgebung} from './pruefumgebung.mjs'
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdir} from 'node:fs/promises'

const ende=[],fehler=[],bilder=process.env.MITTE_BILDER
const u=await pruefumgebung({after:fn=>ende.push(fn)},4356)
const browser=await chromium.launch({channel:'chrome',headless:true})
const passwort=randomUUID()
if (bilder) await mkdir(bilder,{recursive:true})

async function anmelden(name,optionen={}) {
  const uid=randomUUID(),mail='test'+uid.slice(0,8)+'@example.org'
  if (!optionen.uebernehmen) {
    u.konten.set(uid,passwort)
    await u.pool.query('INSERT INTO mitte.konto(mail,name,uid) VALUES ($1,$2,$3)',[mail,name,uid])
  }
  const kontext=await browser.newContext({viewport:{width:1280,height:860},deviceScaleFactor:bilder?2:1,permissions:['clipboard-read','clipboard-write'],...optionen.fenster})
  const p=await kontext.newPage()
  p.setDefaultTimeout(6000)
  p.on('pageerror',e=>fehler.push(name+' '+e.message))
  p.on('response',r=>{ if (r.status()>=400 && !p.erlaubt?.(r)) fehler.push(name+' '+r.status()+' '+r.url()) })
  await p.goto(u.ort+'/anmelden')
  await p.fill('[name=mail]',optionen.uebernehmen||mail)
  await p.fill('[name=passwort]',passwort)
  await p.click('form button.weiter[type=submit]')
  await p.fill('input[name=code]','123456')
  await p.click('form button.weiter[type=submit]')
  await p.waitForURL(u.ort+'/os/')
  await p.locator('#profilknopf').waitFor({state:'attached'})
  p.mail=mail
  return p
}
const oeffnen=async(p,pfad)=>{
  await p.goto(u.ort+'/os/'+pfad)
  await p.locator('#direktnachricht textarea').waitFor({state:'attached'})
}
const ruhig=p=>p.waitForFunction(()=>!ausstehend && !schreibt && !offen)
const feld=p=>p.locator('#direktnachricht .schreibansicht:visible, #direktnachricht textarea:visible').first()
const nachricht=(p,text)=>p.locator('.nachricht').filter({has:p.locator('.nachrichtentext',{hasText:text})}).last()
const foto=(p,name)=>bilder && p.screenshot({path:bilder+'/'+name+'.png',animations:'disabled'})
async function schreiben(p,text) {
  await feld(p).fill(text)
  await feld(p).press('Enter')
  await nachricht(p,text.slice(0,30)).waitFor()
  await ruhig(p)
}
async function reagieren(p,text,name) {
  const m=nachricht(p,text)
  await m.hover()
  await m.getByTitle('Reagieren').click()
  await p.getByRole('menuitemcheckbox',{name}).click()
}
// Der Verlauf beginnt gestern, damit Tagesmarken, Gruppen und die Leselinie sichtbar werden.
async function vorgeschichte(konten,liste) {
  const ids=[]
  for (const [von,an,inhalt,zeit,gelesen=[]] of liste) {
    const id=randomUUID(),ziele=[an].flat()
    await u.pool.query(`INSERT INTO mitte.eintrag(bereich,id,autor,empfang,weitere,inhalt,fassung) VALUES('nachrichten',$1,$2,$3,$4,$5,1)`,
      [id,konten[von],konten[ziele[0]],ziele.length>1?ziele.slice(1).map(n=>konten[n]):null,{id,von,an,inhalt,zeit,gelesen}])
    ids.push(id)
  }
  await u.pool.query('UPDATE mitte.stand SET version=version+1')
  return ids
}

try {
  const [a,b,c]=[await anmelden('Kim Beispiel'),await anmelden('Max Muster'),await anmelden('Lea Probe')]
  const kim='nachrichten/mitglied-'+encodeURIComponent('Kim Beispiel'),max='nachrichten/mitglied-'+encodeURIComponent('Max Muster')

  // Leeres Gespräch, Eingabetaste und Umschalt + Eingabe
  await oeffnen(a,max)
  await a.getByText('Noch keine Nachrichten').waitFor()
  await foto(a,'08-leeres-gespraech')
  assert.equal(await a.locator('#direktnachricht [type=submit]').isDisabled(),true)
  await feld(a).press('Enter')
  assert.equal(await feld(a).inputValue(),'','Eine leere Nachricht erzeugt keine Zeile')
  await feld(a).fill('Passt dir Donnerstag um 18 Uhr?')
  await feld(a).press('Shift+Enter')
  await feld(a).pressSequentially('Ich bringe den Entwurf mit.')
  assert.match(await a.locator('#direktnachricht textarea').inputValue(),/Uhr\?\nIch/)
  assert.equal(await a.locator('.nachricht').count(),0)
  await feld(a).press('Enter')
  await a.locator('.nachricht.eigen .zustellung.gesendet').waitFor()
  assert.equal(await a.locator('#direktnachricht textarea').inputValue(),'')

  // Gelesen erst, wenn die andere Person das Gespräch öffnet
  await oeffnen(b,kim)
  await a.locator('.nachricht.eigen .zustellung.gelesen').waitFor()

  // Schreibanzeige erscheint und endet mit dem Absenden
  await feld(b).pressSequentially('Donnerstag passt gut')
  await a.getByText('Max Muster schreibt').waitFor()
  assert.equal(await b.locator('.tippzeile').innerText(),'','Die eigene Eingabe bleibt unerwähnt')
  await foto(a,'03-schreibanzeige')
  await feld(b).press('Enter')
  await nachricht(a,'Donnerstag passt gut').waitFor()
  await a.waitForFunction(()=>!document.querySelector('.tippzeile').textContent)
  // Eine liegen gelassene Eingabe verfällt von selbst.
  await feld(b).pressSequentially('Moment')
  await a.getByText('Max Muster schreibt').waitFor()
  await a.waitForFunction(()=>!document.querySelector('.tippzeile').textContent,null,{timeout:9000})
  await feld(b).fill('')

  // Antworten: Vorschau, Escape, Bezug und Sprung zum Original
  await nachricht(b,'Passt dir Donnerstag').hover()
  await nachricht(b,'Passt dir Donnerstag').getByTitle('Antworten').click()
  await b.locator('.antwortziel').getByText('Antwort an Kim Beispiel').waitFor()
  assert.equal(await feld(b).evaluate(e=>e===document.activeElement),true)
  await feld(b).press('Escape')
  assert.equal(await b.locator('.antwortziel .zitat').count(),0)
  await nachricht(b,'Passt dir Donnerstag').getByTitle('Antworten').click()
  await feld(b).fill('Super, dann lese ich ihn vorher.')
  await foto(b,'01-antwort-im-schreibfeld')
  await feld(b).press('Enter')
  await b.locator('.antwortziel .zitat').waitFor({state:'detached'})
  await nachricht(a,'Super, dann lese ich').locator('.chatbezug').click()
  assert.equal(await a.evaluate(()=>document.querySelector('.mailziel').textContent.includes('Passt dir Donnerstag') && document.activeElement.matches('.mailziel')),true)
  await foto(a,'02-antwort-und-original')
  await b.reload()
  await nachricht(b,'Super, dann lese ich').locator('.chatbezug').waitFor()

  // Reaktionen: Auswahl mit Tastatur, Anzeige bei der anderen Person, Zurücknehmen
  await reagieren(a,'Super, dann lese ich','Daumen hoch')
  const chip=p=>nachricht(p,'Super, dann lese ich').locator('.reaktionschips button')
  await chip(b).waitFor()
  assert.equal(await chip(b).getAttribute('aria-pressed'),'false')
  await chip(b).click()
  await a.waitForFunction(()=>document.querySelector('.reaktionschips button')?.textContent.includes('2'))
  assert.equal(await chip(a).getAttribute('aria-pressed'),'true')
  await b.mouse.move(5,5)
  await chip(b).hover()
  await b.locator('#reaktionspersonen').getByText('Kim Beispiel').waitFor()
  await foto(b,'04-reaktionen-mit-namen')
  await chip(b).click()
  await a.waitForFunction(()=>document.querySelector('.reaktionschips button')?.textContent.trim().endsWith('1'))
  await nachricht(b,'Donnerstag passt gut').getByTitle('Reagieren').focus()
  await b.keyboard.press('Enter')
  await b.getByRole('menuitemcheckbox',{name:'Daumen hoch'}).waitFor()
  await foto(b,'05-reaktionsauswahl')
  await b.keyboard.press('ArrowRight')
  await b.keyboard.press('Enter')
  await nachricht(a,'Donnerstag passt gut').getByRole('button',{name:/Herz von Max Muster/}).waitFor()
  await b.reload()
  await nachricht(b,'Donnerstag passt gut').getByRole('button',{name:/Herz von Du/}).waitFor()

  // Aktionen: Kopieren, Details, Melden bleibt erreichbar
  await nachricht(a,'Donnerstag passt gut').hover()
  await nachricht(a,'Donnerstag passt gut').getByTitle('Weitere Aktionen').click()
  await a.getByRole('menuitem',{name:/melden/i}).waitFor()
  await foto(a,'06-weitere-aktionen')
  await a.getByRole('menuitem',{name:'Text kopieren'}).click()
  await a.waitForFunction(()=>document.querySelector('#meldung').textContent==='Text kopiert.')
  assert.equal(await a.evaluate(()=>navigator.clipboard.readText()),'Donnerstag passt gut')
  await nachricht(a,'Passt dir Donnerstag').hover()
  await nachricht(a,'Passt dir Donnerstag').getByTitle('Weitere Aktionen').click()
  await a.getByRole('menuitem',{name:'Details anzeigen'}).click()
  await a.locator('.nachrichtendetails').getByText('Gelesen',{exact:true}).waitFor()
  await foto(a,'07-details')
  await a.keyboard.press('Escape')
  await a.locator('.nachrichtendetails').waitFor({state:'detached'})

  // Ein Entwurf, der Cursor und das offene Menü überstehen eine eintreffende Nachricht.
  await feld(a).fill('Mein Entwurf')
  await feld(a).evaluate(e=>{ e.setSelectionRange(4,4); window.pruefFeld=e })
  await nachricht(a,'Super, dann lese ich').hover()
  await nachricht(a,'Super, dann lese ich').getByTitle('Weitere Aktionen').click()
  await schreiben(b,'Noch eine Frage zum Raum.')
  await nachricht(a,'Noch eine Frage zum Raum.').waitFor()
  assert.equal(await a.locator('#chatmenue').isVisible(),true)
  await a.keyboard.press('Escape')
  assert.deepEqual(await a.evaluate(()=>{ const e=document.querySelector('#direktnachricht textarea'); return [e===window.pruefFeld,e.value,e.selectionStart] }),[true,'Mein Entwurf',4])
  await feld(a).fill('')

  // Fehler beim Senden, Hinweis an der Nachricht und erneuter Versuch
  a.erlaubt=()=>true
  await a.route('**/api/stand',r=>r.request().method()==='PUT'?r.abort():r.continue())
  await feld(a).fill('Ich reserviere den Raum.')
  await feld(a).press('Enter')
  await a.locator('.zustellung.fehler').waitFor()
  assert.equal(await nachricht(a,'Ich reserviere').getByTitle('Antworten').isVisible(),false)
  await foto(a,'09-nicht-gesendet')
  await a.unroute('**/api/stand')
  await a.getByRole('button',{name:'Erneut senden'}).click()
  await nachricht(b,'Ich reserviere den Raum.').waitFor()
  assert.equal(await b.locator('.nachricht').filter({hasText:'Ich reserviere'}).count(),1,'Der zweite Versuch erzeugt keine Kopie')
  await a.locator('.zustellung.fehler').waitFor({state:'detached'})

  // Offline und zurück
  await a.context().setOffline(true)
  await a.locator('.chatstatus').getByText('Du bist offline').waitFor()
  await foto(a,'10-offline')
  await a.context().setOffline(false)
  await a.locator('.chatstatus').waitFor({state:'hidden'})

  // Bricht die wartende Anfrage ab, verschwindet der Hinweis sofort nach der Rückkehr. Der
  // Server darf den Browser dann nicht warten lassen, nur weil sich im Gespräch nichts geändert hat.
  await a.route('**/api/chat?*',r=>new URL(r.request().url()).searchParams.get('kennt')?r.abort():r.continue())
  await a.reload()
  await a.locator('.chatstatus').getByText('Verbindung unterbrochen').waitFor()
  await a.unroute('**/api/chat?*')
  await a.locator('.chatstatus').getByRole('button',{name:'Jetzt versuchen'}).click()
  await a.locator('.chatstatus').waitFor({state:'hidden'})
  delete a.erlaubt

  // Gruppe mit Vorgeschichte: Tagesmarken, Leselinie, Gruppierung, lange Nachricht, Sprung ans Ende
  const {rows}=await u.pool.query('SELECT id,name FROM mitte.konto')
  const konten=Object.fromEntries(rows.map(k=>[k.name,k.id]))
  const mittag=tage=>{ const d=new Date(); d.setDate(d.getDate()-tage); d.setHours(12,0,0,0); return d.getTime() }
  const heute=Date.now()-40*60000,runde=(von,text,zeit)=>[von,['Kim Beispiel','Max Muster','Lea Probe'].filter(n=>n!==von),text,zeit]
  const lang='Hier ist mein Vorschlag für den Ablauf.\n\nZuerst sammeln wir offene Fragen. [@Kim Beispiel](/os/mitglieder/'+konten['Kim Beispiel']+') stellt danach den Entwurf vor.\n\n'+
    Array.from({length:7},(_,i)=>'Punkt '+(i+1)+': Wir besprechen, was klar ist, was fehlt und wer den nächsten Schritt übernimmt. Danach halten wir das Ergebnis fest.').join('\n\n')
  const ids=await vorgeschichte(konten,[
    runde('Kim Beispiel','Willkommen in der Runde für den ersten Besuch.',mittag(1)),
    runde('Max Muster','Schön, dass es klappt!',mittag(1)+60000),
    runde('Max Muster','Ich kümmere mich um den Raum.',mittag(1)+90000),
    ...Array.from({length:9},(_,i)=>runde(i%3?'Lea Probe':'Kim Beispiel','Notiz '+(i+1)+' von gestern',mittag(1)+(5+i)*60000)),
    runde('Lea Probe',lang,heute),
    runde('Lea Probe','Was meint ihr?',heute+60000)
  ])
  const gruppe='nachrichten/gruppe-'+ids[0]
  await oeffnen(a,gruppe)
  await a.locator('.leselinie').waitFor()
  assert.deepEqual(await a.locator('.tagesmarke').allInnerTexts(),['Gestern','Heute'])
  const zweite=nachricht(a,'Ich kümmere mich um den Raum.')
  assert.equal(await zweite.evaluate(e=>e.classList.contains('erste')),false)
  assert.equal(await zweite.locator('.nachrichtenkopf').isVisible(),false)
  await a.locator('#nachrichtenverlauf').evaluate(v=>{ v.scrollTop=120 })
  await a.locator('.nach-unten').waitFor()
  await a.waitForFunction(()=>document.querySelector('.tagesmarke').getBoundingClientRect().top-document.querySelector('#nachrichtenverlauf').getBoundingClientRect().top<14)
  await oeffnen(b,gruppe)
  await schreiben(b,'Ich bin dabei!')
  await a.locator('.nach-unten.mit-neuen').getByText(/neue Nachricht/).waitFor()
  assert.ok(await a.locator('#nachrichtenverlauf').evaluate(v=>v.scrollTop)<200,'Die Leseposition bleibt erhalten')
  await foto(a,'11-verlauf-mit-neuen-nachrichten')
  await a.locator('.nach-unten').click()
  await a.locator('.nach-unten').waitFor({state:'hidden'})
  await a.waitForFunction(()=>gemeinsam.gespraeche().every(g=>!g.neu.length))
  const langeNachricht=a.locator('.nachricht:has(.mehrtext)')
  await langeNachricht.scrollIntoViewIfNeeded()
  const hoehe=()=>langeNachricht.locator('.nachrichtentext').evaluate(e=>e.offsetHeight)
  const kurz=await hoehe()
  assert.ok(kurz<=220)
  await foto(a,'12-gruppe-mit-langer-nachricht')
  await langeNachricht.getByRole('button',{name:'Mehr anzeigen'}).click()
  assert.ok(await hoehe()>kurz*1.5)
  assert.ok(await langeNachricht.locator('p').count()>=9,'Absätze bleiben erhalten')
  assert.equal(await langeNachricht.locator('.erwaehnung.dich').innerText(),'@Kim Beispiel')

  // Erwähnung mit Tastatur: Pfeile und Eingabe wählen aus, erst danach wird gesendet.
  await oeffnen(c,gruppe)
  const vorher=await c.locator('.nachricht').count()
  await feld(c).pressSequentially('Danke @')
  await c.locator('#verweissuche').waitFor()
  await c.keyboard.press('ArrowDown')
  await foto(c,'13-erwaehnung-auswaehlen')
  await c.keyboard.press('ArrowUp')
  await c.keyboard.type('Max')
  await c.keyboard.press('Enter')
  await c.locator('#verweissuche').waitFor({state:'detached'})
  assert.equal(await c.locator('.nachricht').count(),vorher)
  await c.keyboard.type('für den Raum!')
  await c.keyboard.press('Enter')
  await b.locator('.erwaehnung.dich').last().waitFor()
  await b.waitForFunction(()=>[...document.querySelectorAll('.erwaehnung.dich')].at(-1).textContent==='@Max Muster')
  // In Gruppen verrät der Status nicht, wer gelesen hat.
  await c.locator('.nachricht.eigen.letzte .zustellung.gesendet').last().waitFor()

  // Anhang im bestehenden Schreibfeld
  const png=Buffer.from(await c.evaluate(()=>{ const l=document.createElement('canvas'); l.width=360; l.height=180; const s=l.getContext('2d'); s.fillStyle='#dbe7dd'; s.fillRect(0,0,360,180); s.fillStyle='#216850'; s.font='22px sans-serif'; s.fillText('Raumplan (Beispiel)',70,96); return l.toDataURL('image/png').split(',')[1] }),'base64')
  await c.locator('#direktnachricht input[type=file]').setInputFiles({name:'Raumplan.png',mimeType:'image/png',buffer:png})
  await c.locator('#direktnachricht .schreibmedium img').waitFor()
  await feld(c).press('Enter')
  await b.locator('.nachricht img:not(.person)').waitFor()
  await reagieren(b,'für den Raum!','Danke')
  await c.locator('.reaktionschips button').waitFor()
  await b.waitForTimeout(400)
  await foto(b,'14-gruppe-mit-anhang-und-reaktion')

  // Schmale Ansicht mit Touch: Aktionen immer sichtbar, Eingabetaste beginnt eine neue Zeile
  const d=await anmelden('Max Muster',{uebernehmen:b.mail,fenster:{viewport:{width:390,height:800},hasTouch:true,isMobile:true}})
  await oeffnen(d,gruppe)
  assert.equal(await d.locator('main').evaluate(e=>e.scrollWidth<=e.clientWidth),true)
  assert.equal(await d.locator('.nachrichtenleiste').last().evaluate(e=>getComputedStyle(e).opacity),'1')
  const anzahl=await d.locator('.nachricht').count()
  await feld(d).fill('Unterwegs')
  await feld(d).press('Enter')
  assert.equal(await d.locator('.nachricht').count(),anzahl)
  await feld(d).fill('')
  await foto(d,'15-mobil')

  // Entzogener Zugriff
  await d.route('**/api/chat?*',r=>r.fulfill({status:404}))
  d.erlaubt=r=>r.url().includes('/api/chat')
  await d.reload()
  await d.locator('.chatstatus').getByText('keinen Zugriff').waitFor()
  await foto(d,'16-kein-zugriff')
  assert.deepEqual(fehler,[])
  console.log('Chat mit Antworten, Reaktionen, Schreibanzeige, Erwähnungen, Verlauf, Fehlern und Touch geprüft.')
} finally {
  if (fehler.length) console.log(fehler)
  await browser.close()
  for (const schliessen of ende.reverse()) await schliessen()
}
