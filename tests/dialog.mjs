import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {chromium} from 'playwright-core'
import {pruefumgebung} from './pruefumgebung.mjs'
import {empfang} from '../apps/staging/posteingang.mjs'

const ende=[],schluessel=randomUUID()
const u=await pruefumgebung({after:fn=>ende.push(fn)},4355,false,false,'127.0.0.1',schluessel)
const {ort,post,pool}=u
const browser=await chromium.launch({channel:'chrome'})
const fehler=[]
async function seite(breite) {
  const p=await browser.newPage({viewport:{width:breite,height:850}})
  p.setDefaultTimeout(4500)
  p.on('pageerror',e=>fehler.push(e.message))
  return p
}
try {
  const uid=randomUUID(),pw=randomUUID()
  const {rows:[admin]}=await pool.query("INSERT INTO mitte.konto(uid,mail,name,verwaltung) VALUES($1,'kim@example.org','Kim',true) RETURNING id",[uid])
  u.konten.set(uid,pw)
  u.faktoren.add(uid)
  const p=await seite(375),a=await seite(1100)
  // Der Hinweis unter dem Bewerbungslink braucht auf Handy und Desktop ebenso viel Platz wie der Text darüber.
  for (const width of [1100,375]) {
    await p.setViewportSize({width,height:850})
    await p.goto(ort+'/registrieren')
    const knopf=p.getByRole('link',{name:/Jetzt bewerben/})
    const [oben,unten]=await knopf.evaluate(el=>{
      const r=el.getBoundingClientRect()
      return [r.top-el.previousElementSibling.getBoundingClientRect().bottom,el.nextElementSibling.getBoundingClientRect().top-r.bottom]
    })
    assert(oben>=16 && Math.abs(oben-unten)<1)
  }
  await p.getByRole('link',{name:/Jetzt bewerben/}).press('Enter')
  await p.waitForURL(ort+'/api/bewerben')
  const mail='test@example.org'
  await p.fill('#mail',mail)
  await p.click('#bewerben .weiter')
  await p.waitForSelector('#code:visible')
  const code=post.at(-1).text.match(/\d{6}/)[0]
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
  await p.setInputFiles('#foto','apps/web/medien/favicon.png')
  assert(await p.evaluate(()=>document.body.scrollWidth<=innerWidth))
  await p.click('#bewerben .weiter')
  await p.getByText('Danke für deine Bewerbung',{exact:false}).waitFor()
  assert.equal((await pool.query('SELECT 1 FROM mitte.konto WHERE mail=$1',[mail])).rowCount,0)
  await a.goto(ort+'/anmelden')
  await a.fill('#username','kim@example.org')
  await a.fill('#current-password',pw)
  await a.click('#anmeldung button[type=submit]')
  await a.fill('[name=code]','123456')
  await a.click('form button.weiter[type=submit]')
  await a.waitForURL(ort+'/os/')
  await a.goto(ort+'/os/konto/sicherheit')
  await a.click('[data-weg=codes]')
  await a.fill('#nachweis [name=password]',pw)
  await a.fill('#nachweis [name=code]','123456')
  await a.click('#nachweis button.primaer')
  assert.equal((await a.innerText('#nachweis pre')).split('\n').length,8)
  await a.click('#nachweis button.primaer')
  await a.goto(ort+'/os/mitglieder/bewerbungen/1')
  await a.waitForSelector('.bewerbungsfoto')
  assert(await a.locator('.bewerbungsfoto').evaluate(e=>e.naturalWidth>0))
  assert.equal(await a.locator('.profilangaben a').count(),2)
  await a.click('[value=pruefung]')
  await a.fill('[name=nachricht]','Kannst du am Freitag?')
  const vorher=post.length
  const [v]=await Promise.all([a.waitForEvent('popup'),a.click('#briefvorschau')])
  await v.getByText('Kannst du am Freitag?').first().waitFor()
  await v.close()
  assert.equal(post.length,vorher)
  const [r]=await Promise.all([a.waitForRequest(r=>r.method()==='PUT'&&r.url().endsWith('/api/bewerbungen')),a.click('[value=senden]')])
  await a.getByText('Kannst du am Freitag?').first().waitFor()
  const wieder=await a.request.put(ort+'/api/bewerbungen',{data:r.postDataJSON(),headers:{Origin:ort,'X-Mitte-Profil':String(admin.id)}})
  assert(wieder.ok())
  assert.equal(post.length,vorher+1)
  const brief=post.at(-1)
  assert.equal(brief.mail,mail)
  const link=brief.text.match(/http\S+\/antwort#[a-f0-9]+/)[0]
  await p.goto(link)
  await p.fill('#text','Ja, ab 17 Uhr.')
  await p.click('#bewerben .weiter')
  await p.getByText('Danke! Deine Antwort',{exact:false}).waitFor()
  console.log('Bewerbung, Foto, Links, Wiederherstellungscodes, Vorschau, einmaliger Versand und Antwortlink geprüft.')
  const pass={status:'PASS'}
  const ses={mail:{messageId:randomUUID()},receipt:{recipients:[brief.optionen.antwort],dmarcVerdict:pass,dkimVerdict:pass,spamVerdict:pass,virusVerdict:pass}}
  const roh=Buffer.from('From: Test <'+mail+'>\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nOder am Samstag.\r\n> Ursprüngliche Nachricht')
  const zustellen=async data=>(await p.request.post(ort+'/api/bewerben/post',{headers:{Origin:ort},data})).status()
  assert.equal(await empfang({...ses,receipt:{...ses.receipt,dmarcVerdict:{status:'FAIL'}}},roh,schluessel),undefined)
  const sendung=await empfang(ses,roh,schluessel)
  assert.equal(await zustellen({...sendung,daten:sendung.daten+' '}),403)
  assert.equal(await zustellen(await empfang(ses,Buffer.from(roh.toString().replace(mail,'anders@example.org')),schluessel)),403)
  assert.equal(await zustellen(sendung),204)
  assert.equal(await zustellen(sendung),204)
  await a.click('#verlauf-aktualisieren')
  await a.getByText('Ja, ab 17 Uhr.').waitFor()
  await a.getByText('Oder am Samstag.',{exact:true}).waitFor()
  assert.equal(await a.locator('.bewerbungsverlauf li').count(),5)
  await a.selectOption('select[name=art]','absage')
  await a.fill('[name=nachricht]','Vielen Dank. Dieses Mal klappt es leider nicht.')
  const zahl=post.length
  await a.fill('[name=notiz]','Nur intern')
  await a.getByRole('button',{name:'Absage senden'}).click()
  await a.getByText('Bitte sichere oder entferne',{exact:false}).waitFor()
  assert.equal(post.length,zahl)
  await a.fill('[name=notiz]','')
  await a.getByRole('button',{name:'Absage senden'}).click()
  await a.getByText('Die Absage wurde per E-Mail verschickt.').waitFor()
  assert.equal(post.length,zahl+1)
  assert(!post.at(-1).html.includes('Nur intern'))
  assert.equal((await pool.query('SELECT 1 FROM mitte.konto WHERE mail=$1',[mail])).rowCount,0)
  await pool.query("UPDATE mitte.antwortweg SET bis=now()-interval '1 minute'")
  assert.equal(await zustellen(sendung),404)
  assert.deepEqual(fehler,[])
  console.log('Antwort per Mail, Absender, Signatur, doppelte Zustellung und abgelaufene Links geprüft.')
} finally {
  await browser.close()
  for (const fn of ende.reverse()) await fn()
}
