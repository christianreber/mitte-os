import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {chromium} from 'playwright-core'
import {testEnvironment} from './test-environment.mjs'
import {onSignIn,revision} from '../apps/staging/participation.mjs'
import {receiver} from '../apps/staging/inbox.mjs'

const end=[],key=randomUUID()
const u=await testEnvironment({after:fn=>end.push(fn)},4355,false,false,'127.0.0.1',key)
const {ort: place,post: mails,pool}=u
const browser=await chromium.launch({channel:'chrome'})
const error=[]
async function page(width) {
  const p=await browser.newPage({viewport:{width:width,height:850}})
  p.setDefaultTimeout(4500)
  p.on('pageerror',e=>error.push(e.message))
  return p
}
try {
  const uid=randomUUID(),pw=randomUUID()
  const {rows:[admin]}=await pool.query("INSERT INTO mitte.konto(uid,mail,name,verwaltung,teilnahme) VALUES($1,'kim@example.org','Kim',true,$2) RETURNING id",[uid,onSignIn({meinungen:revision})])
  u.konten.set(uid,pw)
  u.faktoren.add(uid)
  const p=await page(375),a=await page(1100)
  // The notice below the application link needs as much space on phone and desktop as the text above it.
  for (const width of [1100,375]) {
    await p.setViewportSize({width,height:850})
    await p.goto(place+'/registrieren')
    const button=p.getByRole('link',{name:/Jetzt bewerben/})
    const [top,bottom]=await button.evaluate(el=>{
      const r=el.getBoundingClientRect()
      return [r.top-el.previousElementSibling.getBoundingClientRect().bottom,el.nextElementSibling.getBoundingClientRect().top-r.bottom]
    })
    assert(top>=16 && Math.abs(top-bottom)<1)
  }
  await p.getByRole('link',{name:/Jetzt bewerben/}).press('Enter')
  await p.waitForURL(place+'/api/bewerben')
  const mail='test@example.org'
  await p.fill('#mail',mail)
  await p.click('#bewerben .weiter')
  await p.waitForSelector('#code:visible')
  const code=mails.at(-1).text.match(/\d{6}/)[0]
  assert(await p.locator('#mail').evaluate(f=>f.readOnly))
  assert(await p.locator('#foto').isHidden())
  await p.fill('#code',code==='000000'?'111111':'000000')
  await p.getByText('Der Code stimmt nicht',{exact:false}).waitFor()
  assert(await p.locator('#foto').isHidden())
  await p.fill('#code',code)
  await p.getByText('Deine Adresse ist bestätigt',{exact:false}).waitFor()
  await p.fill('#name','Testperson')
  await p.fill('#inhalt','Ich möchte Workshops organisieren.')
  await p.click('summary')
  await p.fill('#x','@beispiel')
  await p.fill('#linkedin','https://www.linkedin.com/in/beispiel')
  await p.setInputFiles('#foto','apps/web/media/favicon.png')
  assert(await p.evaluate(()=>document.body.scrollWidth<=innerWidth))
  await p.click('#bewerben .weiter')
  await p.getByText('Danke für deine Bewerbung',{exact:false}).waitFor()
  assert.equal((await pool.query('SELECT 1 FROM mitte.konto WHERE mail=$1',[mail])).rowCount,0)
  await a.goto(place+'/anmelden')
  await a.fill('#username','kim@example.org')
  await a.fill('#current-password',pw)
  await a.click('#anmeldung button[type=submit]')
  await a.fill('[name=code]','123456')
  await a.click('form button.weiter[type=submit]')
  await a.waitForURL(place+'/os/')
  await a.goto(place+'/os/konto/sicherheit')
  await a.click('[data-weg=codes]')
  await a.fill('#nachweis [name=password]',pw)
  await a.fill('#nachweis [name=code]','123456')
  await a.click('#nachweis button.primaer')
  assert.equal((await a.innerText('#nachweis pre')).split('\n').length,8)
  await a.click('#nachweis button.primaer')
  await a.goto(place+'/os/mitglieder/bewerbungen/1')
  await a.waitForSelector('.bewerbungsfoto')
  assert(await a.locator('.bewerbungsfoto').evaluate(e=>e.naturalWidth>0))
  assert.equal(await a.locator('.profilangaben a').count(),2)
  await a.click('[value=pruefung]')
  await a.fill('[name=nachricht]','Kannst du am Freitag?')
  const before=mails.length
  const [v]=await Promise.all([a.waitForEvent('popup'),a.click('#briefvorschau')])
  await v.getByText('Kannst du am Freitag?').first().waitFor()
  await v.close()
  assert.equal(mails.length,before)
  const [r]=await Promise.all([a.waitForRequest(r=>r.method()==='PUT'&&r.url().endsWith('/api/bewerbungen')),a.click('[value=senden]')])
  await a.getByText('Kannst du am Freitag?').first().waitFor()
  const again=await a.request.put(place+'/api/bewerbungen',{data:r.postDataJSON(),headers:{Origin:place,'X-Mitte-Profil':String(admin.id)}})
  assert(again.ok())
  assert.equal(mails.length,before+1)
  const letter=mails.at(-1)
  assert.equal(letter.mail,mail)
  const link=letter.text.match(/http\S+\/antwort#[a-f0-9]+/)[0]
  await p.goto(link)
  await p.fill('#text','Ja, ab 17 Uhr.')
  await p.click('#bewerben .weiter')
  await p.getByText('Danke! Deine Antwort',{exact:false}).waitFor()
  console.log('Bewerbung, Foto, Links, Wiederherstellungscodes, Vorschau, einmaliger Versand und Antwortlink geprüft.')
  const pass={status:'PASS'}
  const ses={mail:{messageId:randomUUID()},receipt:{recipients:[letter.optionen.antwort],dmarcVerdict:pass,dkimVerdict:pass,spamVerdict:pass,virusVerdict:pass}}
  const raw=Buffer.from('From: Test <'+mail+'>\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nOder am Samstag.\r\n> Ursprüngliche Nachricht')
  const deliver=async data=>(await p.request.post(place+'/api/bewerben/post',{headers:{Origin:place},data})).status()
  assert.equal(await receiver({...ses,receipt:{...ses.receipt,dmarcVerdict:{status:'FAIL'}}},raw,key),undefined)
  const dispatch=await receiver(ses,raw,key)
  assert.equal(await deliver({...dispatch,daten:dispatch.daten+' '}),403)
  assert.equal(await deliver(await receiver(ses,Buffer.from(raw.toString().replace(mail,'anders@example.org')),key)),403)
  assert.equal(await deliver(dispatch),204)
  assert.equal(await deliver(dispatch),204)
  await a.click('#verlauf-aktualisieren')
  await a.getByText('Ja, ab 17 Uhr.').waitFor()
  await a.getByText('Oder am Samstag.',{exact:true}).waitFor()
  assert.equal(await a.locator('.bewerbungsverlauf li').count(),5)
  await a.selectOption('select[name=art]','absage')
  await a.fill('[name=nachricht]','Vielen Dank. Dieses Mal klappt es leider nicht.')
  const number=mails.length
  await a.fill('[name=notiz]','Nur intern')
  await a.getByRole('button',{name:'Absage senden'}).click()
  await a.getByText('Bitte sichere oder entferne',{exact:false}).waitFor()
  assert.equal(mails.length,number)
  await a.fill('[name=notiz]','')
  await a.getByRole('button',{name:'Absage senden'}).click()
  await a.getByText('Die Absage wurde per E-Mail verschickt.').waitFor()
  assert.equal(mails.length,number+1)
  assert(!mails.at(-1).html.includes('Nur intern'))
  assert.equal((await pool.query('SELECT 1 FROM mitte.konto WHERE mail=$1',[mail])).rowCount,0)
  await pool.query("UPDATE mitte.antwortweg SET bis=now()-interval '1 minute'")
  assert.equal(await deliver(dispatch),404)
  assert.deepEqual(error,[])
  console.log('Antwort per Mail, Absender, Signatur, doppelte Zustellung und abgelaufene Links geprüft.')
} finally {
  await browser.close()
  for (const fn of end.reverse()) await fn()
}
