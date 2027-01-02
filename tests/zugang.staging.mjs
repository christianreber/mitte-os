import { meldeschutzBereit } from '../apps/staging/dienst.mjs'
import { registrierung } from './profil.mjs'
import { beispielPdf } from './pdf.mjs'
import sharp from 'sharp'
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { setTimeout as warten } from 'node:timers/promises'
import { pruefumgebung } from './pruefumgebung.mjs'
import { beiAnmeldung, fassung } from '../apps/staging/teilnahme.mjs'
import { postausgang } from '../apps/staging/postausgang.mjs'

const passwort=randomUUID()
const mail='kim@example.org'
const zweite='kai@example.org'
const dritte='lea@example.org'

test('Ohne Supabase-Schlüssel bleiben Anmeldung, Daten und Postausgang gesperrt',async t=>{
  const {browser,post}=await pruefumgebung(t,0,true)
  const b=browser()
  assert.equal(await (await b('/gesundheit')).text(),'Einrichtung läuft')
  assert.equal((await b('/api/stand')).status,503)
  assert.equal((await b('/einladung',{mail})).status,503)
  assert.equal(post.length,0)
})

test('Die Bewerbung löst auch für schon freigegebene Adressen keine Registrierung aus',async t=>{
  const {browser,post,pool}=await pruefumgebung(t)
  const gast=browser()
  await pool.query('INSERT INTO mitte.konto(mail,verwaltung) VALUES($1,true)',[mail])
  const antwort=await gast('/registrieren?weiter=/os/')
  assert.equal(antwort.status,200)
  const seite=await antwort.text()
  assert.match(seite,/internen Testphase/)
  assert.match(seite,/mailto:christian@mitte\.de/)
  assert.doesNotMatch(seite,/<form|<input|href="\/einladung"/)
  for (const weg of ['/registrieren','/registrieren/','/registrieren/abschliessen']) {
    assert.equal((await gast(weg,{mail})).status,403)
  }
  assert.equal((await gast('/registrieren/abschliessen')).status,403)
  assert.equal(post.length,0)
  assert.equal((await pool.query('SELECT * FROM mitte.einmal')).rowCount,0)
})

async function starten(t) {
  const u=await pruefumgebung(t)
  await u.pool.query('INSERT INTO mitte.konto(mail,verwaltung) VALUES($1,true)',[mail])
  const anmelden=async (b,mail,name)=>{
    const r=await b('/einladung',{mail})
    assert.equal(r.status,200)
    const code=u.post.at(-1).text.match(/\d{6}/)[0]
    assert.equal((await b('/einladung',{mail,code})).headers.get('location'),'/einladung/abschliessen')
    assert.equal((await b('/einladung/abschliessen',{mail,name,passwort})).headers.get('location'),'/zweiter-faktor')
    assert.equal((await b('/api/stand')).status,401)
    const ok=await b('/zweiter-faktor',{code:'123456'})
    assert.equal(ok.headers.get('location'),'/os/')
  }
  const a=u.browser(),b=u.browser(),c=u.browser()
  await anmelden(a,mail,'Kim')
  for (const [adresse,name,browser] of [[zweite,'Kai',b],[dritte,'Lea',c]]) {
    assert.equal((await a('/verwaltung',{aktion:'einladen',mail:adresse})).status,303)
    await anmelden(browser,adresse,name)
  }
  u.post.length=0
  return {...u,a,b,c}
}
test('Für einen Beitrag ohne Fotofreigabe genügt die Initiale aus dem öffentlichen Namen',async t=>{
  const {browser,speicher}=await starten(t)
  const gast=browser()
  const abruf=t.mock.method(speicher,'lesen')
  const bild=await gast('/updates/mitwirkende/arthurliebhardt.webp')
  assert.equal(bild.status,200)
  const daten=sharp(Buffer.from(await bild.arrayBuffer()))
  const {format,width,height}=await daten.metadata()
  assert.deepEqual([format,width,height],['webp',96,96])
  assert.ok((await daten.stats()).channels.some(k=>k.stdev>10))
  assert.equal(abruf.mock.callCount(),0)
})

test('Nur verknüpfte Mitwirkende mit öffentlichem Beitrag haben ein aktuelles kleines Porträt',async t=>{
  const {a,browser,pool,speicher}=await starten(t)
  const gast=browser()
  const daten=await (await gast('/updates/stand.json')).json()
  const kennung=Object.keys(daten.namen)[0].toLowerCase()
  const weg='/updates/mitwirkende/'+kennung+'.webp'
  const vorher=(await lesen(a)).daten.konten[0]
  assert.equal((await gast(weg)).status,404)
  assert.equal((await gast('/api/bilder/'+vorher.foto)).status,401)
  assert.equal((await gast(weg,{})).status,405)
  await pool.query("UPDATE mitte.konto SET beitragskonto='nur-intern' WHERE id=2")
  assert.equal((await gast('/updates/mitwirkende/nur-intern.webp')).status,404)
  await pool.query('UPDATE mitte.konto SET beitragskonto=$1 WHERE id=1',[kennung])
  await assert.rejects(pool.query('UPDATE mitte.konto SET beitragskonto=$1 WHERE id=2',[kennung]),{code:'23505'})
  const abruf=t.mock.method(speicher,'lesen')
  const bild=async besuch=>{
    const r=await besuch(weg)
    assert.equal(r.status,200)
    assert.equal(r.headers.get('content-type'),'image/webp')
    assert.equal(r.headers.has('set-cookie'),false)
    return Buffer.from(await r.arrayBuffer())
  }
  const [alt,zweit]=await Promise.all([bild(gast),bild(a)])
  assert.deepEqual(alt,zweit)
  assert.equal(abruf.mock.callCount(),1)
  const meta=await sharp(alt).metadata()
  assert.deepEqual([meta.width,meta.height,meta.format,meta.exif],[96,96,'webp',undefined])
  const neu=await sharp({create:{width:128,height:128,channels:3,background:'red'}}).png().toBuffer()
  const formular=registrierung({ort:null,altesFoto:vorher.foto,foto:new Blob([neu],{type:'image/png'})})
  assert.equal((await a('/api/profil',formular,1)).status,200)
  assert.notDeepEqual(await bild(gast),alt)
  assert.equal(abruf.mock.callCount(),2)
  await pool.query("UPDATE mitte.konto SET name='Neuer Name' WHERE id=1")
  assert.equal((await gast(weg)).status,200)
  await pool.query('UPDATE mitte.konto SET aktiv=false WHERE id=1')
  assert.equal((await gast(weg)).status,404)
  await pool.query('UPDATE mitte.konto SET aktiv=true,beitragskonto=NULL WHERE id=1')
  assert.equal((await gast(weg)).status,404)
})

test('Nur ein aktiver Arbeitsbereich verlängert die eigene gültige Sitzung auf 31 Tage',async t=>{
  const {a,b,pool,browser}=await starten(t)
  const rest=async()=>Number((await pool.query('SELECT extract(epoch FROM bis-now()) AS rest FROM mitte.sitzung WHERE konto=1')).rows[0]?.rest)
  const monat=31*24*60*60
  assert.ok(Math.abs(await rest()-monat)<30)
  await pool.query("UPDATE mitte.sitzung SET bis=now()+interval '10 minutes' WHERE konto=1")
  for (const weg of ['/','/api/sitzung','/api/stand','/api/stand?seit=1','/os/speicher.js']) {
    assert.equal((await a(weg)).headers.has('set-cookie'),false)
  }
  assert.equal((await a('/api/sitzung',{},1,'https://example.org')).status,403)
  assert.equal((await a('/api/sitzung',{},2)).status,401)
  assert.equal((await browser()('/api/sitzung',{},1)).status,401)
  assert.ok(await rest()<=600)
  const neu=await a('/api/sitzung',{},1)
  assert.equal(neu.status,204)
  assert.match(neu.headers.get('set-cookie'),/^mitte-sitzung=[a-f0-9]{64}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=2678400$/)
  assert.ok(Math.abs(await rest()-monat)<30)
  await pool.query("UPDATE mitte.sitzung SET bis=now()-interval '1 second' WHERE konto=1")
  const abgelaufen=await a('/api/sitzung',{},1)
  assert.equal(abgelaufen.status,401)
  assert.equal(abgelaufen.headers.has('set-cookie'),false)
  assert.ok(await rest()<0)
  assert.equal((await a('/api/stand')).status,401)
  await pool.query('UPDATE mitte.konto SET aktiv=false WHERE id=2')
  assert.equal((await b('/api/sitzung',{},2)).status,401)
})

test('Die Website bietet je nach Sitzung den Zugang oder das Dashboard an',async t=>{
  const {a,browser}=await starten(t)
  const gast=browser()
  assert.match(await (await a('/verwaltung')).text(),/id="freigabe"[^>]+autocomplete="off" data-1p-ignore/)
  for (const weg of ['/','/bibliothek/','/updates/','/datenschutz/','/impressum/','/statistik/']) {
    const antwort=await gast(weg)
    assert.equal(antwort.status,200,weg)
    assert.match(antwort.headers.get('cache-control'),/no-store/)
    assert.match(antwort.headers.get('x-robots-tag'),/noindex/)
    const html=await antwort.text()
    assert.match(html,/href="\/anmelden">Anmelden/)
    assert.match(html,/href="\/registrieren">Bewerben/)
    assert.doesNotMatch(html,/Dashboard|\/abmelden/)
    if (weg==='/updates/') {
      assert.match(html,/id="v0-4"[^>]*class="aktuell"[\s\S]*Aktuelle Version[\s\S]*2026-12-27[\s\S]*id="v0-3"[^>]*class="frueher"/)
      assert.match(antwort.headers.get('content-security-policy'),/frame-src https:\/\/www\.youtube-nocookie\.com/)
    }
    if (weg==='/') {
      assert.match(html,/Demokratie neu denken/)
      assert.match(antwort.headers.get('content-security-policy'),/frame-src https:\/\/www\.youtube-nocookie\.com/)
    }
    const intern=await (await a(weg)).text()
    assert.match(intern,/href="\/os\/">Dashboard/)
    assert.match(intern,/method="post" action="\/abmelden"/)
    assert.doesNotMatch(intern.split('</header>')[0],/href="\/registrieren"|href="\/anmelden"/)
  }
  const stand=await gast('/updates/stand.json')
  assert.equal(stand.status,200)
  assert.equal(stand.headers.has('set-cookie'),false)
  const daten=await stand.json()
  assert.deepEqual(daten,await (await a('/updates/stand.json')).json())
  assert.doesNotMatch(JSON.stringify(daten),/profilname|@example|<|\/os\/|\/api\//)
  assert.equal((await gast('/updates?test=1')).headers.get('location'),'/updates/?test=1')
  assert.equal((await gast('/bibliothek?test=1')).headers.get('location'),'/bibliothek/?test=1')
  for (const weg of ['/konto.js','/gestaltung.css','/medien/geist.woff2','/bibliothek/bibliothek.js',
      '/medien/zeichen.webp','/statistik/aufrufe.csv']) assert.equal((await gast(weg)).status,200,weg)
  assert.match(await (await gast('/robots.txt')).text(),/Disallow: \//)
  for (const weg of ['/worker.mjs','/README.md','/unbekannt/','/.git/config']) assert.equal((await gast(weg)).status,404,weg)
  assert.equal((await gast('/os/fragen')).headers.get('location'),'/anmelden?weiter=%2Fos%2Ffragen')
  assert.equal((await gast('/api/stand')).status,401)
  assert.equal((await a('/abmelden',{})).headers.get('location'),'/')
  assert.match(await (await a('/')).text(),/href="\/anmelden">Anmelden/)
})

const lesen=async b=>(await b('/api/stand')).json()
async function schreiben(b,id,bereich,wert,fassung=0,bilder=[]) {
  const r=await b('/api/stand',{aenderungen:[{bereich,wert,fassung}],bilder},id)
  if (r.ok) {
    const {zeiten}=await r.clone().json()
    for (const [feld,i,vorher,zeit] of zeiten?.[bereich+'/'+wert.id]||[]) {
      const o=!feld?wert:feld==='hilfe'?wert.hilfe:wert[feld][i]
      assert.equal(o.zeit,vorher)
      o.zeit=zeit
    }
  }
  return r
}
const aufgabe=()=>({id:randomUUID(),nummer:1,titel:'Termin abstimmen',person:'Kai',erstelltVon:'Kim',kommentare:[],
  projekt:'',inhalt:'',status:'offen',prioritaet:'normal',fertig:false})

test('Releaseplanung, Zuständigkeit, veraltete Eingaben und Ablehnung',async t=>{
  const {a,b,c}=await starten(t)
  const p={id:randomUUID(),titel:'Kalender',ziel:'Termine finden',person:'Kai',team:'',phase:4}
  const r={id:randomUUID(),version:'v0.4',titel:'Termine',status:'entwicklung',datum:'',ziel:''}
  assert.equal((await schreiben(a,1,'projekte',p)).status,200)
  p.releases=[r]
  assert.equal((await schreiben(c,3,'projekte',p,1)).status,403)
  assert.equal((await schreiben(b,2,'projekte',{...p,titel:'Anderer Titel'},1)).status,403)
  assert.equal((await schreiben(b,2,'projekte',p,1)).status,200)
  assert.equal((await schreiben(a,1,'projekte',p,1)).status,409)
  const setzen=releases=>schreiben(a,1,'projekte',{...p,releases},2)
  assert.equal((await setzen([r,{...r,id:randomUUID()}])).status,409)
  assert.equal((await setzen([{...r,datum:'2027-02-31'}])).status,400)
  assert.equal((await setzen([])).status,400)
  const e={...aufgabe(),projekt:p.id,release:r.id}
  assert.equal((await schreiben(a,1,'aufgaben',{...e,projekt:''})).status,400)
  assert.equal((await schreiben(a,1,'aufgaben',{...e,release:randomUUID()})).status,400)
  assert.equal((await schreiben(a,1,'aufgaben',e)).status,200)
  const alt=(await lesen(c)).daten.aufgaben[0]
  delete alt.release
  alt.status='abgelehnt'
  alt.kommentare.push({zeit:Date.now(),person:'Lea',inhalt:'Schon umgesetzt.'})
  assert.equal((await schreiben(c,3,'aufgaben',alt,1)).status,200)
  const {releases,...vorher}=p
  assert.equal((await schreiben(a,1,'projekte',{...vorher,ziel:'Neues Ziel'},2)).status,200)
  const {daten}=await lesen(a)
  assert.equal(daten.projekte[0].releases[0].id,r.id)
  const abgelehnt=daten.aufgaben[0]
  assert.equal(abgelehnt.release,r.id)
  assert.equal(abgelehnt.status,'abgelehnt')
  assert.equal(abgelehnt.fertig,false)
  assert.equal((await schreiben(c,3,'aufgaben',{...abgelehnt,status:'offen',release:''},2)).status,200)
  const neu=(await lesen(a)).daten.aufgaben[0]
  assert.equal(neu.release,'')
  assert.deepEqual(neu.kommentare,abgelehnt.kommentare)
})

test('Der Desktop-Hinweis erscheint pro Konto einmal, auch bei gleichzeitigem Öffnen',async t=>{
  const {a,b}=await starten(t)
  const hinweis=(browser,id)=>browser('/api/persoenlich',{art:'apphinweis',app:'desktop'},id)
  const antworten=await Promise.all([hinweis(a,1),hinweis(a,1)])
  const anzeigen=await Promise.all(antworten.map(r=>r.json().then(p=>p.anzeigen)))
  assert.deepEqual(anzeigen.sort(),[false,true])
  assert.equal((await hinweis(a,2)).status,401)
  assert.equal((await (await hinweis(b,2)).json()).anzeigen,true)
  const {profil}=await lesen(a)
  assert.deepEqual(profil.persoenlich.apphinweise,['desktop'])
})

test('Geschlossene Registrierung, Einmalcode, zweiter Faktor, sichere Weiterleitung und Abmeldung',async t=>{
  const {browser,pool,post}=await pruefumgebung(t)
  const b=browser()
  const gesundheit=await b('/gesundheit')
  assert.equal(gesundheit.status,200)
  assert.equal(gesundheit.headers.get('X-Mitte-Meldeschutz'),'aktiv')
  assert.equal((await b('/os/fragen')).status,303)
  assert.equal((await b('/einladung',{mail:dritte})).status,200)
  assert.equal(post.length,0)
  assert.equal((await b('/einladung',{mail},null,'https://example.org')).status,403)
  await pool.query('INSERT INTO mitte.konto(mail) VALUES($1)',[mail])
  await b('/einladung',{mail})
  const code=post[0].text.match(/\d{6}/)[0]
  const daten={mail,name:'Kim',passwort}
  const falsch=await b('/einladung',{mail,code:'000000'})
  assert.equal(falsch.status,401)
  const eingabe=await falsch.text()
  assert.match(eingabe,/autocomplete="one-time-code" data-1p-ignore/)
  assert.match(eingabe,/Neuen Code anfordern/)
  assert.match(eingabe,/aria-describedby="fehler"/)
  assert.doesNotMatch(eingabe,/Bitte prüfen|000000|type="password"/)
  const richtig=await b('/einladung',{mail,code})
  assert.equal(richtig.headers.get('location'),'/einladung/abschliessen')
  assert.match(richtig.headers.get('set-cookie'),/HttpOnly; SameSite=Lax; Max-Age=600/)
  assert.equal(post.length,1)
  assert.equal((await b('/einladung',{mail,code})).status,401)
  const abschliessen='/einladung/abschliessen'
  const html=await (await b(abschliessen)).text()
  assert.match(html,/autocomplete="username"[^>]+value="kim@example.org" readonly/)
  assert.match(html,/autocomplete="new-password"/)
  assert.doesNotMatch(html,/one-time-code|name="code"/)
  assert.equal((await browser()(abschliessen,daten)).status,401)
  assert.equal((await b('/passwort/abschliessen',daten)).status,401)
  assert.equal((await b(abschliessen,{...daten,mail:zweite})).status,401)
  const kurz=await b(abschliessen,{...daten,name:'K'})
  assert.equal(kurz.status,400)
  assert.ok(!(await kurz.text()).includes(passwort))
  for (const falsch of [{ort:'  '},{ort:null},{foto:null},{foto:new Blob(['kein Bild'],{type:'image/png'})},{beitrag:'a'.repeat(301)}]) {
    const antwort=await b(abschliessen,{...daten,...falsch})
    assert.equal(antwort.status,400)
    assert.match(await antwort.text(),/name="foto"/)
  }
  assert.equal((await b(abschliessen,{...daten,regeln:null})).status,400)
  assert.equal((await b(abschliessen,{...daten,regeln:'veraltet'})).status,400)
  assert.equal((await b(abschliessen,{...daten,meinungen:null})).status,400)
  assert.equal((await b(abschliessen,{...daten,meinungen:'veraltet'})).status,400)
  assert.equal((await b(abschliessen,daten)).headers.get('location'),'/zweiter-faktor')
  assert.equal((await b(abschliessen,daten)).status,401)
  assert.equal((await b('/api/stand')).status,401)
  assert.equal((await b('/zweiter-faktor',{code:'123456'})).headers.get('location'),'/os/')
  await b('/abmelden',{})
  assert.equal((await b('/anmelden',{mail,passwort:randomUUID()})).status,401)
  await b('/anmelden',{mail,passwort,weiter:'/os/fragen'})
  assert.match(await (await b('/zweiter-faktor')).text(),/data:image\/png/)
  const alt=await b('/zweiter-faktor',{code:'000000'})
  assert.equal(alt.status,401)
  const app=await alt.text()
  assert.match(app,/aktuellen Code aus der App/)
  assert.match(app,/autocomplete="one-time-code" data-1p-ignore/)
  assert.match(app,/data:image\/png/)
  assert.doesNotMatch(app,/Bitte prüfen|000000|type="password"/)
  assert.equal((await b('/api/stand')).status,401)
  assert.equal((await b('/zweiter-faktor',{code:'123456'})).headers.get('location'),'/os/fragen')
  assert.equal((await b('/zweiter-faktor',{code:'123456'})).status,401)
  const stand=await lesen(b)
  assert.equal(stand.profil.verwaltung,false)
  assert.deepEqual(stand.daten.aufgaben,[])
  assert.equal(stand.daten.konten.length,1)
  assert.equal(stand.daten.konten[0].ort,'Leipzig')
  assert.equal(stand.daten.konten[0].beitrag,'')
  const bild='/api/bilder/'+stand.daten.konten[0].foto
  assert.equal((await b(bild)).headers.get('content-type'),'image/jpeg')
  assert.equal((await browser()(bild)).status,401)
  assert.equal((await b('/verwaltung')).status,403)
  assert.equal((await b('/abmelden',{})).status,303)
  assert.equal((await b('/api/stand')).status,401)
})

test('Eine unterbrochene Einrichtung lässt sich mit dem neuen Passwort wieder aufnehmen',async t=>{
  const {pool,browser,post,anbieter}=await pruefumgebung(t)
  const b=browser()
  await pool.query('INSERT INTO mitte.konto(mail) VALUES($1)',[mail])
  await b('/einladung',{mail})
  const code=post[0].text.match(/\d{6}/)[0]
  await b('/einladung',{mail,code})
  const anmelden=anbieter.anmelden
  anbieter.anmelden=async()=>{throw new Error('Unterbrechung im Test')}
  const ziel=await b('/einladung/abschliessen',{mail,name:'Kim',passwort})
  assert.equal(ziel.headers.get('location'),'/anmelden')
  assert.equal((await b('/api/stand')).status,401)
  anbieter.anmelden=anmelden
  assert.equal((await b('/anmelden',{mail,passwort,weiter:'//example.org'})).status,303)
  assert.equal((await b('/zweiter-faktor',{code:'123456'})).headers.get('location'),'/os/')
})

test('Erneut anfordern, alte E-Mail, aktueller Code und abgelaufene Bestätigung',async t=>{
  const {browser,pool,post}=await pruefumgebung(t)
  const b=browser()
  await pool.query('INSERT INTO mitte.konto(mail) VALUES($1)',[mail])
  await b('/einladung',{mail})
  const alt=post[0].text.match(/\d{6}/)[0]
  const frueh=await b('/einladung',{mail,erneut:'ja'})
  assert.match(await frueh.text(),/Pro Minute/)
  assert.equal(post.length,1)
  await pool.query("UPDATE mitte.einmal SET bis=now()-interval '1 second'")
  const abgelaufen=await b('/einladung',{mail,code:alt})
  assert.equal(abgelaufen.status,401)
  assert.match(await abgelaufen.text(),/Neuen Code anfordern/)
  t.mock.timers.enable({apis:['Date'],now:Date.now()})
  t.mock.timers.tick(61000)
  await b('/einladung',{mail,erneut:'ja'})
  assert.equal(post.length,2)
  const neu=post[1].text.match(/\d{6}/)[0]
  const veraltet=await b('/einladung',{mail,code:alt===neu?'000000':alt})
  assert.equal(veraltet.status,401)
  assert.match(await veraltet.text(),/neuesten E-Mail/)
  assert.equal((await b('/einladung',{mail,code:neu})).status,303)
  await pool.query("UPDATE mitte.einmal SET bis=now()-interval '1 second'")
  const ende=await b('/einladung/abschliessen',{mail,name:'Kim',passwort})
  assert.equal(ende.status,401)
  assert.match(await ende.text(),/Code anfordern/)
  assert.equal((await pool.query('SELECT uid FROM mitte.konto')).rows[0].uid,null)
})

test('Nach fünf Fehlversuchen bleibt der Zugang geschlossen und die Anmeldung erreichbar',async t=>{
  const {pool,browser,post}=await starten(t)
  const b=browser()
  await b('/passwort',{mail})
  const code=post[0].text.match(/\d{6}/)[0]
  for (let i=0;i<5;i++) assert.equal((await b('/passwort',{mail,code:'000000'})).status,401)
  assert.equal((await b('/passwort',{mail,code})).status,401)
  assert.equal((await pool.query('SELECT versuche FROM mitte.einmal')).rows[0].versuche,5)
  await b('/anmelden',{mail,passwort,weiter:'/os/fragen'})
  for (let i=0;i<5;i++) {
    const r=await b('/zweiter-faktor',{code:'000000'})
    assert.equal(r.status,401)
    const html=await r.text()
    assert.match(html,i===4?/Zu viele falsche Codes/:/Code aus der App/)
    if (i===4) {
      assert.match(html,/autocomplete="current-password"/)
      assert.match(html,/value="\/os\/fragen"/)
      assert.doesNotMatch(html,/data:image\/png/)
    }
  }
  assert.equal((await b('/zweiter-faktor',{code:'123456'})).status,401)
  assert.equal((await b('/api/stand')).status,401)
})

test('Sperre und Passwortwechsel beenden Sitzungen einschließlich laufender Anmeldungen',async t=>{
  const {a,b,c,browser,post}=await starten(t)
  const neu=browser()
  await neu('/anmelden',{mail:zweite,passwort})
  assert.equal((await a('/verwaltung',{aktion:'sperren',id:1})).status,403)
  assert.equal((await a('/verwaltung',{aktion:'sperren',id:2})).status,303)
  assert.equal((await b('/api/stand')).status,401)
  await a('/verwaltung',{aktion:'aktivieren',id:2})
  assert.equal((await neu('/zweiter-faktor',{code:'123456'})).status,401)
  assert.match(await (await neu('/passwort')).text(),/Alle Passkeys.*ungültig/)
  await neu('/passwort',{mail:dritte})
  const code=post.at(-1).text.match(/\d{6}/)[0]
  assert.match(post.at(-1).html,/Passwort zurücksetzen/)
  assert.ok(post.at(-1).html.includes('>'+code+'<'))
  const veraltet=await neu('/passwort',{mail:dritte,code:'000000'})
  assert.equal(veraltet.status,401)
  assert.match(await veraltet.text(),/Code aus der E-Mail/)
  assert.equal((await neu('/passwort',{mail:dritte,code})).headers.get('location'),'/passwort/abschliessen')
  const eingabe=await (await neu('/passwort/abschliessen')).text()
  assert.match(eingabe,/autocomplete="username"[^>]+value="lea@example.org"/)
  assert.match(eingabe,/autocomplete="new-password"/)
  assert.match(eingabe,/Code deiner Authenticator-App/)
  assert.doesNotMatch(eingabe,/one-time-code|name="name"/)
  assert.equal((await neu('/passwort/abschliessen',{mail:dritte,passwort:randomUUID()})).status,303)
  assert.equal((await c('/api/stand')).status,401)
  assert.equal((await neu('/anmelden',{mail:dritte,passwort})).status,401)
})

test('Staging verlangt den Meldeschutz des Hauptdienstes ohne Weitergabe von Anmeldedaten',async ()=>{
  let anfrage
  const headers={'X-Mitte-Meldeschutz':'aktiv'}
  assert.equal(await meldeschutzBereit(async (...args)=>{anfrage=args;return new Response(null,{headers})}),true)
  const [ziel,{signal,...optionen}]=anfrage
  assert.equal(ziel,'https://mitte.de/gesundheit')
  assert.deepEqual(optionen,{method:'HEAD',redirect:'error',cache:'no-store'})
  assert.ok(signal instanceof AbortSignal)
  assert.equal(await meldeschutzBereit(async ()=>new Response(null)),false)
  assert.equal(await meldeschutzBereit(async ()=>new Response(null,{headers,status:503})),false)
  assert.equal(await meldeschutzBereit(async ()=>{throw new Error('Unterbrochen')}),false)
})

test('Staging teilt Inhalte, lässt offene Versandaufträge in Ruhe und versendet keine E-Mails',async t=>{
  const {pool,browser,konten,post,ausgang}=await pruefumgebung(t,0,false,true)
  for (const [adresse,name] of [[mail,'Kim'],[zweite,'Kai']]) {
    const uid=randomUUID()
    konten.set(uid,passwort)
    await pool.query('INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES($1,$2,$3,$4)',[adresse,name,uid,beiAnmeldung({meinungen:fassung})])
  }
  await pool.query("INSERT INTO mitte.hinweis(konto,art,ziel,status) VALUES(2,'direkt','nachrichten','offen')")
  const a=browser()
  assert.equal((await a('/api/stand')).status,401)
  assert.equal((await a('/anmelden',{mail,passwort})).status,303)
  assert.equal((await a('/api/stand')).status,401)
  const antwort=await a('/zweiter-faktor',{code:'123456'})
  assert.match(antwort.headers.get('set-cookie'),/mitte-test-sitzung=[^,]+Max-Age=2678400/)
  const verlaengert=await a('/api/sitzung',{},1)
  assert.equal(verlaengert.status,204)
  assert.match(verlaengert.headers.get('set-cookie'),/^mitte-test-sitzung=/)
  const {profil}=await lesen(a)
  assert.equal(profil.testbetrieb,true)
  assert.equal((await a('/api/persoenlich',{art:'mail',schalter:'woche',aktiv:true},1)).status,403)
  assert.deepEqual((await lesen(a)).profil.persoenlich,profil.persoenlich)
  const fremd=await pool.query("INSERT INTO mitte.sitzung(kennung,konto,bis,testbetrieb) VALUES('hauptseite',1,now()+interval '1 day',false) RETURNING nummer")
  assert.equal((await (await a('/api/sitzungen')).json()).length,1)
  assert.equal((await a('/api/sitzungen/'+fremd.rows[0].nummer+'/beenden',{},1)).status,404)
  assert.equal(profil.versand,false)
  const m={id:randomUUID(),von:'Kim',an:'Kai',inhalt:'Nur ein Test',zeit:Date.now(),gelesen:[]}
  assert.equal((await schreiben(a,1,'nachrichten',m)).status,200)
  assert.equal((await lesen(a)).daten.nachrichten[0].inhalt,m.inhalt)
  for (const pfad of ['/api/einladung','/api/einladungslink']) assert.equal((await a(pfad,{mail},1)).status,403)
  for (const pfad of ['/passwort','/einladung','/verwaltung']) assert.equal((await a(pfad,{mail})).status,403)
  assert.equal((await a('/gesundheit/sicherung')).status,404)
  await ausgang.warten()
  assert.deepEqual(post,[])
  const {rows}=await pool.query('SELECT status,versuche FROM mitte.hinweis ORDER BY id')
  assert.deepEqual(rows,[{status:'offen',versuche:0},{status:'vorschau',versuche:0}])
})

test('Aktiver Testversand plant Sofortmails für den gemeinsamen Versand genau einmal',async t=>{
  const {pool,browser,konten,ausgang,post}=await pruefumgebung(t,0,false,true,'127.0.0.1',undefined,undefined,true)
  for (const [adresse,name] of [[mail,'Kim'],[zweite,'Kai']]) {
    const uid=randomUUID()
    konten.set(uid,passwort)
    await pool.query('INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES($1,$2,$3,$4)',[adresse,name,uid,beiAnmeldung({meinungen:fassung})])
  }
  const a=browser()
  assert.equal((await a('/gesundheit/versand')).status,200)
  assert.equal((await a('/gesundheit')).headers.get('X-Mitte-Meldeschutz'),null)
  await a('/anmelden',{mail,passwort})
  await a('/zweiter-faktor',{code:'123456'})
  const m={id:randomUUID(),von:'Kim',an:'Kai',inhalt:'Nur ein Test',zeit:Date.now(),gelesen:[]}
  assert.equal((await schreiben(a,1,'nachrichten',m)).status,200)
  await ausgang.warten()
  assert.deepEqual(post,[])
  const {rows}=await pool.query('SELECT konto,status,versuche FROM mitte.hinweis')
  assert.deepEqual(rows,[{konto:2,status:'offen',versuche:0}])
  assert.equal((await a('/api/einladung',{mail:dritte},1)).status,204)
  assert.equal(post.length,1)
  assert.equal(post[0].mail,dritte)
  assert.equal((await a('/verwaltung',{mail})).status,403)
})

test('Die Online-Liste ist nur mit eigener Sitzung erreichbar. Abmelden entfernt den Eintrag.',async t=>{
  const {a,b}=await starten(t)
  const pfad='/api/anwesenheit'
  assert.equal((await a(pfad,{},2)).status,401)
  assert.deepEqual(await (await a(pfad,{},1)).json(),[1])
  assert.deepEqual(await (await b(pfad,{},2)).json(),[1,2])
  await b('/abmelden',{})
  assert.equal((await b(pfad,{},2)).status,401)
  assert.deepEqual(await (await a(pfad,{},1)).json(),[1])
})

test('Virenprüfung vor dem Speichern der ganzen Nachricht, auch für bisherige Clients',async t=>{
  const {b,c,speicher,dateien,pool,post}=await starten(t)
  const pdf={id:'1234567890abcdef',format:'application/pdf',inhalt:beispielPdf().toString('base64')}
  const bild={id:'1234567812345678',format:'image/png',inhalt:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4//8/AAX+Av5Y8msOAAAAAElFTkSuQmCC'}
  const m={id:randomUUID(),von:'Kai',an:'Lea',inhalt:'![Bild](bild:'+bild.id+') ![Plan](pdf:'+pdf.id+')',zeit:Date.now(),gelesen:[]}
  const senden=(id=2)=>schreiben(b,id,'nachrichten',m,0,[bild,pdf])
  const anzahl=dateien.size
  const unveraendert=async()=>{
    assert.equal(dateien.size,anzahl)
    assert.equal((await c('/api/bilder/'+pdf.id)).status,404)
    assert.equal((await pool.query('SELECT 1 FROM mitte.eintrag WHERE id=$1',[m.id])).rowCount,0)
    assert.equal((await pool.query('SELECT 1 FROM mitte.hinweis')).rowCount,0)
    assert.equal(post.length,0)
  }
  let aufrufe=0
  speicher.pruefen=async()=>{aufrufe++; return 'THREATS_FOUND'}
  assert.equal((await senden(3)).status,401)
  assert.equal(aufrufe,0)
  const fund=await senden()
  assert.equal(fund.status,422)
  assert.equal(fund.headers.get('X-Mitte-Dateipruefung'),'fund')
  assert.equal(aufrufe,1)
  await unveraendert()
  speicher.pruefen=async()=>{throw new Error('interner Fehler')}
  const fehler=await senden()
  assert.equal(fehler.status,503)
  assert.doesNotMatch(await fehler.text(),/interner Fehler/)
  await unveraendert()
  let bestaetigen,gestartet
  const wartet=new Promise(resolve=>{gestartet=resolve})
  speicher.pruefen=async puffer=>{
    gestartet(puffer)
    return new Promise(resolve=>{bestaetigen=resolve})
  }
  const laufend=senden()
  assert.deepEqual(await wartet,beispielPdf())
  await unveraendert()
  bestaetigen('NO_THREATS_FOUND')
  assert.equal((await laufend).status,200)
  assert.equal((await c('/api/bilder/'+pdf.id)).status,200)
  assert.equal(dateien.size,anzahl+2)
})

test('Größenabfrage überträgt keinen Dateiinhalt und prüft vor jedem Zugriff die Beteiligung',async t=>{
  const {a,b,c,browser,speicher}=await starten(t)
  const pdf={id:'aa11223344556677',format:'application/pdf',inhalt:beispielPdf().toString('base64')}
  const md={id:'aa11223344556688',format:'text/markdown',inhalt:Buffer.from('# Entwürfe').toString('base64')}
  const inhalt='![Plan.pdf](pdf:'+pdf.id+') ![Plan.md](md:'+md.id+')'
  const m={id:randomUUID(),von:'Kai',an:'Lea',inhalt,zeit:Date.now(),gelesen:[]}
  assert.equal((await schreiben(b,2,'nachrichten',m,0,[pdf,md])).status,200)
  const lesen=t.mock.method(speicher,'lesen'),groesse=t.mock.method(speicher,'groesse')
  for (const datei of [pdf,md]) {
    const weg='/api/bilder/'+datei.id
    const abfragen=groesse.mock.callCount()
    assert.equal((await browser()(weg,'HEAD')).status,401)
    assert.equal((await a(weg,'HEAD')).status,404)
    assert.equal(groesse.mock.callCount(),abfragen)
    const kopf=await Promise.all([b(weg,'HEAD'),c(weg,'HEAD'),c(weg,'HEAD')])
    for (const r of kopf) {
      assert.equal(r.status,200)
      assert.equal(r.body,null)
      assert.equal(r.headers.get('content-length'),String(Buffer.from(datei.inhalt,'base64').length))
    }
    const [pfad]=groesse.mock.calls[abfragen].arguments
    const downloads=()=>lesen.mock.calls.filter(aufruf=>aufruf.arguments[0]===pfad).length
    assert.equal(downloads(),0)
    groesse.mock.mockImplementationOnce(async()=>{throw new Error('Verbindung unterbrochen')})
    assert.equal((await c(weg,'HEAD')).status,503)
    assert.equal(downloads(),0)
    const antwort=await c(weg)
    for (const feld of ['content-length','content-type','content-disposition','content-security-policy','cache-control']) {
      assert.equal(kopf[0].headers.get(feld),antwort.headers.get(feld))
    }
    assert.deepEqual(Buffer.from(await antwort.arrayBuffer()),Buffer.from(datei.inhalt,'base64'))
    assert.equal(downloads(),1)
  }
})

test('PDF in einer Nachricht nur für Beteiligte, kein fremdes oder unvollständiges Format',async t=>{
  const {a,b,c}=await starten(t)
  const id='aa11223344556677'
  const pdf={id,format:'application/pdf',inhalt:beispielPdf().toString('base64')}
  const m={id:randomUUID(),von:'Kai',an:'Lea',inhalt:'![Plan.pdf](pdf:'+id+')',zeit:Date.now(),gelesen:[]}
  for (const falsch of [{format:'video/mp4'},{inhalt:Buffer.from('%PDF-1.7 ohne Ende').toString('base64')}]) {
    assert.equal((await schreiben(b,2,'nachrichten',m,0,[{...pdf,...falsch}])).status,400)
  }
  assert.equal((await schreiben(b,2,'nachrichten',m,0,[pdf])).status,200)
  assert.equal((await a('/api/bilder/'+id)).status,404)
  const antwort=await c('/api/bilder/'+id)
  assert.equal(antwort.headers.get('content-type'),'application/pdf')
  assert.match(antwort.headers.get('content-disposition'),/^attachment/)
  assert.deepEqual(Buffer.from(await antwort.arrayBuffer()),beispielPdf())
})

test('Markdown-Datei nur nach Freigabe, für Beteiligte und als Download',async t=>{
  const {a,b,c,speicher}=await starten(t)
  const id='aa11223344556688',inhalt='# Plan\n<script>alert(1)</script>'
  const datei={id,format:'text/markdown',inhalt:Buffer.from(inhalt).toString('base64')}
  const m={id:randomUUID(),von:'Kai',an:'Lea',inhalt:'![Plan.md](md:'+id+')',zeit:Date.now(),gelesen:[]}
  for (const falsch of [{format:'text/html'},{inhalt:Buffer.from('Text\0').toString('base64')}]) {
    assert.equal((await schreiben(b,2,'nachrichten',m,0,[{...datei,...falsch}])).status,400)
  }
  const pruefen=speicher.pruefen
  speicher.pruefen=async()=>'THREATS_FOUND'
  assert.notEqual((await schreiben(b,2,'nachrichten',m,0,[datei])).status,200)
  speicher.pruefen=pruefen
  assert.equal((await schreiben(b,2,'nachrichten',m,0,[datei])).status,200)
  assert.equal((await a('/api/bilder/'+id)).status,404)
  const antwort=await c('/api/bilder/'+id)
  assert.equal(antwort.headers.get('content-type'),'text/markdown; charset=utf-8')
  assert.match(antwort.headers.get('content-disposition'),/^attachment/)
  assert.equal(await antwort.text(),inhalt)
})

test('Nachricht, Anhang und Benachrichtigung bleiben privat. Fremde Profilkennung wird abgelehnt',async t=>{
  const {a,b,c,post,ursprung}=await starten(t)
  const id='1234567812345678'
  const bild={id,format:'image/png',inhalt:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4//8/AAX+Av5Y8msOAAAAAElFTkSuQmCC'}
  const m={id:randomUUID(),von:'Kai',an:'Lea',inhalt:'privat @Kim ![Foto](bild:'+id+')',zeit:Date.now(),gelesen:[]}
  assert.equal((await schreiben(b,1,'nachrichten',m)).status,401)
  assert.equal((await schreiben(b,2,'nachrichten',m,0,[{...bild,format:'image/jpeg'}])).status,400)
  assert.equal((await schreiben(b,2,'nachrichten',m,0,[bild])).status,200)
  assert.equal((await a('/api/bilder/'+id)).status,404)
  assert.equal((await c('/api/bilder/'+id)).status,200)
  assert.doesNotMatch(JSON.stringify(await lesen(a)),/privat|kai@example|lea@example/)
  assert.equal((await lesen(c)).profil.hinweise.length,1)
  assert.equal((await schreiben(a,1,'nachrichten',{...m,von:'Kim'})).status,409)
  assert.equal((await schreiben(c,3,'nachrichten',{...m,gelesen:['Lea']},1)).status,200)
  for (let i=0;i<20 && post.length===0;i++) await warten(20)
  assert.deepEqual(post.map(p=>p.mail),[dritte])
  const brief=post[0]
  assert.match(brief.html,/In MITTE OS antworten/)
  assert.ok(brief.html.includes('href="'+ursprung+'/os/nachrichten?nachricht='+m.id+'"'))
  assert.equal(brief.titel,'Neue Direktnachricht in MITTE OS')
  assert.doesNotMatch(brief.html.split('<table')[0],/privat|Kai/)
  assert.ok(brief.optionen.foto.length)
  for (const fassung of [brief.html,brief.text]) {
    assert.match(fassung,/privat @Kim/)
    assert.match(fassung,/1 Bild/)
    assert.doesNotMatch(fassung,/Foto|1234567812345678|\/api\/bilder|bild:/)
  }
})
test('Gruppennachrichten, Bilder und E-Mails sind auf die gewählte Runde beschränkt',async t=>{
  const {a,b,c,post,pool,browser,konten,ausgang}=await starten(t)
  const d=browser(),uid=randomUUID(),adresse='noa@example.org'
  konten.set(uid,passwort)
  const {rows:[{id:konto}]}=await pool.query("INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES ($1,'Noa',$2,$3) RETURNING id",[adresse,uid,beiAnmeldung({meinungen:fassung})])
  await d('/anmelden',{mail:adresse,passwort})
  await d('/zweiter-faktor',{code:'123456'})
  assert.equal((await d('/api/mailvorschau',{aktiv:false},konto)).status,200)
  const bild={id:'1234567812345678',format:'image/png',inhalt:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4//8/AAX+Av5Y8msOAAAAAElFTkSuQmCC'}
  const m={id:randomUUID(),von:'Kai',an:['Lea','Noa'],inhalt:'Ideenrunde @Kim ![Foto](bild:'+bild.id+')',zeit:Date.now(),gelesen:[]}
  for (const an of [['Lea','Lea'],['Lea','Kai'],['Lea','Unbekannt']]) {
    assert.equal((await schreiben(b,2,'nachrichten',{...m,an})).status,403)
  }
  assert.equal((await schreiben(b,2,'nachrichten',{...m,von:'Kim'})).status,403)
  assert.equal((await schreiben(b,2,'nachrichten',m,0,[bild])).status,200)
  await ausgang()
  assert.deepEqual(post.map(p=>p.mail).sort(),[dritte,adresse].sort())
  for (const brief of post) {
    assert.equal(brief.titel,'Neue Gruppennachricht in MITTE OS')
    assert.ok(brief.html.includes('/os/nachrichten?nachricht='+m.id))
    assert.equal(brief.text.includes('Ideenrunde'),brief.mail===dritte)
  }
  assert.equal((await a('/api/bilder/'+bild.id)).status,404)
  assert.doesNotMatch(JSON.stringify(await lesen(a)),new RegExp(m.id+'|Ideenrunde'))
  for (const person of [b,c,d]) {
    const stand=await lesen(person)
    assert.deepEqual(stand.daten.nachrichten,[m])
    assert.equal(stand.profil.hinweise.length,person===b?0:1)
    assert.equal((await person('/api/bilder/'+bild.id)).status,200)
  }
  const kurz='/api/stand?posteingang=1'
  const eingang=await (await c(kurz)).json()
  assert.deepEqual(Object.keys(eingang).sort(),['hinweise','konto','post','privat','version'])
  assert.deepEqual(eingang.hinweise,[])
  assert.equal((await browser()(kurz)).status,401)
  assert.deepEqual(eingang.post,[{id:m.id,ziel:'nachrichten/gruppe-'+m.id}])
  assert.deepEqual((await (await a(kurz)).json()).post,[])
  assert.deepEqual((await (await b(kurz)).json()).post,[])
  const seit=kurz+'&seit='+eingang.version+'&privat='+eingang.privat
  assert.equal((await c(seit)).status,204)
  const p={art:'gruppe',start:m.id,anzahl:1}
  assert.equal((await a('/api/persoenlich',p,1)).status,404)
  assert.equal((await schreiben(d,konto,'nachrichten',{...m,an:['Lea','Kim']},1)).status,403)
  const bestaetigt=await Promise.all([c('/api/persoenlich',p,3),d('/api/persoenlich',p,konto)])
  assert.deepEqual(bestaetigt.map(r=>r.status),[200,200])
  assert.deepEqual((await (await c(seit)).json()).post,[])
  assert.equal((await lesen(c)).profil.persoenlich.gruppen[m.id],1)
  assert.equal((await lesen(d)).profil.persoenlich.gruppen[m.id],1)
  assert.equal((await lesen(b)).profil.persoenlich.gruppen,undefined)
  await ausgang()
  assert.equal(post.length,2)
})

test('Geräte sind auf das eigene Konto begrenzt und Abmeldungen bleiben wirksam',async t=>{
  const {a,b,browser,pool}=await starten(t)
  const zweites=browser()
  assert.equal((await zweites('/api/sitzungen')).status,401)
  assert.equal((await zweites('/anmelden',{mail,passwort})).status,303)
  assert.equal((await zweites('/zweiter-faktor',{code:'123456'})).status,303)
  const antwort=await a('/api/sitzungen')
  assert.match(antwort.headers.get('cache-control'),/no-store/)
  const liste=await antwort.json()
  assert.deepEqual(liste.map(s=>s.aktuell),[true,false])
  const [hier,dort]=liste
  assert.deepEqual(Object.keys(dort).sort(),['aktiv','aktuell','geraet','nummer'])
  assert.ok(dort.aktiv && dort.geraet)
  const pfad=s=>'/api/sitzungen/'+s.nummer+'/beenden'
  const [fremd]=await (await b('/api/sitzungen')).json()
  assert.equal((await a(pfad(fremd),{},1)).status,404)
  assert.equal((await b(pfad(dort),{},2)).status,404)
  assert.equal((await a(pfad(hier),{},1)).status,404)
  assert.equal((await a(pfad(dort),{},2)).status,401)
  assert.equal((await a(pfad(dort),{},1,'https://example.org')).status,403)
  assert.equal((await a(pfad(dort),{},1)).status,204)
  assert.equal((await a(pfad(dort),{},1)).status,404)
  assert.equal((await zweites('/api/sitzung',{},1)).status,401)
  assert.equal((await zweites('/api/stand')).status,401)
  assert.equal((await b('/api/stand')).status,200)
  await pool.query("INSERT INTO mitte.sitzung(kennung,konto,bis) VALUES('alt',1,now()-interval '1 second')")
  assert.deepEqual((await (await a('/api/sitzungen')).json()).map(s=>s.nummer),[hier.nummer])
})

test('Unveränderte Einträge werden beim Abgleich nur per Kennung übertragen',async t=>{
  const {a,b,c}=await starten(t)
  const x=aufgabe()
  x.inhalt='Lange Beschreibung '.repeat(400)
  assert.equal((await schreiben(a,1,'aufgaben',x)).status,200)
  const lesen=async (konto,seit)=>(await konto('/api/stand?abgleich=1'+(seit===undefined?'':'&seit='+seit))).json()
  const basis=await lesen(b)
  assert.equal(basis.daten.aufgaben[0].inhalt,x.inhalt)
  const privat={id:randomUUID(),von:'Kim',an:'Lea',inhalt:'Nur im Postfach',zeit:Date.now(),gelesen:[]}
  assert.equal((await schreiben(a,1,'nachrichten',privat)).status,200)
  const kurz=await lesen(b,basis.version)
  assert.deepEqual(kurz.daten.aufgaben,[x.id])
  assert.equal(kurz.basis,basis.version)
  assert.ok(!JSON.stringify(kurz).includes(privat.id))
  assert.ok(JSON.stringify(kurz).length<JSON.stringify(basis).length/2)
  const fremd=await lesen(c,basis.version)
  assert.equal(fremd.basis,undefined)
  assert.equal(fremd.daten.nachrichten[0].inhalt,privat.inhalt)
  assert.equal((await schreiben(a,1,'aufgaben',{...x,inhalt:'Geändert'},1)).status,200)
  assert.equal((await lesen(b,kurz.version)).daten.aufgaben[0].inhalt,'Geändert')
  assert.equal((await b('/api/stand?seit='+kurz.version)).status,200)
})

test('Nur der passende Dateiinhalt ist langfristig speicherbar',async t=>{
  const {a,browser}=await starten(t)
  const r=await a('/os/')
  assert.match(r.headers.get('cache-control'),/no-store/)
  const html=await r.text()
  const dateien=[...html.matchAll(/(?:src|href)="(\/os\/[^"]+)"/g)].map(t=>t[1])
  assert.ok(dateien.length>=27)
  const gast=browser()
  for (const weg of dateien) {
    assert.match(weg,/\?v=[0-9a-f]{20}$/)
    const datei=await gast(weg)
    assert.equal(datei.status,200,weg)
    assert.match(datei.headers.get('cache-control'),/private, max-age=31536000, immutable/)
    assert.equal(datei.headers.has('set-cookie'),false)
    if (weg.includes('beispiele.js')) assert.match(await datei.text(),/personen = \[\]/)
    if (weg.includes('gestaltung.css')) assert.match(await datei.text(),/geist\.woff2\?v=/)
    if (weg.includes('bildzeichen.js')) assert.match(await datei.text(),/hugeicons\.svg\?v=/)
  }
  for (const pfad of ['/os/mitte.js','/os/mitte.js?v='+'f'.repeat(20),'/api/stand?v='+'a'.repeat(20)]) {
    assert.match((await a(pfad)).headers.get('cache-control'),/no-store/)
  }
})

async function diskussionAnlegen(a) {
  const f={id:randomUUID(),titel:'Wer hilft mit?',person:'Kim',zeit:Date.now(),grund:'',projekt:'',entwurf:'',verlauf:[],beitraege:[]}
  assert.equal((await schreiben(a,1,'fragen',f)).status,200)
  const antworten=async (browser,konto,person,inhalt)=>{
    f.zeit=Date.now()
    f.beitraege.push({person,inhalt,zeit:f.zeit,anzahl:0,zustimmung:[]})
    assert.equal((await schreiben(browser,konto,'fragen',f,f.beitraege.length)).status,200)
  }
  return {id:f.id,antworten}
}

test('Persönliche Änderungen bleiben je Konto getrennt und überstehen parallele Eingaben und alte Lesestände',async t=>{
  const {a,b,c,browser}=await starten(t)
  const {id,antworten}=await diskussionAnlegen(a)
  await antworten(b,2,'Kai','Ich helfe.')
  await antworten(a,1,'Kim','Vielen Dank!')
  const ziel='/api/persoenlich'
  const merken={art:'gemerkt',id,aktiv:true}
  assert.equal((await browser()(ziel,merken,3)).status,401)
  assert.equal((await b(ziel,merken,3)).status,401)
  assert.equal((await c(ziel,merken,3,'https://example.org')).status,403)
  assert.equal((await c(ziel,{...merken,id:'falsch'},3)).status,400)
  assert.equal((await c(ziel,{...merken,id:randomUUID()},3)).status,404)
  const {version,profil}=await (await c('/api/stand?abgleich=1')).json()
  assert.deepEqual(profil.persoenlich,{})
  const nummer=profil.hinweise.find(h=>h.ziel==='frage/'+id).id
  const seit='/api/stand?abgleich=1&seit='+version+'&privat='
  assert.equal((await c(seit+0)).status,204)
  const befehle=[merken,{art:'abos',id,aktiv:true},{art:'gelesen',id,anzahl:99},{art:'post',nummern:[nummer,nummer]}]
  const ergebnisse=await Promise.all(befehle.map(befehl=>c(ziel,befehl,3)))
  assert.deepEqual(ergebnisse.map(r=>r.status),[200,200,200,200])
  const neu=await (await c(seit+0)).json()
  assert.equal(neu.version,version)
  const p=neu.profil.persoenlich
  assert.equal(p.stand,4)
  assert.deepEqual(p.gemerkt,[id])
  assert.deepEqual(p.abos,[id])
  assert.deepEqual(p.gelesen,{[id]:2})
  assert.deepEqual(p.post,[nummer])
  const alt=await c(ziel,{art:'gelesen',id,anzahl:1},3)
  assert.deepEqual(await alt.json(),p)
  assert.equal((await c(seit+p.stand)).status,204)
  assert.equal((await b(seit+0)).status,204)
  const fremd=await lesen(b)
  assert.deepEqual(fremd.profil.persoenlich,{})
  assert.ok(fremd.daten.konten.every(k=>!('persoenlich' in k || 'abos' in k || 'gemerkt' in k)))
})

test('Eine Projektdiskussion erreicht nur Team und Leitung sowie persönlich Erwähnte',async t=>{
  const {a,pool,post,ausgang}=await starten(t)
  await pool.query("INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES ('mira@example.org','Mira',gen_random_uuid(),$1),('nora@example.org','Nora',gen_random_uuid(),$1)",[beiAnmeldung({meinungen:fassung})])
  const team={id:randomUUID(),name:'Technik',mitglieder:['Kai','Lea']}
  const projekt={id:randomUUID(),titel:'Projekt',phase:0,team:team.id,person:'Kai',ziel:''}
  assert.equal((await schreiben(a,1,'teams',team)).status,200)
  assert.equal((await schreiben(a,1,'projekte',projekt)).status,200)
  const f={id:randomUUID(),titel:'Wer hilft?',person:'Kim',zeit:Date.now(),grund:'Hallo @Mira',projekt:projekt.id,entwurf:'',verlauf:[],beitraege:[]}
  assert.equal((await schreiben(a,1,'fragen',f)).status,200)
  await ausgang()
  assert.deepEqual(post.map(m=>m.mail).sort(),[zweite,dritte,'mira@example.org'])
  assert.match(post.find(m=>m.mail===zweite).text,/am Projekt mitarbeitest/)
  assert.match(post.find(m=>m.mail==='mira@example.org').titel,/erwähnt/)
})

test('Neue Diskussionen erreichen auch große Gruppen einmal, mit eigener Abwahl und ohne Versand bei Vorstellungen',async t=>{
  const {a,b,c,post,ausgang,pool}=await starten(t)
  await pool.query(`INSERT INTO mitte.konto(mail,name,uid,teilnahme)
    SELECT 'beispiel-'||i||'@example.org','Beispiel '||i,gen_random_uuid(),$1 FROM generate_series(1,201) i`,[beiAnmeldung({meinungen:fassung})])
  const f={id:randomUUID(),titel:'Eine Idee',person:'Kim',zeit:Date.now(),grund:'Hallo @Kai',projekt:'',entwurf:'',verlauf:[],beitraege:[]}
  const speichern=async werte=>{
    assert.equal((await schreiben(a,1,'fragen',{...f,id:randomUUID(),...werte})).status,200)
    await ausgang()
  }
  await speichern({})
  assert.equal(post.length,203)
  assert.equal(new Set(post.map(m=>m.mail)).size,203)
  assert.ok(!post.some(m=>m.mail===mail))
  assert.match(post.find(m=>m.mail===zweite).titel,/erwähnt/)
  const brief=post.find(m=>m.mail===dritte)
  assert.match(brief.titel,/Eine Idee/)
  assert.match(brief.html,/Mitdiskutieren/)
  post.length=0
  assert.equal((await c('/api/persoenlich',{art:'mail',schalter:'diskussion',aktiv:false},3)).status,200)
  await speichern({grund:'Eine weitere Idee'})
  assert.equal(post.length,202)
  assert.ok(!post.some(m=>m.mail===dritte))
  assert.equal((await lesen(c)).profil.hinweise[0].art,'diskussion')
  post.length=0
  await speichern({vorstellung:true,grund:'Hallo zusammen'})
  assert.equal(post.length,0)
  await speichern({grund:'Drittes Thema'})
  assert.equal(post.length,202)
  post.length=0
  await speichern({grund:'Noch ein Thema'})
  assert.equal(post.length,0)
  assert.equal((await lesen(b)).profil.hinweise.filter(h=>h.art==='diskussion').length,4)
})

test('Antworten kommen auch ohne E-Mail im Posteingang an. Wer selbst mitdiskutiert, kann sie stummschalten',async t=>{
  const {a,b,c,post,ausgang}=await starten(t)
  const {id,antworten}=await diskussionAnlegen(a)
  await ausgang()
  assert.deepEqual(post.map(m=>m.mail).sort(),[zweite,dritte])
  post.length=0
  const ziel='/api/persoenlich'
  const antwortmail={art:'mail',schalter:'antwort',aktiv:false}
  const folgen=aktiv=>b(ziel,{art:'abos',id,aktiv},2)
  const hinweise=async browser=>(await lesen(browser)).profil.hinweise.filter(h=>h.art==='antwort').map(h=>h.ziel)
  await antworten(b,2,'Kai','Am Dienstag.')
  await ausgang()
  assert.deepEqual(post.map(m=>m.mail),[mail])
  post.length=0
  assert.equal((await a(ziel,antwortmail,1)).status,200)
  assert.equal((await folgen(false)).status,200)
  await antworten(c,3,'Lea','Ich kann auch.')
  await ausgang()
  assert.deepEqual(post,[])
  assert.deepEqual(await hinweise(a),[2,1].map(n=>'frage/'+id+'?kommentar='+n))
  assert.deepEqual(await hinweise(b),[])
  assert.equal((await folgen(true)).status,200)
  await antworten(c,3,'Lea','Ab 14 Uhr.')
  await ausgang()
  assert.deepEqual(post.map(m=>m.mail),[zweite])
  assert.deepEqual(await hinweise(b),['frage/'+id+'?kommentar=3'])
})

test('Verwaltung und Abschluss einer Frage prüfen die Rolle auch beim Speichern',async t=>{
  const {a,b,c}=await starten(t)
  assert.equal((await b('/verwaltung')).status,403)
  assert.equal((await b('/verwaltung',{id:1,aktion:'sperren'})).status,403)
  assert.equal((await a('/verwaltung',{id:1,aktion:'sperren'})).status,403)
  const f={id:randomUUID(),titel:'Offene Frage',person:'Kai',zeit:1,grund:'',projekt:'',entwurf:'',verlauf:[],beitraege:[]}
  assert.equal((await schreiben(b,2,'fragen',f)).status,200)
  assert.equal((await schreiben(c,3,'fragen',{...f,zeit:2,zustimmung:['Lea']},1)).status,403)
  const schliessen=person=>({...f,zeit:2,verlauf:[{person,zeit:2,abgeschlossen:true}]})
  assert.equal((await schreiben(c,3,'fragen',schliessen('Kai'),1)).status,403)
  assert.equal((await schreiben(c,3,'fragen',schliessen('Lea'),1)).status,403)
  assert.equal((await schreiben(b,2,'fragen',schliessen('Kai'),1)).status,200)
  assert.equal((await schreiben(a,1,'fragen',{...f,verlauf:[...schliessen('Kai').verlauf,{zeit:3,person:'Kim',abgeschlossen:false}]},2)).status,200)
})

test('Über 24 MB neue Bilder passen in eine Diskussion, über 25 MB bleiben ohne Eintrag',async t=>{
  const {b,dateien}=await starten(t)
  // Unkomprimierte Testbilder werden beim Senden als Text um rund ein Drittel größer.
  const png=height=>sharp({create:{width:2048,height,channels:3,background:'blue'}}).png({compressionLevel:0}).toBuffer()
  const gross=await png(1400),klein=await png(128)
  const mb=1024*1024
  assert.ok(3*gross.length>24*mb && 3*gross.length<25*mb && 3*gross.length+klein.length>25*mb)
  const bilder=[gross,gross,gross,klein].map((p,i)=>({
    id:String(i+1).padStart(16,'0'),format:'image/png',inhalt:p.toString('base64')
  }))
  const id=randomUUID(),vorher=dateien.size
  const senden=paket=>schreiben(b,2,'fragen',{id,titel:'Bildvergleich',person:'Kai',zeit:1,projekt:'',entwurf:'',
    grund:paket.map(b=>'![Beispiel](bild:'+b.id+')').join('\n'),verlauf:[],beitraege:[]},0,paket)
  assert.equal((await senden(bilder)).status,413)
  assert.equal(dateien.size,vorher)
  assert.equal((await lesen(b)).daten.fragen.some(f=>f.id===id),false)
  assert.equal((await senden(bilder.slice(0,3))).status,200)
  assert.equal(dateien.size,vorher+3)
})

test('Startbeitrag behält Kennzeichnung und Zeit bei Antworten aus einer älteren App',async t=>{
  const {a,b,c,post,ausgang}=await starten(t)
  const f={id:randomUUID(),titel:'Erster Stand',person:'Kai',zeit:1,grund:'Text',projekt:'',entwurf:'',verlauf:[],beitraege:[]}
  assert.equal((await schreiben(b,2,'fragen',f)).status,200)
  const neu={...f,titel:'Korrigiert',grund:'Besserer Text',bearbeitet:true}
  assert.equal((await schreiben(a,1,'fragen',neu,1)).status,403)
  assert.equal((await schreiben(b,2,'fragen',neu,1)).status,200)
  assert.equal((await schreiben(b,2,'fragen',{...neu,grund:'Konflikt'},1)).status,409)
  assert.deepEqual((await lesen(c)).daten.fragen[0],neu)
  await ausgang()
  assert.deepEqual(post.map(m=>m.mail).sort(),[mail,dritte])
  assert.ok(post.every(m=>m.titel.includes('Erster Stand')))
  const {bearbeitet,...alt}=neu
  const antwort={person:'Lea',inhalt:'Passt',anzahl:0,zustimmung:[],zeit:3}
  assert.equal((await schreiben(c,3,'fragen',{...alt,beitraege:[antwort]},2)).status,200)
  const stand=(await lesen(b)).daten.fragen[0]
  assert.equal(stand.bearbeitet,true)
  assert.equal(stand.beitraege[0].inhalt,'Passt')
  const zu={...stand,verlauf:[{person:'Kai',zeit:4,abgeschlossen:true}]}
  assert.equal((await schreiben(b,2,'fragen',zu,3)).status,200)
  assert.equal((await schreiben(b,2,'fragen',{...zu,grund:'Zu spät'},4)).status,403)
})

test('Nur eine zugewiesene Aufgabe darf in Arbeit sein',async t=>{
  const {a,b}=await starten(t)
  const neu={...aufgabe(),status:'arbeit',person:''}
  assert.equal((await schreiben(a,1,'aufgaben',neu)).status,400)
  assert.equal((await schreiben(a,1,'aufgaben',{...neu,person:'Unbekannt'})).status,400)
  assert.equal((await schreiben(a,1,'aufgaben',{...neu,status:'offen'})).status,200)
  const [basis]=(await lesen(a)).daten.aufgaben
  const laufend={...basis,status:'arbeit'}
  assert.equal((await schreiben(a,1,'aufgaben',laufend,1)).status,400)
  assert.equal((await schreiben(a,1,'aufgaben',{...laufend,person:'Kai'},1)).status,200)
  assert.equal((await schreiben(b,2,'aufgaben',laufend,2)).status,400)
  assert.equal((await lesen(a)).daten.aufgaben[0].person,'Kai')
  assert.equal((await schreiben(b,2,'aufgaben',{...laufend,person:'Kim'},2)).status,200)
  assert.equal((await schreiben(a,1,'aufgaben',basis,3)).status,200)
  assert.equal((await lesen(b)).daten.aufgaben[0].person,'')
})

test('Gleichzeitige Aufgaben, Konflikte, keine doppelten Hinweise bei Wiederholung',async t=>{
  const {a,b}=await starten(t)
  const x=aufgabe(),y=aufgabe()
  const ergebnisse=await Promise.all([x,y].map(e=>schreiben(a,1,'aufgaben',e)))
  assert.deepEqual(ergebnisse.map(r=>r.status),[200,200])
  const stand=await lesen(b)
  assert.equal(stand.profil.hinweise.length,2)
  assert.equal(new Set(stand.daten.aufgaben.map(a=>a.nummer)).size,2)
  assert.equal((await b('/api/stand?seit='+stand.version)).status,204)
  assert.equal((await schreiben(a,1,'aufgaben',x)).status,409)
  const aktuell=stand.daten.aufgaben[0]
  const versuch=await Promise.all([a,b].map((br,i)=>schreiben(br,i+1,'aufgaben',{...aktuell,titel:'Neu '+i},1)))
  assert.deepEqual(versuch.map(r=>r.status).sort(),[200,409])
  const fremd={...stand.daten.aufgaben[1],kommentare:[{person:'Kim',inhalt:'Fremd',zeit:Date.now()}]}
  assert.equal((await schreiben(b,2,'aufgaben',fremd,1)).status,403)
})
test('Nur die Verwaltung darf Entscheidungen festhalten. Der bisherige Verlauf bleibt erhalten',async t=>{
  const {a,b,c}=await starten(t)
  const f={id:randomUUID(),titel:'Welche Aufgabe?',zeit:Date.now(),projekt:'',grund:'',person:'Kai',entwurf:'',beitraege:[],verlauf:[]}
  assert.equal((await schreiben(b,2,'fragen',f)).status,200)
  const neu={...f,verlauf:[{zeit:Date.now(),person:'Kim',grund:'Testlauf',ergebnis:'Erste Aufgabe'}]}
  assert.equal((await schreiben(c,3,'fragen',neu,1)).status,403)
  assert.equal((await schreiben(a,1,'fragen',neu,1)).status,200)
  assert.equal((await lesen(a)).daten.fragen.find(e=>e.id===f.id).zustimmung,undefined)
  assert.equal((await schreiben(a,1,'fragen',f,2)).status,403)
  assert.equal((await lesen(c)).profil.hinweise.length,2)
})

test('Gegenstimmen überstehen Antworten aus v0.2 und werden pro Person durch ein altes Like ersetzt',async t=>{
  const {pool,a,b,c}=await starten(t)
  const id=randomUUID()
  const frage=async()=>(await lesen(a)).daten.fragen.find(f=>f.id===id)
  const alt=async()=>(await pool.query("SELECT inhalt FROM mitte.eintrag WHERE bereich='fragen' AND id=$1",[id])).rows[0].inhalt
  // v0.2 schreibt nur die bisherigen Spalten.
  const bisher=inhalt=>pool.query(`UPDATE mitte.eintrag SET inhalt=$2,zusatz=NULL,fassung=fassung+1
    WHERE bereich='fragen' AND id=$1`,[id,inhalt])
  const f={id,titel:'Testfrage',zeit:1,projekt:'',grund:'',person:'Kai',entwurf:'',beitraege:[],verlauf:[]}
  assert.equal((await schreiben(b,2,'fragen',f)).status,200)
  const beitrag={person:'Kim',inhalt:'Antwort',zeit:2,anzahl:0,zustimmung:[]}
  const mit={...f,zeit:2,beitraege:[beitrag]}
  assert.equal((await schreiben(a,1,'fragen',mit,1)).status,200)
  const stimmen=ablehnung=>({...mit,ablehnung,beitraege:[{...beitrag,ablehnung}]})
  assert.equal((await schreiben(c,3,'fragen',stimmen(['Lea']),2)).status,200)
  assert.equal((await schreiben(a,1,'fragen',stimmen(['Lea','Kim']),3)).status,200)
  assert.deepEqual(await alt(),mit)
  const vonAlt={...mit,zeit:3,beitraege:[beitrag,{...beitrag,zeit:3,inhalt:'Noch eine Antwort'}]}
  await bisher(vonAlt)
  assert.deepEqual((await frage()).ablehnung,['Lea','Kim'])
  assert.deepEqual((await frage()).beitraege[0].ablehnung,['Lea','Kim'])
  await bisher({...vonAlt,zustimmung:['Lea'],beitraege:[{...beitrag,zustimmung:['Kim']},vonAlt.beitraege[1]]})
  await bisher(vonAlt)
  const neu=await frage()
  assert.deepEqual(neu.ablehnung,['Kim'])
  assert.deepEqual(neu.beitraege[0].ablehnung,['Lea'])
  assert.equal((await schreiben(a,1,'fragen',{...neu,ablehnung:[]},7)).status,200)
  const ohne={...vonAlt,beitraege:[{...beitrag,ablehnung:[]},vonAlt.beitraege[1]]}
  assert.equal((await schreiben(c,3,'fragen',ohne,8)).status,200)
  assert.deepEqual(await alt(),vonAlt)
  assert.deepEqual(await frage(),vonAlt)
  assert.equal((await schreiben(b,2,'fragen',{...ohne,verlauf:[{zeit:4,person:'Kai',abgeschlossen:true}]},9)).status,200)
})

test('Auch der Ausgangsbeitrag einer Diskussion erhält Zustimmung. Jede Person ändert nur ihre eigene',async t=>{
  const {pool,a,b,c}=await starten(t)
  const f={id:randomUUID(),titel:'Welche Aufgabe?',zeit:Date.now(),projekt:'',grund:'',person:'Kai',entwurf:'',beitraege:[],verlauf:[]}
  const frage=async()=>(await lesen(c)).daten.fragen.find(x=>x.id===f.id)
  assert.equal((await schreiben(b,2,'fragen',{...f,zustimmung:['Kai']})).status,403)
  // Bestehende Diskussionen haben noch kein Feld für die Zustimmung.
  assert.equal((await schreiben(b,2,'fragen',f)).status,200)
  assert.equal((await frage()).zustimmung,undefined)
  const hinweise=async()=>(await pool.query('SELECT count(*)::int n FROM mitte.hinweis')).rows[0].n
  const vorher=await hinweise()
  assert.equal((await schreiben(c,3,'fragen',{...f,zustimmung:['Kai']},1)).status,403)
  assert.equal((await schreiben(c,3,'fragen',{...f,zustimmung:['Lea','Lea']},1)).status,403)
  assert.equal((await schreiben(c,3,'fragen',{...f,zustimmung:'Lea'},1)).status,400)
  assert.equal((await schreiben(c,3,'fragen',{...f,zustimmung:['Lea']},1)).status,200)
  assert.equal((await schreiben(b,2,'fragen',{...f,zustimmung:['Kai']},1)).status,409)
  assert.equal((await schreiben(b,2,'fragen',{...f,zustimmung:['Kai']},2)).status,403)
  assert.equal((await schreiben(b,2,'fragen',{...f,zustimmung:['Lea','Kai']},2)).status,200)
  assert.equal((await schreiben(c,3,'fragen',{...f,zustimmung:['Kai']},3)).status,200)
  assert.equal(await hinweise(),vorher)
  // Eine ältere Oberfläche sendet das Feld beim Antworten und Abschließen nicht mit.
  const antwort={person:'Lea',inhalt:'Die erste.',zeit:Date.now(),anzahl:0,zustimmung:[]}
  assert.equal((await schreiben(c,3,'fragen',{...f,beitraege:[antwort]},4)).status,200)
  assert.deepEqual((await frage()).zustimmung,['Kai'])
  const zu={...f,beitraege:[antwort],verlauf:[{zeit:Date.now(),person:'Kim',grund:'Testlauf',ergebnis:'Erste Aufgabe'}]}
  assert.equal((await schreiben(a,1,'fragen',{...zu,zustimmung:['Kai','Kim']},5)).status,403)
  assert.equal((await schreiben(a,1,'fragen',zu,5)).status,200)
  assert.deepEqual((await frage()).zustimmung,['Kai'])
  assert.equal((await schreiben(c,3,'fragen',{...zu,zustimmung:['Kai','Lea']},6)).status,403)
})

test('Der Postausgang wiederholt fehlgeschlagene E-Mails und überspringt gesperrte Personen',async t=>{
  const {pool,a,versand,post}=await starten(t)
  const anlegen=()=>pool.query("INSERT INTO mitte.hinweis(konto,art,ziel,status) VALUES(2,'direkt','nachrichten','offen')")
  const status=async ()=>(await pool.query('SELECT status FROM mitte.hinweis ORDER BY id DESC LIMIT 1')).rows[0].status
  await anlegen()
  const fehler=postausgang(pool,{...versand,senden:async()=>{throw new Error('Test')}} ,'https://staging.mitte.de')
  await fehler()
  assert.equal(await status(),'offen')
  const senden=postausgang(pool,versand,'https://staging.mitte.de')
  await senden()
  assert.equal(post.length,0)
  await pool.query('UPDATE mitte.hinweis SET ab=now()')
  await Promise.all([senden(),postausgang(pool,versand,'https://staging.mitte.de')()])
  assert.equal(await status(),'versandt')
  assert.equal(post.length,1)
  await anlegen()
  await a('/verwaltung',{id:'2',aktion:'sperren'})
  await senden()
  assert.equal(await status(),'gesperrt')
  assert.equal(post.length,1)
})

test('Projekte starten offen. Nur mit Team und Verantwortung ist ein anderer Status möglich',async t=>{
  const {a,b,c}=await starten(t)
  const id=randomUUID()
  const neu={id,titel:'Vorhaben',ziel:''}
  assert.equal((await schreiben(b,2,'projekte',neu)).status,200)
  const offen={...neu,team:'',person:'',phase:4}
  const meinStand=await lesen(b)
  assert.deepEqual(meinStand.daten.projekte,[offen])
  assert.deepEqual(meinStand.profil.eigeneProjekte,[id])
  assert.deepEqual((await lesen(c)).profil.eigeneProjekte,[])
  const team={id:randomUUID(),name:'Technik',mitglieder:['Kai']}
  const fremd={id:randomUUID(),name:'Forschung',mitglieder:['Lea']}
  assert.equal((await schreiben(b,2,'teams',team)).status,200)
  assert.equal((await schreiben(c,3,'teams',fremd)).status,200)
  const speichern=async (wert,nr=1)=> (await schreiben(b,2,'projekte',{...offen,...wert},nr)).status
  assert.equal(await speichern({phase:0}),400)
  assert.equal(await speichern({phase:1,team:team.id}),400)
  assert.equal(await speichern({phase:2,person:'Kai'}),400)
  assert.equal(await speichern({phase:3,team:team.id,person:'Unbekannt'}),400)
  assert.equal(await speichern({phase:5,team:team.id,person:'Kai'}),400)
  assert.equal(await speichern({team:fremd.id}),403)
  assert.equal((await schreiben(c,3,'projekte',{...offen,team:fremd.id},1)).status,403)
  assert.equal((await schreiben(c,3,'projekte',{...offen,ziel:'Fremder Text'},1)).status,403)
  assert.equal((await schreiben(a,1,'projekte',{...offen,phase:3},1)).status,400)
  assert.equal(await speichern({person:'Kai'}),200)
  assert.equal(await speichern({team:team.id},2),200)
  const aktiv={team:team.id,person:'Kai',phase:0}
  assert.equal(await speichern(aktiv,3),200)
  assert.equal(await speichern({team:team.id,phase:0},4),400)
  assert.equal(await speichern({},4),403)
  assert.equal((await schreiben(a,1,'projekte',offen,4)).status,200)
  assert.deepEqual((await lesen(c)).daten.projekte,[offen])
  assert.equal(await speichern({ziel:'Ergänzung'},5),200)
})

test('Projekte erlauben lange Beschreibungen und nur bekannte Symbole',async t=>{
  const {a}=await starten(t)
  const team={id:randomUUID(),name:'Technik',mitglieder:['Kim']}
  assert.equal((await schreiben(a,1,'teams',team)).status,200)
  const projekt={id:randomUUID(),titel:'Projekt',phase:0,team:team.id,person:'Kim',
    ziel:'x'.repeat(100005)+'Ende',symbol:'code'}
  assert.equal((await schreiben(a,1,'projekte',{...projekt,symbol:'fremd'})).status,400)
  assert.equal((await schreiben(a,1,'projekte',projekt)).status,200)
  const gespeichert=(await lesen(a)).daten.projekte.find(p=>p.id===projekt.id)
  assert.equal(gespeichert.symbol,projekt.symbol)
  assert.equal(gespeichert.ziel,projekt.ziel)
})

test('Nur das zuständige Team kann sein Projekt ändern. Artikelhistorie ist unveränderlich',async t=>{
  const {a,b,c}=await starten(t)
  const team={id:randomUUID(),name:'Technik',mitglieder:['Kai']}
  assert.equal((await schreiben(b,2,'teams',team)).status,200)
  assert.equal((await schreiben(c,3,'teams',{...team,mitglieder:['Lea']},1)).status,403)
  const projekt={id:randomUUID(),titel:'Projekt',phase:0,team:team.id,person:'Kai',ziel:''}
  assert.equal((await schreiben(b,2,'projekte',projekt)).status,200)
  assert.equal((await schreiben(c,3,'projekte',{...projekt,phase:2},1)).status,403)
  assert.equal((await schreiben(a,1,'projekte',{...projekt,phase:2},1)).status,200)
  const f={id:randomUUID(),person:'Kai',zeit:Date.now(),titel:'Anleitung',inhalt:'Fassung eins'}
  const d={id:randomUUID(),fassungen:[f]}
  assert.equal((await schreiben(b,2,'dokumente',d)).status,200)
  const neu={...f,id:randomUUID(),person:'Lea',inhalt:'Fassung zwei'}
  assert.equal((await schreiben(c,3,'dokumente',{...d,fassungen:[neu]},1)).status,403)
  assert.equal((await schreiben(c,3,'dokumente',{...d,fassungen:[f,neu]},1)).status,200)
})

test('Artikel benachrichtigen pro Fassung nur neu erwähnte Mitglieder mit einem Link zum Artikel',async t=>{
  const {a,b,c,post,ausgang}=await starten(t)
  const artikel={id:randomUUID(),fassungen:[]}
  const speichern=async inhalt=>{
    const fassung=artikel.fassungen.length
    artikel.fassungen.push({id:randomUUID(),person:'Kim',zeit:Date.now(),titel:'Anleitung',inhalt})
    assert.equal((await schreiben(a,1,'dokumente',artikel,fassung)).status,200)
    await ausgang.warten()
  }
  const ziel='wissen/'+artikel.id
  await speichern('Bitte prüfen, [@Kai](/os/mitglieder/2) und @Kai. Beispiel: `@Lea`')
  assert.deepEqual(post.map(m=>m.mail),[zweite])
  const hinweis=(await lesen(b)).profil.hinweise[0]
  assert.equal(hinweis.ziel,ziel)
  const kurz='/api/stand?posteingang=1'
  const {hinweise}=await (await b(kurz)).json()
  assert.deepEqual(hinweise,[{id:hinweis.id,art:'erwaehnung',ziel}])
  assert.deepEqual((await (await c(kurz)).json()).hinweise,[])
  assert.ok(post[0].text.includes('/os/'+ziel))
  assert.equal((await lesen(c)).profil.hinweise.length,0)
  await speichern('Danke @Kai. Siehe [@Lea](/os/wissen/'+artikel.id+').')
  assert.equal(post.length,1)
  await speichern('Danke @Kai. Bitte ergänzen, [@Lea](/os/mitglieder/3).')
  assert.deepEqual(post.map(m=>m.mail),[zweite,dritte])
  assert.equal((await lesen(c)).profil.hinweise[0].ziel,ziel)
  assert.equal((await lesen(a)).profil.hinweise.length,0)
})

test('Artikelkommentare bleiben über Fassungen hinweg erhalten und nur der Verfasser darf sie bearbeiten',async t=>{
  const {a,b,c}=await starten(t)
  const f={id:randomUUID(),person:'Kim',zeit:Date.now(),titel:'Anleitung',inhalt:'Anfang'}
  const alt={id:randomUUID(),fassungen:[f]}
  const speichern=async (dokument,fassung=1)=>(await schreiben(b,2,'dokumente',dokument,fassung)).status
  assert.equal((await schreiben(a,1,'dokumente',alt)).status,200)
  const beitrag={person:'Kai',zeit:Date.now(),inhalt:'Bitte ergänzen, @Lea.'}
  for (const [k,status] of [[{person:'Kim'},403],[{inhalt:'  '},400],[{inhalt:'x'.repeat(100001)},400]]) {
    assert.equal(await speichern({...alt,kommentare:[{...beitrag,...k}]}),status)
  }
  const artikel={...alt,kommentare:[beitrag]}
  assert.equal(await speichern(artikel),200)
  const stand=await lesen(a)
  assert.deepEqual(stand.daten.dokumente,[artikel])
  assert.equal(stand.profil.hinweise[0].ziel,'wissen/'+artikel.id+'/kommentare?kommentar=1')
  assert.equal((await lesen(c)).profil.hinweise[0].betreff,'Du wurdest erwähnt')
  assert.equal((await lesen(b)).profil.hinweise.length,0)
  assert.equal(await speichern(alt,2),403)
  assert.equal(await speichern({...artikel,kommentare:[]},2),403)
  assert.equal(await speichern({...artikel,kommentare:[{...beitrag,inhalt:'Ersetzt'}]},2),403)
  const neu={...f,id:randomUUID(),inhalt:'Überarbeitet'}
  const ergaenzt={...artikel,fassungen:[f,neu]}
  assert.equal((await schreiben(a,1,'dokumente',ergaenzt,1)).status,409)
  assert.equal((await schreiben(a,1,'dokumente',ergaenzt,2)).status,200)
  assert.deepEqual((await lesen(b)).daten.dokumente,[ergaenzt])
  assert.equal((await lesen(a)).profil.hinweise.length,1)
  const korrektur={...ergaenzt,kommentare:[{...beitrag,inhalt:'Bitte ergänzen, @Lea und @Kim.',bearbeitet:true}]}
  assert.equal((await schreiben(a,1,'dokumente',korrektur,3)).status,403)
  assert.equal(await speichern(korrektur,3),200)
  assert.deepEqual((await lesen(a)).daten.dokumente,[korrektur])
  assert.equal((await lesen(c)).profil.hinweise.length,1)
  assert.equal((await lesen(a)).profil.hinweise[0].betreff,'Du wurdest erwähnt')
})

test('Die Verwaltung kann offene Einladungen erneut senden. Die Versandfreigabe bleibt erforderlich',async t=>{
  const {a,browser,pool,post,versand,ursprung}=await starten(t)
  const ziel='/api/einladung'
  const kontakt={mail:'einladung@example.org'}
  assert.equal((await browser()(ziel)).status,401)
  assert.equal((await a(ziel,kontakt)).status,403)
  assert.equal((await a(ziel,kontakt,1,'https://example.org')).status,403)
  assert.equal((await a(ziel,{mail:zweite},1)).status,409)
  assert.equal((await a(ziel,{mail:'fremd@example.invalid'},1)).status,422)
  const vorschau=await (await a(ziel)).text()
  assert.match(vorschau,/Kim lädt dich ein/)
  assert.match(vorschau,/mitte-os.png/)
  assert.ok(vorschau.includes(ursprung+'/einladung'))
  assert.equal(post.length,0)
  assert.equal((await a(ziel,kontakt,1)).status,204)
  assert.equal((await a(ziel,kontakt,1)).status,429)
  assert.equal(post.length,1)
  assert.equal(post[0].html,vorschau)
  assert.ok(post[0].text.includes(ursprung+'/einladung'))
  assert.equal(post[0].mail,kontakt.mail)
  assert.equal((await browser()('/einladung',kontakt)).status,200)
  assert.match(post.at(-1).text,/\d{6}/)
  versand.senden=async()=>{throw new Error('Simulierter Ausfall')}
  assert.equal((await a(ziel,{mail:'ausfall@example.org'},1)).status,503)
  assert.equal((await pool.query("SELECT id FROM mitte.konto WHERE mail='ausfall@example.org'")).rowCount,0)
})

test('Mitglieder versenden eigene Einladungen ohne Verwaltungsrechte oder Auskünfte über fremde Adressen',async t=>{
  const {a,b,c,browser,post,pool}=await starten(t)
  const ziel='/api/einladung'
  const kontakt={mail:'einladen@example.org'}
  assert.equal((await browser()(ziel,kontakt,2)).status,401)
  assert.equal((await b('/verwaltung')).status,403)
  assert.equal((await b('/verwaltung',{aktion:'einladen',...kontakt})).status,403)
  assert.equal((await b(ziel,kontakt,1)).status,401)
  assert.equal((await b(ziel,kontakt,2,'https://example.org')).status,403)
  assert.equal((await b(ziel,{mail:'test@example.invalid'},2)).status,422)
  const vorschau=await (await b(ziel)).text()
  assert.match(vorschau,/Kai lädt dich ein/)
  assert.equal(post.length,0)
  assert.equal((await b(ziel,{...kontakt,eingeladen_von:1,verwaltung:true},2)).status,204)
  assert.equal(post[0].html,vorschau)
  assert.equal(post[0].mail,kontakt.mail)
  assert.equal((await b(ziel,kontakt,2)).status,204)
  assert.equal(post.length,1)
  await pool.query("UPDATE mitte.konto SET eingeladen_am=now()-interval '2 minutes' WHERE mail=$1",[kontakt.mail])
  assert.equal((await c(ziel,kontakt,3)).status,204)
  assert.equal((await b(ziel,{mail},2)).status,204)
  await a('/verwaltung',{aktion:'sperren',id:3})
  assert.equal((await b(ziel,{mail:dritte},2)).status,204)
  assert.equal((await c(ziel,kontakt,3)).status,401)
  assert.equal(post.length,1)
  assert.equal((await b(ziel,kontakt,2)).status,204)
  assert.equal(post.length,2)
  const gast=browser()
  await gast('/einladung',kontakt)
  const code=post.at(-1).text.match(/\d{6}/)[0]
  assert.equal((await gast('/einladung',{...kontakt,code})).status,303)
  assert.equal((await gast('/einladung/abschliessen',{...kontakt,name:'Lina',passwort})).status,303)
  assert.deepEqual((await holen(b,2)).einladungen,[{name:'Lina',von:'Kai'}])
  assert.equal((await pool.query('SELECT verwaltung FROM mitte.konto WHERE mail=$1',[kontakt.mail])).rows[0].verwaltung,false)
})

const linkziel='/api/einladungslink'
const holen=async (b,id,daten={})=>{
  const r=await b(linkziel,daten,id)
  assert.equal(r.status,200)
  const antwort=await r.json()
  return {...antwort,link:new URL(antwort.link).hash.slice(1)}
}
test('Jedes Mitglied hat einen eigenen wiederverwendbaren Link. Nur die Verwaltung sieht alle Zuordnungen',async t=>{
  const {a,b,c,browser,post,pool}=await starten(t)
  assert.equal((await browser()(linkziel)).status,401)
  assert.equal((await b(linkziel,{})).status,403)
  assert.equal((await b(linkziel,{},1)).status,401)
  assert.equal((await b(linkziel,{},2,'https://example.org')).status,403)
  const {link}=await holen(b,2)
  assert.match(link,/^[\w-]{32}$/)
  assert.equal((await holen(b,2)).link,link)
  assert.notEqual((await holen(c,3)).link,link)
  assert.ok(!JSON.stringify(await lesen(a)).includes(link))
  assert.equal((await browser()('/einladung',{link:'x'.repeat(32)})).status,410)
  assert.equal((await browser()('/passwort',{link,mail})).status,400)
  assert.equal((await browser()('/einladung',{link,mail:'test@example.invalid'})).status,422)
  assert.equal(post.length,0)
  for (const name of ['Jan','Ida']) {
    const gast=browser()
    const ziel=name.toLowerCase()+'@example.org'
    assert.match(await (await gast('/einladung',{link})).text(),/Kai<\/strong> lädt dich zu MITTE OS ein/)
    const daten={link,mail:ziel}
    await gast('/einladung',daten)
    const code=post.at(-1).text.match(/\d{6}/)[0]
    assert.match(post.at(-1).html,/E-Mail bestätigen/)
    assert.ok(post.at(-1).html.includes('>'+code+'<'))
    assert.ok(!post.at(-1).html.includes(link))
    assert.equal((await pool.query('SELECT id FROM mitte.konto WHERE mail=$1',[ziel])).rowCount,0)
    assert.equal((await gast('/einladung',{mail:ziel,code})).status,401)
    assert.equal((await gast('/einladung',{...daten,link:(await holen(c,3)).link,code})).status,401)
    const fehler=await gast('/einladung',{...daten,code:'000000'})
    assert.equal(fehler.status,401)
    assert.ok((await fehler.text()).includes(link))
    assert.equal((await gast('/einladung',{...daten,code})).status,303)
    assert.equal((await gast('/einladung',{...daten,code})).status,401)
    assert.equal((await gast('/passwort/abschliessen')).status,401)
    assert.equal((await gast('/einladung/abschliessen',{mail:ziel,name,passwort,eingeladen_von:3,verwaltung:true})).headers.get('location'),'/zweiter-faktor')
    assert.equal((await gast('/api/stand')).status,401)
    assert.equal((await gast('/zweiter-faktor',{code:'123456'})).status,303)
    assert.equal((await lesen(gast)).profil.verwaltung,false)
  }
  const erwartet=[{name:'Ida',von:'Kai'},{name:'Jan',von:'Kai'}]
  assert.deepEqual((await holen(b,2)).einladungen,erwartet)
  assert.deepEqual((await holen(c,3)).einladungen,[])
  assert.deepEqual((await holen(a,1)).einladungen.slice(0,2),erwartet)
  assert.match(await (await a('/verwaltung')).text(),/Eingeladen von Kai/)
  assert.equal((await pool.query('SELECT * FROM mitte.linkcode')).rowCount,0)
})

test('Über einen Link können nur neue und noch offene Konten beitreten. Kein Versand an registrierte oder gesperrte Personen',async t=>{
  const {a,b,browser,pool,post}=await starten(t)
  const {link}=await holen(b,2)
  const gast=browser()
  await a('/verwaltung',{aktion:'sperren',id:3})
  for (const mail of [zweite,dritte]) await gast('/einladung',{mail,link})
  assert.equal(post.length,0)
  const ziel='auchpermail@example.org'
  await a('/verwaltung',{aktion:'einladen',mail:ziel})
  await gast('/einladung',{mail:ziel,link})
  assert.equal(post.length,1)
  await gast('/einladung',{mail:ziel,link,code:post[0].text.match(/\d{6}/)[0]})
  const ok=await gast('/einladung/abschliessen',{mail:ziel,name:'Leonie',passwort})
  assert.equal(ok.headers.get('location'),'/zweiter-faktor')
  assert.deepEqual((await holen(b,2)).einladungen,[{name:'Leonie',von:'Kai'}])
  assert.equal((await pool.query('SELECT eingeladen_von FROM mitte.konto WHERE mail=$1',[dritte])).rows[0].eingeladen_von,1)
})

test('Linkwechsel und Sperre entwerten alte Links und laufende Anmeldungen',async t=>{
  const {a,b,browser,pool,post}=await starten(t)
  const {link}=await holen(b,2)
  const gast=browser()
  const daten={mail:'neu@example.org',link}
  await gast('/einladung',daten)
  const code=post[0].text.match(/\d{6}/)[0]
  await gast('/einladung',{...daten,code})
  const neu=await holen(b,2,{ersetzen:link})
  assert.notEqual(neu.link,link)
  assert.equal((await b(linkziel,{ersetzen:link},2)).status,409)
  assert.equal((await gast('/einladung',daten)).status,410)
  assert.equal((await gast('/einladung/abschliessen',{mail:daten.mail,name:'Neu',passwort})).status,401)
  assert.equal((await pool.query('SELECT id FROM mitte.konto WHERE mail=$1',[daten.mail])).rowCount,0)
  await a('/verwaltung',{aktion:'sperren',id:2})
  assert.equal((await gast('/einladung',{link:neu.link})).status,410)
  await a('/verwaltung',{aktion:'aktivieren',id:2})
  assert.equal((await gast('/einladung',{link:neu.link})).status,410)
  assert.equal(post.length,1)
})

test('Mitglieder antworten auch auf abgeschlossene Tickets. Nur Autor und Verwaltung ändern den Status',async t=>{
  const {a,b,c,browser}=await starten(t)
  const ticket={id:randomUUID(),titel:'Karte',art:'wunsch',zeit:Date.now(),inhalt:'Orte anzeigen',person:'Kai',kommentare:[],erledigt:false}
  const senden=(wer,n,t,f=0,bilder=[])=>schreiben(wer,n,'feedback',t,f,bilder)
  assert.equal((await senden(c,3,ticket)).status,403)
  const datei={id:'1234567890123456',format:'video/mp4',inhalt:Buffer.from('kein Video').toString('base64')}
  assert.equal((await senden(b,2,{...ticket,inhalt:'![Test](video:'+datei.id+')'},0,[datei])).status,400)
  assert.equal((await senden(b,2,ticket)).status,200)
  assert.equal((await browser()('/api/stand')).status,401)
  assert.deepEqual((await lesen(c)).daten.feedback,[ticket])
  assert.equal((await lesen(a)).profil.hinweise[0].ziel,'feedback/'+ticket.id)
  assert.equal((await senden(c,3,{...ticket,erledigt:true},1)).status,403)
  assert.equal((await senden(a,1,{...ticket,titel:'Anderer Titel'},1)).status,403)
  ticket.erledigt=true
  assert.equal((await senden(a,1,ticket,1)).status,200)
  ticket.kommentare.push({zeit:Date.now(),person:'Lea',inhalt:'Gute Idee!'})
  assert.equal((await senden(c,3,ticket,2)).status,200)
  assert.deepEqual((await lesen(b)).daten.feedback[0].kommentare,ticket.kommentare)
  assert.equal((await lesen(b)).profil.hinweise[0].ziel,'feedback/'+ticket.id+'?kommentar=1')
  assert.equal((await senden(b,2,{...ticket,kommentare:[]},3)).status,403)
  assert.equal((await senden(b,2,{...ticket,erledigt:false},3)).status,200)
  const bild='/api/bilder/'+(await lesen(a)).daten.konten.find(k=>k.name==='Kai').foto
  assert.equal((await c(bild)).status,200)
  await a('/verwaltung',{aktion:'sperren',id:2})
  assert.equal((await c(bild)).status,404)
})

test('Profiländerungen betreffen nur das eigene Konto und nur die geänderten Felder',async t=>{
  const {a,b,browser,post,dateien,pool}=await starten(t)
  const vorher=(await lesen(a)).daten.konten[0]
  const bilder=dateien.size
  const standort=ort=>registrierung({ort,alterOrt:vorher.ort,foto:null})
  const foto=()=>registrierung({ort:null,altesFoto:vorher.foto})
  assert.equal((await browser()('/api/profil',foto(),1)).status,401)
  assert.equal((await b('/api/profil',foto(),1)).status,401)
  assert.equal((await a('/api/profil',standort('Ulm'),1,'https://example.org')).status,403)
  const fremd=standort('Ulm')
  fremd.set('konto','2')
  assert.equal((await a('/api/profil',fremd,1)).status,400)
  for (const wert of ['  ','x'.repeat(61)]) assert.equal((await a('/api/profil',standort(wert),1)).status,400)
  const kaputt=standort('Ulm')
  kaputt.set('foto',new Blob(['Kein Bild'],{type:'image/png'}))
  kaputt.set('altesFoto',vorher.foto)
  assert.equal((await a('/api/profil',kaputt,1)).status,400)
  assert.deepEqual((await lesen(a)).daten.konten[0],vorher)

  const adresse='/api/bilder/'+vorher.foto
  assert.equal((await b(adresse)).status,200)
  const parallel=await Promise.all([a('/api/profil',standort('  Ulm  '),1),a('/api/profil',foto(),1)])
  assert.deepEqual(parallel.map(r=>r.status),[200,200])
  const [neu,andere]=(await lesen(b)).daten.konten
  assert.equal(neu.ort,'Ulm')
  assert.notEqual(neu.foto,vorher.foto)
  assert.deepEqual(neu,{...vorher,ort:'Ulm',foto:neu.foto})
  assert.equal(andere.ort,'Leipzig')
  assert.equal((await b(adresse)).status,404)
  assert.equal((await b('/api/bilder/'+neu.foto)).headers.get('content-type'),'image/jpeg')
  assert.equal((await a('/api/profil',foto(),1)).status,409)
  assert.equal((await a('/api/profil',standort('Bonn'),1)).status,409)
  assert.deepEqual((await lesen(a)).daten.konten[0],neu)
  const aendern=(beitrag,alterBeitrag='')=>a('/api/profil',registrierung({beitrag,alterBeitrag,ort:null,foto:null}),1)
  assert.equal((await aendern('a'.repeat(301))).status,400)
  assert.equal((await aendern('Redaktion')).status,200)
  assert.equal((await lesen(b)).daten.konten[0].beitrag,'Redaktion')
  assert.equal((await aendern('Forschung')).status,409)
  assert.equal((await aendern('','Redaktion')).status,200)
  assert.equal((await lesen(b)).daten.konten[0].beitrag,'')
  assert.equal(dateien.size,bilder)
  assert.equal(post.length,0)
  assert.equal((await pool.query("SELECT count(*)::int AS zahl FROM mitte.eintrag WHERE bereich='profil' AND autor=1")).rows[0].zahl,1)
})

test('Kontaktangaben sind freiwillig, für Mitglieder sichtbar und nur im eigenen Profil änderbar',async t=>{
  const {a,b,browser,pool}=await starten(t)
  const senden=(wer,werte,id=1)=>wer('/api/profil',registrierung({ort:null,foto:null,...werte}),id)
  const kim=async wer=>(await lesen(wer)).daten.konten[0]
  const vorher=await kim(b)
  assert.equal('kontakt' in vorher,false)
  const werte={instagram:'@kim','bisher-instagram':'',kontaktmail:'hallo@example.org','bisher-kontaktmail':'',
    webseite1:'example.org','bisher-webseite1':''}
  assert.equal((await senden(browser(),werte)).status,401)
  assert.equal((await senden(b,werte)).status,401)
  assert.equal((await senden(a,{...werte,konto:'2'})).status,400)
  assert.equal((await senden(a,{...werte,webseite3:'example.net','bisher-webseite3':''})).status,400)
  assert.equal((await senden(a,{x:'https://example.org/kim','bisher-x':''})).status,400)
  assert.deepEqual(await kim(b),vorher)

  assert.equal((await senden(a,werte)).status,200)
  const kontakt={instagram:'https://www.instagram.com/kim',kontaktmail:'hallo@example.org',webseite1:'https://example.org/'}
  assert.deepEqual(await kim(b),{...vorher,kontakt})
  assert.equal(JSON.stringify((await lesen(b)).daten).includes(mail),false)
  assert.equal((await senden(a,{instagram:'andere','bisher-instagram':''})).status,409)

  // Ältere Programme senden nur die bisherigen Felder.
  assert.equal((await senden(a,{ort:'Ulm',alterOrt:vorher.ort,beitrag:'Redaktion',alterBeitrag:vorher.beitrag})).status,200)
  assert.deepEqual((await kim(b)).kontakt,kontakt)
  const parallel=await Promise.all([senden(a,{github:'kim','bisher-github':''}),senden(a,{telefon:'030 1234567','bisher-telefon':''})])
  assert.deepEqual(parallel.map(r=>r.status),[200,200])
  assert.deepEqual((await kim(b)).kontakt,{...kontakt,github:'https://github.com/kim',telefon:'030 1234567'})
  const alles=(await kim(a)).kontakt
  assert.equal((await senden(a,Object.fromEntries(Object.entries(alles).flatMap(([k,w])=>[[k,''],['bisher-'+k,w]])))).status,200)
  assert.equal('kontakt' in await kim(b),false)

  await pool.query("DELETE FROM mitte.bild WHERE bereich='profil' AND eintrag IN (SELECT id FROM mitte.eintrag WHERE autor=2)")
  await pool.query("DELETE FROM mitte.eintrag WHERE bereich='profil' AND autor=2")
  assert.equal((await senden(b,{github:'kai','bisher-github':''},2)).status,200)
  assert.deepEqual((await lesen(a)).daten.konten[1].kontakt,{github:'https://github.com/kai'})
})

test('Bestehendes Konto ohne Profileintrag kann zuerst ein Foto ergänzen',async t=>{
  const {a,b,pool}=await starten(t)
  await pool.query("DELETE FROM mitte.bild WHERE bereich='profil' AND eintrag IN (SELECT id FROM mitte.eintrag WHERE autor=1)")
  await pool.query("DELETE FROM mitte.eintrag WHERE bereich='profil' AND autor=1")
  await pool.query("UPDATE mitte.konto SET ort='' WHERE id=1")
  const r=await a('/api/profil',registrierung({ort:null,altesFoto:''}),1)
  assert.equal(r.status,200)
  const foto=(await r.json()).foto
  assert.equal((await b('/api/bilder/'+foto)).status,200)
  assert.equal((await a('/api/profil',registrierung({ort:'Bonn',alterOrt:'',foto:null}),1)).status,200)
  const person=(await lesen(b)).daten.konten[0]
  assert.equal(person.foto,foto)
  assert.equal(person.ort,'Bonn')
})
test('Die Textvorschau gehört nur dem Empfänger und wirkt auch nach einem fehlgeschlagenen Versuch',async t=>{
  const {a,b,c,pool,post,versand,ausgang}=await starten(t)
  const ziel='/api/mailvorschau'
  assert.equal((await lesen(c)).profil.mailvorschau,true)
  assert.equal((await b(ziel,{aktiv:false},3)).status,401)
  assert.equal((await c(ziel,{aktiv:'false'},3)).status,400)
  const m={id:randomUUID(),von:'Kai',an:'Lea',inhalt:'Nur für Lea',zeit:Date.now(),gelesen:[]}
  const senden=versand.senden
  versand.senden=async()=>{throw new Error('Simulierter Ausfall')}
  assert.equal((await schreiben(b,2,'nachrichten',m)).status,200)
  await ausgang()
  const offen=(await pool.query('SELECT kontext,status FROM mitte.hinweis')).rows[0]
  assert.equal(offen.status,'offen')
  assert.deepEqual(offen.kontext,{autor:2,nachricht:m.id})
  assert.equal((await c(ziel,{aktiv:false},3)).status,200)
  assert.equal((await lesen(c)).profil.mailvorschau,false)
  assert.equal((await lesen(b)).profil.mailvorschau,true)
  assert.ok(!(await lesen(a)).daten.konten.some(k=>'mailvorschau' in k))
  versand.senden=senden
  await pool.query("UPDATE mitte.hinweis SET ab=now()")
  await ausgang()
  assert.equal(post.length,1)
  assert.equal(post[0].mail,dritte)
  assert.match(post[0].html,/Kai/)
  assert.match(post[0].html,/cid:profil@mitte.de/)
  assert.ok(post[0].optionen.hinweis)
  assert.doesNotMatch(post[0].html+post[0].text,/Nur für Lea/)
  assert.equal((await pool.query('SELECT kontext FROM mitte.hinweis')).rows[0].kontext,null)
  // Selbst ein falsch zugeordneter Versandauftrag darf die Nachricht nicht weitergeben.
  await pool.query("INSERT INTO mitte.hinweis(konto,art,ziel,status,kontext) VALUES(1,'direkt','nachrichten','offen',$1)",[offen.kontext])
  await ausgang()
  assert.equal(post.length,1)
  assert.equal((await pool.query('SELECT status FROM mitte.hinweis WHERE konto=1')).rows[0].status,'gesperrt')
})

test('Ein fehlendes Profilfoto verhindert weder den Kommentar noch den Link zur passenden Stelle',async t=>{
  const {a,b,pool,post,ausgang,speicher}=await starten(t)
  const auftrag=aufgabe()
  assert.equal((await schreiben(a,1,'aufgaben',auftrag)).status,200)
  await ausgang()
  assert.equal(post.length,1)
  assert.match(post[0].html,/MIT-01/)
  assert.match(post[0].text,/Kim hat dir diese Aufgabe zugewiesen/)
  assert.match(post[0].text,/Priorität · Normal/)
  speicher.lesen=async()=>{throw new Error('Foto nicht verfügbar')}
  auftrag.kommentare=['Erster Beitrag','Zweiter Beitrag'].map(inhalt=>({inhalt,person:'Kai',zeit:Date.now()}))
  assert.equal((await schreiben(b,2,'aufgaben',auftrag,1)).status,200)
  await ausgang()
  // Der zweite Kommentar wartet auf die gemeinsame Mail. Allein behält er die ausführliche Vorlage.
  assert.equal(post.length,2)
  assert.equal((await pool.query("UPDATE mitte.hinweis SET ab=now() WHERE status='offen' AND ab>now()+interval '29 minutes'")).rowCount,1)
  await ausgang()
  assert.equal(post.length,3)
  for (const [i,brief] of post.slice(1).entries()) {
    assert.equal(brief.mail,mail)
    assert.ok(brief.html.includes(auftrag.kommentare[i].inhalt))
    assert.ok(brief.html.includes('?kommentar='+(i+1)))
    assert.match(brief.html,/>K<\/div>/)
    assert.doesNotMatch(brief.html,/cid:/)
    assert.equal(brief.optionen.foto,undefined)
  }
})

test('Ein Antwortverweis übersteht Korrekturen, Likes und erneutes Laden ohne Textkopie',async t=>{
  const {a,b,pool}=await starten(t)
  const f={id:randomUUID(),titel:'Wer testet?',person:'Kim',zeit:Date.now(),grund:'',
    projekt:'',entwurf:'',verlauf:[],beitraege:[]}
  assert.equal((await schreiben(a,1,'fragen',f)).status,200)
  const original={person:'Kim',zeit:Date.now(),inhalt:'Wer hat Zeit?',anzahl:0,zustimmung:[]}
  f.beitraege.push(original)
  assert.equal((await schreiben(a,1,'fragen',f,1)).status,200)
  const antwort={...original,person:'Kai',inhalt:'Morgen!',antwortAuf:1}
  f.beitraege.push(antwort)
  assert.equal((await schreiben(b,2,'fragen',f,2)).status,200)
  Object.assign(original,{inhalt:'Wer kann morgen testen?',bearbeitet:true})
  antwort.zustimmung=['Kim']
  assert.equal((await schreiben(a,1,'fragen',f,3)).status,200)
  const {inhalt,zusatz}=(await pool.query('SELECT inhalt,zusatz FROM mitte.eintrag WHERE id=$1',[f.id])).rows[0]
  assert.ok(!('antwortAuf' in inhalt.beitraege[1]))
  assert.deepEqual(zusatz.antworten,[[1,1]])
  assert.deepEqual((await lesen(b)).daten.fragen,[f])
})

test('v0.1 kann gemeinsame Inhalte bearbeiten, ohne Merkmale von v0.2 zu verlieren',async t=>{
  const {a,pool}=await starten(t)
  const zeit=Date.now()
  const hilfe={faehigkeiten:'Testen',aufwand:'20 Minuten',kontakt:'Kim',einstieg:true,zeit}
  const x={...aufgabe(),hilfe}
  const f={id:randomUUID(),titel:'Hallo',person:'Kim',zeit,grund:'Ich bin Kim',vorstellung:true,
    projekt:'',entwurf:'',verlauf:[],beitraege:[]}
  assert.equal((await schreiben(a,1,'fragen',f)).status,200)
  assert.equal((await schreiben(a,1,'aufgaben',x)).status,200)
  const kommentar={person:'Kim',zeit,inhalt:'Erste Fassung'}
  x.kommentare.push(kommentar)
  assert.equal((await schreiben(a,1,'aufgaben',x,1)).status,200)
  Object.assign(kommentar,{inhalt:'Zweite Fassung',bearbeitet:true})
  assert.equal((await schreiben(a,1,'aufgaben',x,2)).status,200)
  const alt=async id=>(await pool.query('SELECT inhalt FROM mitte.eintrag WHERE id=$1',[id])).rows[0].inhalt
  assert.ok(!('vorstellung' in await alt(f.id)))
  const wert=await alt(x.id)
  assert.ok(!('hilfe' in wert))
  assert.deepEqual(wert.kommentare,[{person:'Kim',zeit:kommentar.zeit,inhalt:'Zweite Fassung'}])
  wert.kommentare.push({person:'Kai',zeit:zeit+1,inhalt:'Ich helfe mit.'})
  await pool.query('UPDATE mitte.eintrag SET inhalt=$1,fassung=fassung+1 WHERE id=$2',[wert,x.id])
  const {daten}=await lesen(a)
  assert.deepEqual(daten.fragen,[f])
  assert.deepEqual(daten.aufgaben,[{...x,kommentare:[kommentar,wert.kommentare[1]]}])
  delete x.hilfe
  x.kommentare=wert.kommentare
  x.kommentare[0]=kommentar
  assert.equal((await schreiben(a,1,'aufgaben',x,4)).status,200)
  assert.deepEqual((await lesen(a)).daten.aufgaben,[x])
})
