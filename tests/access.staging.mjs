import { reportGuardReady } from '../apps/staging/service.mjs'
import { registration } from './profile.mjs'
import { examplePdf } from './pdf.mjs'
import sharp from 'sharp'
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { testEnvironment } from './test-environment.mjs'
import { onSignIn, revision } from '../apps/staging/participation.mjs'
import { outbox } from '../apps/staging/outbox.mjs'

const password=randomUUID()
const mail='kim@example.org'
const second='kai@example.org'
const third='lea@example.org'

test('Without Supabase keys, sign-in, data and outbox stay blocked',async t=>{
  const {browser,post: mails}=await testEnvironment(t,0,true)
  const b=browser()
  assert.equal(await (await b('/gesundheit')).text(),'Einrichtung läuft')
  assert.equal((await b('/api/stand')).status,503)
  assert.equal((await b('/einladung',{mail})).status,503)
  assert.equal(mails.length,0)
})

test('The application does not trigger a registration, even for already approved addresses',async t=>{
  const {browser,post: mails,pool}=await testEnvironment(t)
  const guest=browser()
  await pool.query('INSERT INTO mitte.konto(mail,verwaltung) VALUES($1,true)',[mail])
  const reply=await guest('/registrieren?weiter=/os/')
  assert.equal(reply.status,200)
  const page=await reply.text()
  assert.match(page,/internen Testphase/)
  assert.match(page,/mailto:christian@mitte\.de/)
  assert.doesNotMatch(page,/<form|<input|href="\/einladung"/)
  for (const route of ['/registrieren','/registrieren/','/registrieren/abschliessen']) {
    assert.equal((await guest(route,{mail})).status,403)
  }
  assert.equal((await guest('/registrieren/abschliessen')).status,403)
  assert.equal(mails.length,0)
  assert.equal((await pool.query('SELECT * FROM mitte.einmal')).rowCount,0)
})

async function launch(t) {
  const u=await testEnvironment(t)
  await u.pool.query('INSERT INTO mitte.konto(mail,verwaltung) VALUES($1,true)',[mail])
  const signIn=async (b,mail,name)=>{
    const r=await b('/einladung',{mail})
    assert.equal(r.status,200)
    const code=u.post.at(-1).text.match(/\d{6}/)[0]
    assert.equal((await b('/einladung',{mail,code})).headers.get('location'),'/einladung/abschliessen')
    assert.equal((await b('/einladung/abschliessen',{mail,name,passwort: password})).headers.get('location'),'/zweiter-faktor')
    assert.equal((await b('/api/stand')).status,401)
    const ok=await b('/zweiter-faktor',{code:'123456'})
    assert.equal(ok.headers.get('location'),'/os/')
  }
  const a=u.browser(),b=u.browser(),c=u.browser()
  await signIn(a,mail,'Kim')
  for (const [address,name,browser] of [[second,'Kai',b],[third,'Lea',c]]) {
    assert.equal((await a('/verwaltung',{aktion:'einladen',mail:address})).status,303)
    await signIn(browser,address,name)
  }
  u.post.length=0
  return {...u,a,b,c}
}
test('For a contribution without photo approval, the initial from the public name is enough',async t=>{
  const {browser,speicher: storage}=await launch(t)
  const guest=browser()
  const retrieval=t.mock.method(storage,'lesen')
  const image=await guest('/updates/mitwirkende/arthurliebhardt.webp')
  assert.equal(image.status,200)
  const data=sharp(Buffer.from(await image.arrayBuffer()))
  const {format,width,height}=await data.metadata()
  assert.deepEqual([format,width,height],['webp',96,96])
  assert.ok((await data.stats()).channels.some(k=>k.stdev>10))
  assert.equal(retrieval.mock.callCount(),0)
})

test('Only linked contributors with a public contribution have a current small portrait',async t=>{
  const {a,browser,pool,speicher: storage}=await launch(t)
  const guest=browser()
  const data=await (await guest('/updates/stand.json')).json()
  const identifier=Object.keys(data.namen)[0].toLowerCase()
  const route='/updates/mitwirkende/'+identifier+'.webp'
  const before=(await read(a)).daten.konten[0]
  assert.equal((await guest(route)).status,404)
  assert.equal((await guest('/api/bilder/'+before.foto)).status,401)
  assert.equal((await guest(route,{})).status,405)
  await pool.query("UPDATE mitte.konto SET beitragskonto='nur-intern' WHERE id=2")
  assert.equal((await guest('/updates/mitwirkende/nur-intern.webp')).status,404)
  await pool.query('UPDATE mitte.konto SET beitragskonto=$1 WHERE id=1',[identifier])
  await assert.rejects(pool.query('UPDATE mitte.konto SET beitragskonto=$1 WHERE id=2',[identifier]),{code:'23505'})
  const retrieval=t.mock.method(storage,'lesen')
  const image=async visit=>{
    const r=await visit(route)
    assert.equal(r.status,200)
    assert.equal(r.headers.get('content-type'),'image/webp')
    assert.equal(r.headers.has('set-cookie'),false)
    return Buffer.from(await r.arrayBuffer())
  }
  const [old,second]=await Promise.all([image(guest),image(a)])
  assert.deepEqual(old,second)
  assert.equal(retrieval.mock.callCount(),1)
  const meta=await sharp(old).metadata()
  assert.deepEqual([meta.width,meta.height,meta.format,meta.exif],[96,96,'webp',undefined])
  const fresh=await sharp({create:{width:128,height:128,channels:3,background:'red'}}).png().toBuffer()
  const form=registration({ort:null,altesFoto:before.foto,foto:new Blob([fresh],{type:'image/png'})})
  assert.equal((await a('/api/profil',form,1)).status,200)
  assert.notDeepEqual(await image(guest),old)
  assert.equal(retrieval.mock.callCount(),2)
  await pool.query("UPDATE mitte.konto SET name='Neuer Name' WHERE id=1")
  assert.equal((await guest(route)).status,200)
  await pool.query('UPDATE mitte.konto SET aktiv=false WHERE id=1')
  assert.equal((await guest(route)).status,404)
  await pool.query('UPDATE mitte.konto SET aktiv=true,beitragskonto=NULL WHERE id=1')
  assert.equal((await guest(route)).status,404)
})

test('Only an active workspace extends its own valid session to 31 days',async t=>{
  const {a,b,pool,browser}=await launch(t)
  const remainder=async()=>Number((await pool.query('SELECT extract(epoch FROM bis-now()) AS rest FROM mitte.sitzung WHERE konto=1')).rows[0]?.rest)
  const month=31*24*60*60
  assert.ok(Math.abs(await remainder()-month)<30)
  await pool.query("UPDATE mitte.sitzung SET bis=now()+interval '10 minutes' WHERE konto=1")
  for (const route of ['/','/api/sitzung','/api/stand','/api/stand?seit=1','/os/storage.js']) {
    assert.equal((await a(route)).headers.has('set-cookie'),false)
  }
  assert.equal((await a('/api/sitzung',{},1,'https://example.org')).status,403)
  assert.equal((await a('/api/sitzung',{},2)).status,401)
  assert.equal((await browser()('/api/sitzung',{},1)).status,401)
  assert.ok(await remainder()<=600)
  const fresh=await a('/api/sitzung',{},1)
  assert.equal(fresh.status,204)
  assert.match(fresh.headers.get('set-cookie'),/^mitte-sitzung=[a-f0-9]{64}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=2678400$/)
  assert.ok(Math.abs(await remainder()-month)<30)
  await pool.query("UPDATE mitte.sitzung SET bis=now()-interval '1 second' WHERE konto=1")
  const expired=await a('/api/sitzung',{},1)
  assert.equal(expired.status,401)
  assert.equal(expired.headers.has('set-cookie'),false)
  assert.ok(await remainder()<0)
  assert.equal((await a('/api/stand')).status,401)
  await pool.query('UPDATE mitte.konto SET aktiv=false WHERE id=2')
  assert.equal((await b('/api/sitzung',{},2)).status,401)
})

test('Depending on the session, the website offers access or the dashboard',async t=>{
  const {a,browser}=await launch(t)
  const guest=browser()
  assert.match(await (await a('/verwaltung')).text(),/id="freigabe"[^>]+autocomplete="off" data-1p-ignore/)
  for (const route of ['/','/bibliothek/','/updates/','/datenschutz/','/impressum/','/statistik/']) {
    const reply=await guest(route)
    assert.equal(reply.status,200,route)
    assert.match(reply.headers.get('cache-control'),/no-store/)
    assert.match(reply.headers.get('x-robots-tag'),/noindex/)
    const html=await reply.text()
    assert.match(html,/href="\/anmelden">Anmelden/)
    assert.match(html,/href="\/registrieren">Bewerben/)
    assert.doesNotMatch(html,/Dashboard|\/abmelden/)
    if (route==='/updates/') {
      assert.match(html,/id="v0-4"[^>]*class="aktuell"[\s\S]*Aktuelle Version[\s\S]*2026-12-27[\s\S]*id="v0-3"[^>]*class="frueher"/)
      assert.match(reply.headers.get('content-security-policy'),/frame-src https:\/\/www\.youtube-nocookie\.com/)
    }
    if (route==='/') {
      assert.match(html,/Demokratie neu denken/)
      assert.match(reply.headers.get('content-security-policy'),/frame-src https:\/\/www\.youtube-nocookie\.com/)
    }
    const internal=await (await a(route)).text()
    assert.match(internal,/href="\/os\/">Dashboard/)
    assert.match(internal,/method="post" action="\/abmelden"/)
    assert.doesNotMatch(internal.split('</header>')[0],/href="\/registrieren"|href="\/anmelden"/)
  }
  const state=await guest('/updates/stand.json')
  assert.equal(state.status,200)
  assert.equal(state.headers.has('set-cookie'),false)
  const data=await state.json()
  assert.deepEqual(data,await (await a('/updates/stand.json')).json())
  assert.doesNotMatch(JSON.stringify(data),/profilname|@example|<|\/os\/|\/api\//)
  assert.equal((await guest('/updates?test=1')).headers.get('location'),'/updates/?test=1')
  assert.equal((await guest('/bibliothek?test=1')).headers.get('location'),'/bibliothek/?test=1')
  for (const route of ['/konto.js','/gestaltung.css','/medien/geist.woff2','/bibliothek/bibliothek.js',
      '/medien/zeichen.webp','/statistik/aufrufe.csv']) assert.equal((await guest(route)).status,200,route)
  assert.match(await (await guest('/robots.txt')).text(),/Disallow: \//)
  for (const route of ['/worker.mjs','/README.md','/unbekannt/','/.git/config']) assert.equal((await guest(route)).status,404,route)
  assert.equal((await guest('/os/fragen')).headers.get('location'),'/anmelden?weiter=%2Fos%2Ffragen')
  assert.equal((await guest('/api/stand')).status,401)
  assert.equal((await a('/abmelden',{})).headers.get('location'),'/')
  assert.match(await (await a('/')).text(),/href="\/anmelden">Anmelden/)
})

const read=async b=>(await b('/api/stand')).json()
async function write(b,id,area,value,revision=0,images=[]) {
  const r=await b('/api/stand',{aenderungen:[{bereich: area,wert: value,fassung: revision}],bilder: images},id)
  if (r.ok) {
    const {zeiten: times}=await r.clone().json()
    for (const [field,i,before,time] of times?.[area+'/'+value.id]||[]) {
      const o=!field?value:field==='hilfe'?value.hilfe:value[field][i]
      assert.equal(o.zeit,before)
      o.zeit=time
    }
  }
  return r
}
const task=()=>({id:randomUUID(),nummer:1,titel:'Termin abstimmen',person:'Kai',erstelltVon:'Kim',kommentare:[],
  projekt:'',inhalt:'',status:'offen',prioritaet:'normal',fertig:false})

test('Release planning, responsibility, stale inputs and rejection',async t=>{
  const {a,b,c}=await launch(t)
  const p={id:randomUUID(),titel:'Kalender',ziel:'Termine finden',person:'Kai',team:'',phase:4}
  const r={id:randomUUID(),version:'v0.4',titel:'Termine',status:'entwicklung',datum:'',ziel:''}
  assert.equal((await write(a,1,'projekte',p)).status,200)
  p.releases=[r]
  assert.equal((await write(c,3,'projekte',p,1)).status,403)
  assert.equal((await write(b,2,'projekte',{...p,titel:'Anderer Titel'},1)).status,403)
  assert.equal((await write(b,2,'projekte',p,1)).status,200)
  assert.equal((await write(a,1,'projekte',p,1)).status,409)
  const set=releases=>write(a,1,'projekte',{...p,releases},2)
  assert.equal((await set([r,{...r,id:randomUUID()}])).status,409)
  assert.equal((await set([{...r,datum:'2027-02-31'}])).status,400)
  assert.equal((await set([])).status,400)
  const e={...task(),projekt:p.id,release:r.id}
  assert.equal((await write(a,1,'aufgaben',{...e,projekt:''})).status,400)
  assert.equal((await write(a,1,'aufgaben',{...e,release:randomUUID()})).status,400)
  assert.equal((await write(a,1,'aufgaben',e)).status,200)
  const old=(await read(c)).daten.aufgaben[0]
  delete old.release
  old.status='abgelehnt'
  old.kommentare.push({zeit:Date.now(),person:'Lea',inhalt:'Schon umgesetzt.'})
  assert.equal((await write(c,3,'aufgaben',old,1)).status,200)
  const {releases,...before}=p
  assert.equal((await write(a,1,'projekte',{...before,ziel:'Neues Ziel'},2)).status,200)
  const {daten: data}=await read(a)
  assert.equal(data.projekte[0].releases[0].id,r.id)
  const rejected=data.aufgaben[0]
  assert.equal(rejected.release,r.id)
  assert.equal(rejected.status,'abgelehnt')
  assert.equal(rejected.fertig,false)
  assert.equal((await write(c,3,'aufgaben',{...rejected,status:'offen',release:''},2)).status,200)
  const fresh=(await read(a)).daten.aufgaben[0]
  assert.equal(fresh.release,'')
  assert.deepEqual(fresh.kommentare,rejected.kommentare)
})

test('The desktop notice appears once per account, even when opened simultaneously',async t=>{
  const {a,b}=await launch(t)
  const notice=(browser,id)=>browser('/api/persoenlich',{art:'apphinweis',app:'desktop'},id)
  const replies=await Promise.all([notice(a,1),notice(a,1)])
  const show=await Promise.all(replies.map(r=>r.json().then(p=>p.anzeigen)))
  assert.deepEqual(show.sort(),[false,true])
  assert.equal((await notice(a,2)).status,401)
  assert.equal((await (await notice(b,2)).json()).anzeigen,true)
  const {profil: profile}=await read(a)
  assert.deepEqual(profile.persoenlich.apphinweise,['desktop'])
})

test('Closed registration, one-time code, second factor, secure redirect and sign-out',async t=>{
  const {browser,pool,post: mails}=await testEnvironment(t)
  const b=browser()
  const health=await b('/gesundheit')
  assert.equal(health.status,200)
  assert.equal(health.headers.get('X-Mitte-Meldeschutz'),'aktiv')
  assert.equal((await b('/os/fragen')).status,303)
  assert.equal((await b('/einladung',{mail:third})).status,200)
  assert.equal(mails.length,0)
  assert.equal((await b('/einladung',{mail},null,'https://example.org')).status,403)
  await pool.query('INSERT INTO mitte.konto(mail) VALUES($1)',[mail])
  await b('/einladung',{mail})
  const code=mails[0].text.match(/\d{6}/)[0]
  const data={mail,name:'Kim',passwort: password}
  const wrong=await b('/einladung',{mail,code:'000000'})
  assert.equal(wrong.status,401)
  const input=await wrong.text()
  assert.match(input,/autocomplete="one-time-code" data-1p-ignore/)
  assert.match(input,/Neuen Code anfordern/)
  assert.match(input,/aria-describedby="fehler"/)
  assert.doesNotMatch(input,/Bitte prüfen|000000|type="password"/)
  const correct=await b('/einladung',{mail,code})
  assert.equal(correct.headers.get('location'),'/einladung/abschliessen')
  assert.match(correct.headers.get('set-cookie'),/HttpOnly; SameSite=Lax; Max-Age=600/)
  assert.equal(mails.length,1)
  assert.equal((await b('/einladung',{mail,code})).status,401)
  const complete='/einladung/abschliessen'
  const html=await (await b(complete)).text()
  assert.match(html,/autocomplete="username"[^>]+value="kim@example.org" readonly/)
  assert.match(html,/autocomplete="new-password"/)
  assert.doesNotMatch(html,/one-time-code|name="code"/)
  assert.equal((await browser()(complete,data)).status,401)
  assert.equal((await b('/passwort/abschliessen',data)).status,401)
  assert.equal((await b(complete,{...data,mail:second})).status,401)
  const short=await b(complete,{...data,name:'K'})
  assert.equal(short.status,400)
  assert.ok(!(await short.text()).includes(password))
  for (const wrong of [{ort:'  '},{ort:null},{foto:null},{foto:new Blob(['kein Bild'],{type:'image/png'})},{beitrag:'a'.repeat(301)}]) {
    const reply=await b(complete,{...data,...wrong})
    assert.equal(reply.status,400)
    assert.match(await reply.text(),/name="foto"/)
  }
  assert.equal((await b(complete,{...data,regeln:null})).status,400)
  assert.equal((await b(complete,{...data,regeln:'veraltet'})).status,400)
  assert.equal((await b(complete,{...data,meinungen:null})).status,400)
  assert.equal((await b(complete,{...data,meinungen:'veraltet'})).status,400)
  assert.equal((await b(complete,data)).headers.get('location'),'/zweiter-faktor')
  assert.equal((await b(complete,data)).status,401)
  assert.equal((await b('/api/stand')).status,401)
  assert.equal((await b('/zweiter-faktor',{code:'123456'})).headers.get('location'),'/os/')
  await b('/abmelden',{})
  assert.equal((await b('/anmelden',{mail,passwort:randomUUID()})).status,401)
  await b('/anmelden',{mail,passwort: password,weiter:'/os/fragen'})
  assert.match(await (await b('/zweiter-faktor')).text(),/data:image\/png/)
  const old=await b('/zweiter-faktor',{code:'000000'})
  assert.equal(old.status,401)
  const app=await old.text()
  assert.match(app,/aktuellen Code aus der App/)
  assert.match(app,/autocomplete="one-time-code" data-1p-ignore/)
  assert.match(app,/data:image\/png/)
  assert.doesNotMatch(app,/Bitte prüfen|000000|type="password"/)
  assert.equal((await b('/api/stand')).status,401)
  assert.equal((await b('/zweiter-faktor',{code:'123456'})).headers.get('location'),'/os/fragen')
  assert.equal((await b('/zweiter-faktor',{code:'123456'})).status,401)
  const state=await read(b)
  assert.equal(state.profil.verwaltung,false)
  assert.deepEqual(state.daten.aufgaben,[])
  assert.equal(state.daten.konten.length,1)
  assert.equal(state.daten.konten[0].ort,'Leipzig')
  assert.equal(state.daten.konten[0].beitrag,'')
  const image='/api/bilder/'+state.daten.konten[0].foto
  assert.equal((await b(image)).headers.get('content-type'),'image/jpeg')
  assert.equal((await browser()(image)).status,401)
  assert.equal((await b('/verwaltung')).status,403)
  assert.equal((await b('/abmelden',{})).status,303)
  assert.equal((await b('/api/stand')).status,401)
})

test('An interrupted setup can be resumed with the new password',async t=>{
  const {pool,browser,post: mails,anbieter: provider}=await testEnvironment(t)
  const b=browser()
  await pool.query('INSERT INTO mitte.konto(mail) VALUES($1)',[mail])
  await b('/einladung',{mail})
  const code=mails[0].text.match(/\d{6}/)[0]
  await b('/einladung',{mail,code})
  const signIn=provider.anmelden
  provider.anmelden=async()=>{throw new Error('Unterbrechung im Test')}
  const target=await b('/einladung/abschliessen',{mail,name:'Kim',passwort: password})
  assert.equal(target.headers.get('location'),'/anmelden')
  assert.equal((await b('/api/stand')).status,401)
  provider.anmelden=signIn
  assert.equal((await b('/anmelden',{mail,passwort: password,weiter:'//example.org'})).status,303)
  assert.equal((await b('/zweiter-faktor',{code:'123456'})).headers.get('location'),'/os/')
})

test('Request again, old email, current code and expired confirmation',async t=>{
  const {browser,pool,post: mails}=await testEnvironment(t)
  const b=browser()
  await pool.query('INSERT INTO mitte.konto(mail) VALUES($1)',[mail])
  await b('/einladung',{mail})
  const old=mails[0].text.match(/\d{6}/)[0]
  const early=await b('/einladung',{mail,erneut:'ja'})
  assert.match(await early.text(),/Pro Minute/)
  assert.equal(mails.length,1)
  await pool.query("UPDATE mitte.einmal SET bis=now()-interval '1 second'")
  const expired=await b('/einladung',{mail,code:old})
  assert.equal(expired.status,401)
  assert.match(await expired.text(),/Neuen Code anfordern/)
  t.mock.timers.enable({apis:['Date'],now:Date.now()})
  t.mock.timers.tick(61000)
  await b('/einladung',{mail,erneut:'ja'})
  assert.equal(mails.length,2)
  const fresh=mails[1].text.match(/\d{6}/)[0]
  const outdated=await b('/einladung',{mail,code:old===fresh?'000000':old})
  assert.equal(outdated.status,401)
  assert.match(await outdated.text(),/neuesten E-Mail/)
  assert.equal((await b('/einladung',{mail,code:fresh})).status,303)
  await pool.query("UPDATE mitte.einmal SET bis=now()-interval '1 second'")
  const end=await b('/einladung/abschliessen',{mail,name:'Kim',passwort: password})
  assert.equal(end.status,401)
  assert.match(await end.text(),/Code anfordern/)
  assert.equal((await pool.query('SELECT uid FROM mitte.konto')).rows[0].uid,null)
})

test('After five failed attempts, access stays closed and sign-in reachable',async t=>{
  const {pool,browser,post: mails}=await launch(t)
  const b=browser()
  await b('/passwort',{mail})
  const code=mails[0].text.match(/\d{6}/)[0]
  for (let i=0;i<5;i++) assert.equal((await b('/passwort',{mail,code:'000000'})).status,401)
  assert.equal((await b('/passwort',{mail,code})).status,401)
  assert.equal((await pool.query('SELECT versuche FROM mitte.einmal')).rows[0].versuche,5)
  await b('/anmelden',{mail,passwort: password,weiter:'/os/fragen'})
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

test('Blocking and password changes end sessions including sign-ins in progress',async t=>{
  const {a,b,c,browser,post: mails}=await launch(t)
  const fresh=browser()
  await fresh('/anmelden',{mail:second,passwort: password})
  assert.equal((await a('/verwaltung',{aktion:'sperren',id:1})).status,403)
  assert.equal((await a('/verwaltung',{aktion:'sperren',id:2})).status,303)
  assert.equal((await b('/api/stand')).status,401)
  await a('/verwaltung',{aktion:'aktivieren',id:2})
  assert.equal((await fresh('/zweiter-faktor',{code:'123456'})).status,401)
  assert.match(await (await fresh('/passwort')).text(),/Alle Passkeys.*ungültig/)
  await fresh('/passwort',{mail:third})
  const code=mails.at(-1).text.match(/\d{6}/)[0]
  assert.match(mails.at(-1).html,/Passwort zurücksetzen/)
  assert.ok(mails.at(-1).html.includes('>'+code+'<'))
  const outdated=await fresh('/passwort',{mail:third,code:'000000'})
  assert.equal(outdated.status,401)
  assert.match(await outdated.text(),/Code aus der E-Mail/)
  assert.equal((await fresh('/passwort',{mail:third,code})).headers.get('location'),'/passwort/abschliessen')
  const input=await (await fresh('/passwort/abschliessen')).text()
  assert.match(input,/autocomplete="username"[^>]+value="lea@example.org"/)
  assert.match(input,/autocomplete="new-password"/)
  assert.match(input,/Code deiner Authenticator-App/)
  assert.doesNotMatch(input,/one-time-code|name="name"/)
  assert.equal((await fresh('/passwort/abschliessen',{mail:third,passwort:randomUUID()})).status,303)
  assert.equal((await c('/api/stand')).status,401)
  assert.equal((await fresh('/anmelden',{mail:third,passwort: password})).status,401)
})

test('Staging requires the main service\'s report protection without passing on credentials',async ()=>{
  let request
  const headers={'X-Mitte-Meldeschutz':'aktiv'}
  assert.equal(await reportGuardReady(async (...args)=>{request=args;return new Response(null,{headers})}),true)
  const [target,{signal,...options}]=request
  assert.equal(target,'https://mitte.de/gesundheit')
  assert.deepEqual(options,{method:'HEAD',redirect:'error',cache:'no-store'})
  assert.ok(signal instanceof AbortSignal)
  assert.equal(await reportGuardReady(async ()=>new Response(null)),false)
  assert.equal(await reportGuardReady(async ()=>new Response(null,{headers,status:503})),false)
  assert.equal(await reportGuardReady(async ()=>{throw new Error('Unterbrochen')}),false)
})

test('Staging shares content, leaves pending send jobs alone and sends no emails',async t=>{
  const {pool,browser,konten: accounts,post: mails,ausgang: exit}=await testEnvironment(t,0,false,true)
  for (const [address,name] of [[mail,'Kim'],[second,'Kai']]) {
    const uid=randomUUID()
    accounts.set(uid,password)
    await pool.query('INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES($1,$2,$3,$4)',[address,name,uid,onSignIn({meinungen:revision})])
  }
  await pool.query("INSERT INTO mitte.hinweis(konto,art,ziel,status) VALUES(2,'direkt','nachrichten','offen')")
  const a=browser()
  assert.equal((await a('/api/stand')).status,401)
  assert.equal((await a('/anmelden',{mail,passwort: password})).status,303)
  assert.equal((await a('/api/stand')).status,401)
  const reply=await a('/zweiter-faktor',{code:'123456'})
  assert.match(reply.headers.get('set-cookie'),/mitte-test-sitzung=[^,]+Max-Age=2678400/)
  const extended=await a('/api/sitzung',{},1)
  assert.equal(extended.status,204)
  assert.match(extended.headers.get('set-cookie'),/^mitte-test-sitzung=/)
  const {profil: profile}=await read(a)
  assert.equal(profile.testbetrieb,true)
  assert.equal((await a('/api/persoenlich',{art:'mail',schalter:'woche',aktiv:true},1)).status,403)
  assert.deepEqual((await read(a)).profil.persoenlich,profile.persoenlich)
  const foreign=await pool.query("INSERT INTO mitte.sitzung(kennung,konto,bis,testbetrieb) VALUES('hauptseite',1,now()+interval '1 day',false) RETURNING nummer")
  assert.equal((await (await a('/api/sitzungen')).json()).length,1)
  assert.equal((await a('/api/sitzungen/'+foreign.rows[0].nummer+'/beenden',{},1)).status,404)
  assert.equal((await a('/api/sitzungen/beenden',{},1)).status,204)
  assert.equal((await pool.query("SELECT 1 FROM mitte.sitzung WHERE kennung='hauptseite'")).rowCount,1)
  assert.equal((await (await a('/api/sitzungen')).json()).length,1)
  assert.equal(profile.versand,false)
  const m={id:randomUUID(),von:'Kim',an:'Kai',inhalt:'Nur ein Test',zeit:Date.now(),gelesen:[]}
  assert.equal((await write(a,1,'nachrichten',m)).status,200)
  assert.equal((await read(a)).daten.nachrichten[0].inhalt,m.inhalt)
  for (const path of ['/api/einladung','/api/einladungslink']) assert.equal((await a(path,{mail},1)).status,403)
  for (const path of ['/passwort','/einladung','/verwaltung']) assert.equal((await a(path,{mail})).status,403)
  assert.equal((await a('/gesundheit/sicherung')).status,404)
  await exit.warten()
  assert.deepEqual(mails,[])
  const {rows}=await pool.query('SELECT status,versuche FROM mitte.hinweis ORDER BY id')
  assert.deepEqual(rows,[{status:'offen',versuche:0},{status:'vorschau',versuche:0}])
})

test('Active test sending schedules instant mails for shared sending exactly once',async t=>{
  const {pool,browser,konten: accounts,ausgang: exit,post: mails}=await testEnvironment(t,0,false,true,'127.0.0.1',undefined,undefined,true)
  for (const [address,name] of [[mail,'Kim'],[second,'Kai']]) {
    const uid=randomUUID()
    accounts.set(uid,password)
    await pool.query('INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES($1,$2,$3,$4)',[address,name,uid,onSignIn({meinungen:revision})])
  }
  const a=browser()
  assert.equal((await a('/gesundheit/versand')).status,200)
  assert.equal((await a('/gesundheit')).headers.get('X-Mitte-Meldeschutz'),null)
  await a('/anmelden',{mail,passwort: password})
  await a('/zweiter-faktor',{code:'123456'})
  const m={id:randomUUID(),von:'Kim',an:'Kai',inhalt:'Nur ein Test',zeit:Date.now(),gelesen:[]}
  assert.equal((await write(a,1,'nachrichten',m)).status,200)
  await exit.warten()
  assert.deepEqual(mails,[])
  const {rows}=await pool.query('SELECT konto,status,versuche FROM mitte.hinweis')
  assert.deepEqual(rows,[{konto:2,status:'offen',versuche:0}])
  assert.equal((await a('/api/einladung',{mail:third},1)).status,204)
  assert.equal(mails.length,1)
  assert.equal(mails[0].mail,third)
  assert.equal((await a('/verwaltung',{mail})).status,403)
})

test('The online list is only reachable with your own session. Signing out removes the entry.',async t=>{
  const {a,b}=await launch(t)
  const path='/api/anwesenheit'
  assert.equal((await a(path,{},2)).status,401)
  assert.deepEqual(await (await a(path,{},1)).json(),[1])
  assert.deepEqual(await (await b(path,{},2)).json(),[1,2])
  await b('/abmelden',{})
  assert.equal((await b(path,{},2)).status,401)
  assert.deepEqual(await (await a(path,{},1)).json(),[1])
})

test('Virus check before saving the whole message, also for previous clients',async t=>{
  const {b,c,speicher: storage,dateien: files,pool,post: mails}=await launch(t)
  const pdf={id:'1234567890abcdef',format:'application/pdf',inhalt:examplePdf().toString('base64')}
  const image={id:'1234567812345678',format:'image/png',inhalt:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4//8/AAX+Av5Y8msOAAAAAElFTkSuQmCC'}
  const m={id:randomUUID(),von:'Kai',an:'Lea',inhalt:'![Bild](bild:'+image.id+') ![Plan](pdf:'+pdf.id+')',zeit:Date.now(),gelesen:[]}
  const send=(id=2)=>write(b,id,'nachrichten',m,0,[image,pdf])
  const count=files.size
  const unchanged=async()=>{
    assert.equal(files.size,count)
    assert.equal((await c('/api/bilder/'+pdf.id)).status,404)
    assert.equal((await pool.query('SELECT 1 FROM mitte.eintrag WHERE id=$1',[m.id])).rowCount,0)
    assert.equal((await pool.query('SELECT 1 FROM mitte.hinweis')).rowCount,0)
    assert.equal(mails.length,0)
  }
  let calls=0
  storage.pruefen=async()=>{calls++; return 'THREATS_FOUND'}
  assert.equal((await send(3)).status,401)
  assert.equal(calls,0)
  const finding=await send()
  assert.equal(finding.status,422)
  assert.equal(finding.headers.get('X-Mitte-Dateipruefung'),'fund')
  assert.equal(calls,1)
  await unchanged()
  storage.pruefen=async()=>{throw new Error('interner Fehler')}
  const error=await send()
  assert.equal(error.status,503)
  assert.doesNotMatch(await error.text(),/interner Fehler/)
  await unchanged()
  let confirm,started
  const waiting=new Promise(resolve=>{started=resolve})
  storage.pruefen=async buffer=>{
    started(buffer)
    return new Promise(resolve=>{confirm=resolve})
  }
  const running=send()
  assert.deepEqual(await waiting,examplePdf())
  await unchanged()
  confirm('NO_THREATS_FOUND')
  assert.equal((await running).status,200)
  assert.equal((await c('/api/bilder/'+pdf.id)).status,200)
  assert.equal(files.size,count+2)
})

test('A size request transfers no file content and checks participation before every access',async t=>{
  const {a,b,c,browser,speicher: storage}=await launch(t)
  const pdf={id:'aa11223344556677',format:'application/pdf',inhalt:examplePdf().toString('base64')}
  const md={id:'aa11223344556688',format:'text/markdown',inhalt:Buffer.from('# Entwürfe').toString('base64')}
  const content='![Plan.pdf](pdf:'+pdf.id+') ![Plan.md](md:'+md.id+')'
  const m={id:randomUUID(),von:'Kai',an:'Lea',inhalt:content,zeit:Date.now(),gelesen:[]}
  assert.equal((await write(b,2,'nachrichten',m,0,[pdf,md])).status,200)
  const download=t.mock.method(storage,'lesen'),size=t.mock.method(storage,'groesse')
  for (const file of [pdf,md]) {
    const route='/api/bilder/'+file.id
    const requests=size.mock.callCount()
    assert.equal((await browser()(route,'HEAD')).status,401)
    assert.equal((await a(route,'HEAD')).status,404)
    assert.equal(size.mock.callCount(),requests)
    const heads=await Promise.all([b(route,'HEAD'),c(route,'HEAD'),c(route,'HEAD')])
    for (const r of heads) {
      assert.equal(r.status,200)
      assert.equal(r.body,null)
      assert.equal(r.headers.get('content-length'),String(Buffer.from(file.inhalt,'base64').length))
    }
    const [path]=size.mock.calls[requests].arguments
    const downloads=()=>download.mock.calls.filter(call=>call.arguments[0]===path).length
    assert.equal(downloads(),0)
    size.mock.mockImplementationOnce(async()=>{throw new Error('Verbindung unterbrochen')})
    assert.equal((await c(route,'HEAD')).status,503)
    assert.equal(downloads(),0)
    const reply=await c(route)
    for (const field of ['content-length','content-type','content-disposition','content-security-policy','cache-control']) {
      assert.equal(heads[0].headers.get(field),reply.headers.get(field))
    }
    assert.deepEqual(Buffer.from(await reply.arrayBuffer()),Buffer.from(file.inhalt,'base64'))
    assert.equal(downloads(),1)
  }
})

test('PDF in a message only for participants, no foreign or incomplete format',async t=>{
  const {a,b,c}=await launch(t)
  const id='aa11223344556677'
  const pdf={id,format:'application/pdf',inhalt:examplePdf().toString('base64')}
  const m={id:randomUUID(),von:'Kai',an:'Lea',inhalt:'![Plan.pdf](pdf:'+id+')',zeit:Date.now(),gelesen:[]}
  for (const wrong of [{format:'video/mp4'},{inhalt:Buffer.from('%PDF-1.7 ohne Ende').toString('base64')}]) {
    assert.equal((await write(b,2,'nachrichten',m,0,[{...pdf,...wrong}])).status,400)
  }
  assert.equal((await write(b,2,'nachrichten',m,0,[pdf])).status,200)
  assert.equal((await a('/api/bilder/'+id)).status,404)
  const reply=await c('/api/bilder/'+id)
  assert.equal(reply.headers.get('content-type'),'application/pdf')
  assert.match(reply.headers.get('content-disposition'),/^attachment/)
  assert.deepEqual(Buffer.from(await reply.arrayBuffer()),examplePdf())
})

test('Markdown file only after approval, for participants and as a download',async t=>{
  const {a,b,c,speicher: storage}=await launch(t)
  const id='aa11223344556688',content='# Plan\n<script>alert(1)</script>'
  const file={id,format:'text/markdown',inhalt:Buffer.from(content).toString('base64')}
  const m={id:randomUUID(),von:'Kai',an:'Lea',inhalt:'![Plan.md](md:'+id+')',zeit:Date.now(),gelesen:[]}
  for (const wrong of [{format:'text/html'},{inhalt:Buffer.from('Text\0').toString('base64')}]) {
    assert.equal((await write(b,2,'nachrichten',m,0,[{...file,...wrong}])).status,400)
  }
  const check=storage.pruefen
  storage.pruefen=async()=>'THREATS_FOUND'
  assert.notEqual((await write(b,2,'nachrichten',m,0,[file])).status,200)
  storage.pruefen=check
  assert.equal((await write(b,2,'nachrichten',m,0,[file])).status,200)
  assert.equal((await a('/api/bilder/'+id)).status,404)
  const reply=await c('/api/bilder/'+id)
  assert.equal(reply.headers.get('content-type'),'text/markdown; charset=utf-8')
  assert.match(reply.headers.get('content-disposition'),/^attachment/)
  assert.equal(await reply.text(),content)
})

test('Message, attachment and notification stay private. A foreign profile ID is rejected',async t=>{
  const {a,b,c,post: mails,ursprung: origin}=await launch(t)
  const id='1234567812345678'
  const image={id,format:'image/png',inhalt:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4//8/AAX+Av5Y8msOAAAAAElFTkSuQmCC'}
  const m={id:randomUUID(),von:'Kai',an:'Lea',inhalt:'privat @Kim ![Foto](bild:'+id+')',zeit:Date.now(),gelesen:[]}
  assert.equal((await write(b,1,'nachrichten',m)).status,401)
  assert.equal((await write(b,2,'nachrichten',m,0,[{...image,format:'image/jpeg'}])).status,400)
  assert.equal((await write(b,2,'nachrichten',m,0,[image])).status,200)
  assert.equal((await a('/api/bilder/'+id)).status,404)
  assert.equal((await c('/api/bilder/'+id)).status,200)
  assert.doesNotMatch(JSON.stringify(await read(a)),/privat|kai@example|lea@example/)
  assert.equal((await read(c)).profil.hinweise.length,1)
  assert.equal((await write(a,1,'nachrichten',{...m,von:'Kim'})).status,409)
  assert.equal((await write(c,3,'nachrichten',{...m,gelesen:['Lea']},1)).status,200)
  for (let i=0;i<20 && mails.length===0;i++) await wait(20)
  assert.deepEqual(mails.map(p=>p.mail),[third])
  const letter=mails[0]
  assert.match(letter.html,/In MITTE OS antworten/)
  assert.ok(letter.html.includes('href="'+origin+'/os/nachrichten?nachricht='+m.id+'"'))
  assert.equal(letter.titel,'Neue Direktnachricht in MITTE OS')
  assert.doesNotMatch(letter.html.split('<table')[0],/privat|Kai/)
  assert.ok(letter.optionen.foto.length)
  for (const revision of [letter.html,letter.text]) {
    assert.match(revision,/privat @Kim/)
    assert.match(revision,/1 Bild/)
    assert.doesNotMatch(revision,/Foto|1234567812345678|\/api\/bilder|bild:/)
  }
})
test('Group messages, images and emails are restricted to the chosen group',async t=>{
  const {a,b,c,post: mails,pool,browser,konten: accounts,ausgang: exit}=await launch(t)
  const d=browser(),uid=randomUUID(),address='noa@example.org'
  accounts.set(uid,password)
  const {rows:[{id:account}]}=await pool.query("INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES ($1,'Noa',$2,$3) RETURNING id",[address,uid,onSignIn({meinungen:revision})])
  await d('/anmelden',{mail:address,passwort: password})
  await d('/zweiter-faktor',{code:'123456'})
  assert.equal((await d('/api/mailvorschau',{aktiv:false},account)).status,200)
  const image={id:'1234567812345678',format:'image/png',inhalt:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4//8/AAX+Av5Y8msOAAAAAElFTkSuQmCC'}
  const m={id:randomUUID(),von:'Kai',an:['Lea','Noa'],inhalt:'Ideenrunde @Kim ![Foto](bild:'+image.id+')',zeit:Date.now(),gelesen:[]}
  for (const to of [['Lea','Lea'],['Lea','Kai'],['Lea','Unbekannt']]) {
    assert.equal((await write(b,2,'nachrichten',{...m,an: to})).status,403)
  }
  assert.equal((await write(b,2,'nachrichten',{...m,von:'Kim'})).status,403)
  assert.equal((await write(b,2,'nachrichten',m,0,[image])).status,200)
  await exit()
  assert.deepEqual(mails.map(p=>p.mail).sort(),[third,address].sort())
  for (const letter of mails) {
    assert.equal(letter.titel,'Neue Gruppennachricht in MITTE OS')
    assert.ok(letter.html.includes('/os/nachrichten?nachricht='+m.id))
    assert.equal(letter.text.includes('Ideenrunde'),letter.mail===third)
  }
  assert.equal((await a('/api/bilder/'+image.id)).status,404)
  assert.doesNotMatch(JSON.stringify(await read(a)),new RegExp(m.id+'|Ideenrunde'))
  for (const person of [b,c,d]) {
    const state=await read(person)
    assert.deepEqual(state.daten.nachrichten,[m])
    assert.equal(state.profil.hinweise.length,person===b?0:1)
    assert.equal((await person('/api/bilder/'+image.id)).status,200)
  }
  const short='/api/stand?posteingang=1'
  const inbox=await (await c(short)).json()
  assert.deepEqual(Object.keys(inbox).sort(),['hinweise','konto','post','privat','version'])
  assert.deepEqual(inbox.hinweise,[])
  assert.equal((await browser()(short)).status,401)
  assert.deepEqual(inbox.post,[{id:m.id,ziel:'nachrichten/gruppe-'+m.id}])
  assert.deepEqual((await (await a(short)).json()).post,[])
  assert.deepEqual((await (await b(short)).json()).post,[])
  const since=short+'&seit='+inbox.version+'&privat='+inbox.privat
  assert.equal((await c(since)).status,204)
  const p={art:'gruppe',start:m.id,anzahl:1}
  assert.equal((await a('/api/persoenlich',p,1)).status,404)
  assert.equal((await write(d,account,'nachrichten',{...m,an:['Lea','Kim']},1)).status,403)
  const confirmed=await Promise.all([c('/api/persoenlich',p,3),d('/api/persoenlich',p,account)])
  assert.deepEqual(confirmed.map(r=>r.status),[200,200])
  assert.deepEqual((await (await c(since)).json()).post,[])
  assert.equal((await read(c)).profil.persoenlich.gruppen[m.id],1)
  assert.equal((await read(d)).profil.persoenlich.gruppen[m.id],1)
  assert.equal((await read(b)).profil.persoenlich.gruppen,undefined)
  await exit()
  assert.equal(mails.length,2)
})

test('Devices are limited to your own account and sign-outs stay in effect',async t=>{
  const {a,b,browser,pool}=await launch(t)
  const second=browser()
  assert.equal((await second('/api/sitzungen')).status,401)
  assert.equal((await second('/anmelden',{mail,passwort: password})).status,303)
  assert.equal((await second('/zweiter-faktor',{code:'123456'})).status,303)
  const reply=await a('/api/sitzungen')
  assert.match(reply.headers.get('cache-control'),/no-store/)
  const list=await reply.json()
  assert.deepEqual(list.map(s=>s.aktuell),[true,false])
  const [here,there]=list
  assert.deepEqual(Object.keys(there).sort(),['aktiv','aktuell','geraet','nummer'])
  assert.ok(there.aktiv && there.geraet)
  const path=s=>'/api/sitzungen/'+s.nummer+'/beenden'
  const [foreign]=await (await b('/api/sitzungen')).json()
  assert.equal((await a(path(foreign),{},1)).status,404)
  assert.equal((await b(path(there),{},2)).status,404)
  assert.equal((await a(path(here),{},1)).status,404)
  assert.equal((await a(path(there),{},2)).status,401)
  assert.equal((await a(path(there),{},1,'https://example.org')).status,403)
  assert.equal((await a(path(there),{},1)).status,204)
  assert.equal((await a(path(there),{},1)).status,404)
  assert.equal((await second('/api/sitzung',{},1)).status,401)
  assert.equal((await second('/api/stand')).status,401)
  assert.equal((await b('/api/stand')).status,200)
  await pool.query("INSERT INTO mitte.sitzung(kennung,konto,bis) VALUES('alt',1,now()-interval '1 second')")
  assert.deepEqual((await (await a('/api/sitzungen')).json()).map(s=>s.nummer),[here.nummer])

  const all='/api/sitzungen/beenden'
  const more=[browser(),browser()]
  for (const device of more) {
    assert.equal((await device('/anmelden',{mail,passwort: password})).status,303)
    assert.equal((await device('/zweiter-faktor',{code:'123456'})).status,303)
  }
  assert.equal((await browser()(all,{},1)).status,401)
  assert.equal((await a(all,{},2)).status,401)
  assert.equal((await a(all,{},1,'https://example.org')).status,403)
  assert.equal((await a(all)).status,404)
  assert.equal((await (await a('/api/sitzungen')).json()).length,3)
  // Nothing left to end is a success too.
  for (let index=0;index<2;index++) assert.equal((await a(all,{},1)).status,204)
  for (const device of more) assert.equal((await device('/api/stand')).status,401)
  assert.equal((await b('/api/stand')).status,200)
  assert.deepEqual((await (await a('/api/sitzungen')).json()).map(s=>s.nummer),[here.nummer])
})

test('Unchanged entries are transferred by ID only during sync',async t=>{
  const {a,b,c}=await launch(t)
  const x=task()
  x.inhalt='Lange Beschreibung '.repeat(400)
  assert.equal((await write(a,1,'aufgaben',x)).status,200)
  const read=async (account,since)=>(await account('/api/stand?abgleich=1'+(since===undefined?'':'&seit='+since))).json()
  const base=await read(b)
  assert.equal(base.daten.aufgaben[0].inhalt,x.inhalt)
  const isPrivate={id:randomUUID(),von:'Kim',an:'Lea',inhalt:'Nur im Postfach',zeit:Date.now(),gelesen:[]}
  assert.equal((await write(a,1,'nachrichten',isPrivate)).status,200)
  const short=await read(b,base.version)
  assert.deepEqual(short.daten.aufgaben,[x.id])
  assert.equal(short.basis,base.version)
  assert.ok(!JSON.stringify(short).includes(isPrivate.id))
  assert.ok(JSON.stringify(short).length<JSON.stringify(base).length/2)
  const foreign=await read(c,base.version)
  assert.equal(foreign.basis,undefined)
  assert.equal(foreign.daten.nachrichten[0].inhalt,isPrivate.inhalt)
  assert.equal((await write(a,1,'aufgaben',{...x,inhalt:'Geändert'},1)).status,200)
  assert.equal((await read(b,short.version)).daten.aufgaben[0].inhalt,'Geändert')
  assert.equal((await b('/api/stand?seit='+short.version)).status,200)
})

test('Only the matching file content can be cached long-term',async t=>{
  const {a,browser}=await launch(t)
  const r=await a('/os/')
  assert.match(r.headers.get('cache-control'),/no-store/)
  const html=await r.text()
  const files=[...html.matchAll(/(?:src|href)="(\/os\/[^"]+)"/g)].map(t=>t[1])
  assert.ok(files.length>=27)
  const guest=browser()
  for (const route of files) {
    assert.match(route,/\?v=[0-9a-f]{20}$/)
    const file=await guest(route)
    assert.equal(file.status,200,route)
    assert.match(file.headers.get('cache-control'),/private, max-age=31536000, immutable/)
    assert.equal(file.headers.has('set-cookie'),false)
    if (route.includes('examples.js')) assert.match(await file.text(),/people = \[\]/)
    if (route.includes('base.css')) assert.match(await file.text(),/geist\.woff2\?v=/)
    if (route.includes('icons.js')) assert.match(await file.text(),/hugeicons\.svg\?v=/)
  }
  for (const path of ['/os/mitte.js','/os/mitte.js?v='+'f'.repeat(20),'/api/stand?v='+'a'.repeat(20)]) {
    assert.match((await a(path)).headers.get('cache-control'),/no-store/)
  }
})

async function createDiscussion(a) {
  const f={id:randomUUID(),titel:'Wer hilft mit?',person:'Kim',zeit:Date.now(),grund:'',projekt:'',entwurf:'',verlauf:[],beitraege:[]}
  assert.equal((await write(a,1,'fragen',f)).status,200)
  const replies=async (browser,account,person,content)=>{
    f.zeit=Date.now()
    f.beitraege.push({person,inhalt: content,zeit:f.zeit,anzahl:0,zustimmung:[]})
    assert.equal((await write(browser,account,'fragen',f,f.beitraege.length)).status,200)
  }
  return {id:f.id,antworten: replies}
}

test('Personal changes stay separate per account and survive parallel inputs and old read states',async t=>{
  const {a,b,c,browser}=await launch(t)
  const {id,antworten: replies}=await createDiscussion(a)
  await replies(b,2,'Kai','Ich helfe.')
  await replies(a,1,'Kim','Vielen Dank!')
  const target='/api/persoenlich'
  const remember={art:'gemerkt',id,aktiv:true}
  assert.equal((await browser()(target,remember,3)).status,401)
  assert.equal((await b(target,remember,3)).status,401)
  assert.equal((await c(target,remember,3,'https://example.org')).status,403)
  assert.equal((await c(target,{...remember,id:'falsch'},3)).status,400)
  assert.equal((await c(target,{...remember,id:randomUUID()},3)).status,404)
  const {version,profil: profile}=await (await c('/api/stand?abgleich=1')).json()
  assert.deepEqual(profile.persoenlich,{})
  const number=profile.hinweise.find(h=>h.ziel==='frage/'+id).id
  const since='/api/stand?abgleich=1&seit='+version+'&privat='
  assert.equal((await c(since+0)).status,204)
  const commands=[remember,{art:'abos',id,aktiv:true},{art:'gelesen',id,anzahl:99},{art:'post',nummern:[number,number]}]
  const results=await Promise.all(commands.map(command=>c(target,command,3)))
  assert.deepEqual(results.map(r=>r.status),[200,200,200,200])
  const fresh=await (await c(since+0)).json()
  assert.equal(fresh.version,version)
  const p=fresh.profil.persoenlich
  assert.equal(p.stand,4)
  assert.deepEqual(p.gemerkt,[id])
  assert.deepEqual(p.abos,[id])
  assert.deepEqual(p.gelesen,{[id]:2})
  assert.deepEqual(p.post,[number])
  const old=await c(target,{art:'gelesen',id,anzahl:1},3)
  assert.deepEqual(await old.json(),p)
  assert.equal((await c(since+p.stand)).status,204)
  assert.equal((await b(since+0)).status,204)
  const foreign=await read(b)
  assert.deepEqual(foreign.profil.persoenlich,{})
  assert.ok(foreign.daten.konten.every(k=>!('persoenlich' in k || 'abos' in k || 'gemerkt' in k)))
})

test('A project discussion reaches only team and lead plus people personally mentioned',async t=>{
  const {a,pool,post: mails,ausgang: exit}=await launch(t)
  await pool.query("INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES ('mira@example.org','Mira',gen_random_uuid(),$1),('nora@example.org','Nora',gen_random_uuid(),$1)",[onSignIn({meinungen:revision})])
  const team={id:randomUUID(),name:'Technik',mitglieder:['Kai','Lea']}
  const project={id:randomUUID(),titel:'Projekt',phase:0,team:team.id,person:'Kai',ziel:''}
  assert.equal((await write(a,1,'teams',team)).status,200)
  assert.equal((await write(a,1,'projekte',project)).status,200)
  const f={id:randomUUID(),titel:'Wer hilft?',person:'Kim',zeit:Date.now(),grund:'Hallo @Mira',projekt:project.id,entwurf:'',verlauf:[],beitraege:[]}
  assert.equal((await write(a,1,'fragen',f)).status,200)
  await exit()
  assert.deepEqual(mails.map(m=>m.mail).sort(),[second,third,'mira@example.org'])
  assert.match(mails.find(m=>m.mail===second).text,/am Projekt mitarbeitest/)
  assert.match(mails.find(m=>m.mail==='mira@example.org').titel,/erwähnt/)
})

test('New discussions reach even large groups once, with their own opt-out and without sending for introductions',async t=>{
  const {a,b,c,post: mails,ausgang: exit,pool}=await launch(t)
  await pool.query(`INSERT INTO mitte.konto(mail,name,uid,teilnahme)
    SELECT 'beispiel-'||i||'@example.org','Beispiel '||i,gen_random_uuid(),$1 FROM generate_series(1,201) i`,[onSignIn({meinungen:revision})])
  const f={id:randomUUID(),titel:'Eine Idee',person:'Kim',zeit:Date.now(),grund:'Hallo @Kai',projekt:'',entwurf:'',verlauf:[],beitraege:[]}
  const save=async values=>{
    assert.equal((await write(a,1,'fragen',{...f,id:randomUUID(),...values})).status,200)
    await exit()
  }
  await save({})
  assert.equal(mails.length,203)
  assert.equal(new Set(mails.map(m=>m.mail)).size,203)
  assert.ok(!mails.some(m=>m.mail===mail))
  assert.match(mails.find(m=>m.mail===second).titel,/erwähnt/)
  const letter=mails.find(m=>m.mail===third)
  assert.match(letter.titel,/Eine Idee/)
  assert.match(letter.html,/Mitdiskutieren/)
  mails.length=0
  assert.equal((await c('/api/persoenlich',{art:'mail',schalter:'diskussion',aktiv:false},3)).status,200)
  await save({grund:'Eine weitere Idee'})
  assert.equal(mails.length,202)
  assert.ok(!mails.some(m=>m.mail===third))
  assert.equal((await read(c)).profil.hinweise[0].art,'diskussion')
  mails.length=0
  await save({vorstellung:true,grund:'Hallo zusammen'})
  assert.equal(mails.length,0)
  await save({grund:'Drittes Thema'})
  assert.equal(mails.length,202)
  mails.length=0
  await save({grund:'Noch ein Thema'})
  assert.equal(mails.length,0)
  assert.equal((await read(b)).profil.hinweise.filter(h=>h.art==='diskussion').length,4)
})

test('Replies arrive in the inbox even without email. Anyone taking part in the discussion can mute them',async t=>{
  const {a,b,c,post: mails,ausgang: exit}=await launch(t)
  const {id,antworten: replies}=await createDiscussion(a)
  await exit()
  assert.deepEqual(mails.map(m=>m.mail).sort(),[second,third])
  mails.length=0
  const target='/api/persoenlich'
  const replyMail={art:'mail',schalter:'antwort',aktiv:false}
  const follow=active=>b(target,{art:'abos',id,aktiv: active},2)
  const notices=async browser=>(await read(browser)).profil.hinweise.filter(h=>h.art==='antwort').map(h=>h.ziel)
  await replies(b,2,'Kai','Am Dienstag.')
  await exit()
  assert.deepEqual(mails.map(m=>m.mail),[mail])
  mails.length=0
  assert.equal((await a(target,replyMail,1)).status,200)
  assert.equal((await follow(false)).status,200)
  await replies(c,3,'Lea','Ich kann auch.')
  await exit()
  assert.deepEqual(mails,[])
  assert.deepEqual(await notices(a),[2,1].map(n=>'frage/'+id+'?kommentar='+n))
  assert.deepEqual(await notices(b),[])
  assert.equal((await follow(true)).status,200)
  await replies(c,3,'Lea','Ab 14 Uhr.')
  await exit()
  assert.deepEqual(mails.map(m=>m.mail),[second])
  assert.deepEqual(await notices(b),['frage/'+id+'?kommentar=3'])
})

test('Managing and closing a question check the role again on save',async t=>{
  const {a,b,c}=await launch(t)
  assert.equal((await b('/verwaltung')).status,403)
  assert.equal((await b('/verwaltung',{id:1,aktion:'sperren'})).status,403)
  assert.equal((await a('/verwaltung',{id:1,aktion:'sperren'})).status,403)
  const f={id:randomUUID(),titel:'Offene Frage',person:'Kai',zeit:1,grund:'',projekt:'',entwurf:'',verlauf:[],beitraege:[]}
  assert.equal((await write(b,2,'fragen',f)).status,200)
  assert.equal((await write(c,3,'fragen',{...f,zeit:2,zustimmung:['Lea']},1)).status,403)
  const closeEntry=person=>({...f,zeit:2,verlauf:[{person,zeit:2,abgeschlossen:true}]})
  assert.equal((await write(c,3,'fragen',closeEntry('Kai'),1)).status,403)
  assert.equal((await write(c,3,'fragen',closeEntry('Lea'),1)).status,403)
  assert.equal((await write(b,2,'fragen',closeEntry('Kai'),1)).status,200)
  assert.equal((await write(a,1,'fragen',{...f,verlauf:[...closeEntry('Kai').verlauf,{zeit:3,person:'Kim',abgeschlossen:false}]},2)).status,200)
})

test('Over 24 MB of new images fit into a discussion, over 25 MB leave no entry',async t=>{
  const {b,dateien: files}=await launch(t)
  // Uncompressed test images grow by about a third when sent as text.
  const png=height=>sharp({create:{width:2048,height,channels:3,background:'blue'}}).png({compressionLevel:0}).toBuffer()
  const large=await png(1400),small=await png(128)
  const mb=1024*1024
  assert.ok(3*large.length>24*mb && 3*large.length<25*mb && 3*large.length+small.length>25*mb)
  const images=[large,large,large,small].map((p,i)=>({
    id:String(i+1).padStart(16,'0'),format:'image/png',inhalt:p.toString('base64')
  }))
  const id=randomUUID(),before=files.size
  const send=pkg=>write(b,2,'fragen',{id,titel:'Bildvergleich',person:'Kai',zeit:1,projekt:'',entwurf:'',
    grund:pkg.map(b=>'![Beispiel](bild:'+b.id+')').join('\n'),verlauf:[],beitraege:[]},0,pkg)
  assert.equal((await send(images)).status,413)
  assert.equal(files.size,before)
  assert.equal((await read(b)).daten.fragen.some(f=>f.id===id),false)
  assert.equal((await send(images.slice(0,3))).status,200)
  assert.equal(files.size,before+3)
})

test('The opening post keeps its label and time with replies from an older app',async t=>{
  const {a,b,c,post: mails,ausgang: exit}=await launch(t)
  const f={id:randomUUID(),titel:'Erster Stand',person:'Kai',zeit:1,grund:'Text',projekt:'',entwurf:'',verlauf:[],beitraege:[]}
  assert.equal((await write(b,2,'fragen',f)).status,200)
  const fresh={...f,titel:'Korrigiert',grund:'Besserer Text',bearbeitet:true}
  assert.equal((await write(a,1,'fragen',fresh,1)).status,403)
  assert.equal((await write(b,2,'fragen',fresh,1)).status,200)
  assert.equal((await write(b,2,'fragen',{...fresh,grund:'Konflikt'},1)).status,409)
  assert.deepEqual((await read(c)).daten.fragen[0],fresh)
  await exit()
  assert.deepEqual(mails.map(m=>m.mail).sort(),[mail,third])
  assert.ok(mails.every(m=>m.titel.includes('Erster Stand')))
  const {bearbeitet: edited,...old}=fresh
  const reply={person:'Lea',inhalt:'Passt',anzahl:0,zustimmung:[],zeit:3}
  assert.equal((await write(c,3,'fragen',{...old,beitraege:[reply]},2)).status,200)
  const state=(await read(b)).daten.fragen[0]
  assert.equal(state.bearbeitet,true)
  assert.equal(state.beitraege[0].inhalt,'Passt')
  const to={...state,verlauf:[{person:'Kai',zeit:4,abgeschlossen:true}]}
  assert.equal((await write(b,2,'fragen',to,3)).status,200)
  assert.equal((await write(b,2,'fragen',{...to,grund:'Zu spät'},4)).status,403)
})

test('Only an assigned task may be in progress',async t=>{
  const {a,b}=await launch(t)
  const fresh={...task(),status:'arbeit',person:''}
  assert.equal((await write(a,1,'aufgaben',fresh)).status,400)
  assert.equal((await write(a,1,'aufgaben',{...fresh,person:'Unbekannt'})).status,400)
  assert.equal((await write(a,1,'aufgaben',{...fresh,status:'offen'})).status,200)
  const [base]=(await read(a)).daten.aufgaben
  const running={...base,status:'arbeit'}
  assert.equal((await write(a,1,'aufgaben',running,1)).status,400)
  assert.equal((await write(a,1,'aufgaben',{...running,person:'Kai'},1)).status,200)
  assert.equal((await write(b,2,'aufgaben',running,2)).status,400)
  assert.equal((await read(a)).daten.aufgaben[0].person,'Kai')
  assert.equal((await write(b,2,'aufgaben',{...running,person:'Kim'},2)).status,200)
  assert.equal((await write(a,1,'aufgaben',base,3)).status,200)
  assert.equal((await read(b)).daten.aufgaben[0].person,'')
})

test('Concurrent tasks, conflicts, no duplicate notices on retry',async t=>{
  const {a,b}=await launch(t)
  const x=task(),y=task()
  const results=await Promise.all([x,y].map(e=>write(a,1,'aufgaben',e)))
  assert.deepEqual(results.map(r=>r.status),[200,200])
  const state=await read(b)
  assert.equal(state.profil.hinweise.length,2)
  assert.equal(new Set(state.daten.aufgaben.map(a=>a.nummer)).size,2)
  assert.equal((await b('/api/stand?seit='+state.version)).status,204)
  assert.equal((await write(a,1,'aufgaben',x)).status,409)
  const current=state.daten.aufgaben[0]
  const attempt=await Promise.all([a,b].map((br,i)=>write(br,i+1,'aufgaben',{...current,titel:'Neu '+i},1)))
  assert.deepEqual(attempt.map(r=>r.status).sort(),[200,409])
  const foreign={...state.daten.aufgaben[1],kommentare:[{person:'Kim',inhalt:'Fremd',zeit:Date.now()}]}
  assert.equal((await write(b,2,'aufgaben',foreign,1)).status,403)
})
test('Only admins may record decisions. The previous history is preserved',async t=>{
  const {a,b,c}=await launch(t)
  const f={id:randomUUID(),titel:'Welche Aufgabe?',zeit:Date.now(),projekt:'',grund:'',person:'Kai',entwurf:'',beitraege:[],verlauf:[]}
  assert.equal((await write(b,2,'fragen',f)).status,200)
  const fresh={...f,verlauf:[{zeit:Date.now(),person:'Kim',grund:'Testlauf',ergebnis:'Erste Aufgabe'}]}
  assert.equal((await write(c,3,'fragen',fresh,1)).status,403)
  assert.equal((await write(a,1,'fragen',fresh,1)).status,200)
  assert.equal((await read(a)).daten.fragen.find(e=>e.id===f.id).zustimmung,undefined)
  assert.equal((await write(a,1,'fragen',f,2)).status,403)
  assert.equal((await read(c)).profil.hinweise.length,2)
})

test('Votes against survive replies from v0.2 and are replaced per person by an old like',async t=>{
  const {pool,a,b,c}=await launch(t)
  const id=randomUUID()
  const question=async()=>(await read(a)).daten.fragen.find(f=>f.id===id)
  const old=async()=>(await pool.query("SELECT inhalt FROM mitte.eintrag WHERE bereich='fragen' AND id=$1",[id])).rows[0].inhalt
  // v0.2 writes only the previous columns.
  const previous=content=>pool.query(`UPDATE mitte.eintrag SET inhalt=$2,zusatz=NULL,fassung=fassung+1
    WHERE bereich='fragen' AND id=$1`,[id,content])
  const f={id,titel:'Testfrage',zeit:1,projekt:'',grund:'',person:'Kai',entwurf:'',beitraege:[],verlauf:[]}
  assert.equal((await write(b,2,'fragen',f)).status,200)
  const post={person:'Kim',inhalt:'Antwort',zeit:2,anzahl:0,zustimmung:[]}
  const withParts={...f,zeit:2,beitraege:[post]}
  assert.equal((await write(a,1,'fragen',withParts,1)).status,200)
  const votes=rejection=>({...withParts,ablehnung: rejection,beitraege:[{...post,ablehnung: rejection}]})
  assert.equal((await write(c,3,'fragen',votes(['Lea']),2)).status,200)
  assert.equal((await write(a,1,'fragen',votes(['Lea','Kim']),3)).status,200)
  assert.deepEqual(await old(),withParts)
  const fromOld={...withParts,zeit:3,beitraege:[post,{...post,zeit:3,inhalt:'Noch eine Antwort'}]}
  await previous(fromOld)
  assert.deepEqual((await question()).ablehnung,['Lea','Kim'])
  assert.deepEqual((await question()).beitraege[0].ablehnung,['Lea','Kim'])
  await previous({...fromOld,zustimmung:['Lea'],beitraege:[{...post,zustimmung:['Kim']},fromOld.beitraege[1]]})
  await previous(fromOld)
  const fresh=await question()
  assert.deepEqual(fresh.ablehnung,['Kim'])
  assert.deepEqual(fresh.beitraege[0].ablehnung,['Lea'])
  assert.equal((await write(a,1,'fragen',{...fresh,ablehnung:[]},7)).status,200)
  const without={...fromOld,beitraege:[{...post,ablehnung:[]},fromOld.beitraege[1]]}
  assert.equal((await write(c,3,'fragen',without,8)).status,200)
  assert.deepEqual(await old(),fromOld)
  assert.deepEqual(await question(),fromOld)
  assert.equal((await write(b,2,'fragen',{...without,verlauf:[{zeit:4,person:'Kai',abgeschlossen:true}]},9)).status,200)
})

test('The opening post of a discussion gets approval too. Each person changes only their own',async t=>{
  const {pool,a,b,c}=await launch(t)
  const f={id:randomUUID(),titel:'Welche Aufgabe?',zeit:Date.now(),projekt:'',grund:'',person:'Kai',entwurf:'',beitraege:[],verlauf:[]}
  const question=async()=>(await read(c)).daten.fragen.find(x=>x.id===f.id)
  assert.equal((await write(b,2,'fragen',{...f,zustimmung:['Kai']})).status,403)
  // Existing discussions do not have a field for approval yet.
  assert.equal((await write(b,2,'fragen',f)).status,200)
  assert.equal((await question()).zustimmung,undefined)
  const notices=async()=>(await pool.query('SELECT count(*)::int n FROM mitte.hinweis')).rows[0].n
  const before=await notices()
  assert.equal((await write(c,3,'fragen',{...f,zustimmung:['Kai']},1)).status,403)
  assert.equal((await write(c,3,'fragen',{...f,zustimmung:['Lea','Lea']},1)).status,403)
  assert.equal((await write(c,3,'fragen',{...f,zustimmung:'Lea'},1)).status,400)
  assert.equal((await write(c,3,'fragen',{...f,zustimmung:['Lea']},1)).status,200)
  assert.equal((await write(b,2,'fragen',{...f,zustimmung:['Kai']},1)).status,409)
  assert.equal((await write(b,2,'fragen',{...f,zustimmung:['Kai']},2)).status,403)
  assert.equal((await write(b,2,'fragen',{...f,zustimmung:['Lea','Kai']},2)).status,200)
  assert.equal((await write(c,3,'fragen',{...f,zustimmung:['Kai']},3)).status,200)
  assert.equal(await notices(),before)
  // An older UI does not send the field when replying and closing.
  const reply={person:'Lea',inhalt:'Die erste.',zeit:Date.now(),anzahl:0,zustimmung:[]}
  assert.equal((await write(c,3,'fragen',{...f,beitraege:[reply]},4)).status,200)
  assert.deepEqual((await question()).zustimmung,['Kai'])
  const to={...f,beitraege:[reply],verlauf:[{zeit:Date.now(),person:'Kim',grund:'Testlauf',ergebnis:'Erste Aufgabe'}]}
  assert.equal((await write(a,1,'fragen',{...to,zustimmung:['Kai','Kim']},5)).status,403)
  assert.equal((await write(a,1,'fragen',to,5)).status,200)
  assert.deepEqual((await question()).zustimmung,['Kai'])
  assert.equal((await write(c,3,'fragen',{...to,zustimmung:['Kai','Lea']},6)).status,403)
})

test('The outbox retries failed emails and skips blocked people',async t=>{
  const {pool,a,versand: delivery,post: mails}=await launch(t)
  const create=()=>pool.query("INSERT INTO mitte.hinweis(konto,art,ziel,status) VALUES(2,'direkt','nachrichten','offen')")
  const status=async ()=>(await pool.query('SELECT status FROM mitte.hinweis ORDER BY id DESC LIMIT 1')).rows[0].status
  await create()
  const error=outbox(pool,{...delivery,senden:async()=>{throw new Error('Test')}} ,'https://staging.mitte.de')
  await error()
  assert.equal(await status(),'offen')
  const send=outbox(pool,delivery,'https://staging.mitte.de')
  await send()
  assert.equal(mails.length,0)
  await pool.query('UPDATE mitte.hinweis SET ab=now()')
  await Promise.all([send(),outbox(pool,delivery,'https://staging.mitte.de')()])
  assert.equal(await status(),'versandt')
  assert.equal(mails.length,1)
  await create()
  await a('/verwaltung',{id:'2',aktion:'sperren'})
  await send()
  assert.equal(await status(),'gesperrt')
  assert.equal(mails.length,1)
})

test('Projects start open. Another status is only possible with a team and responsibility',async t=>{
  const {a,b,c}=await launch(t)
  const id=randomUUID()
  const fresh={id,titel:'Vorhaben',ziel:''}
  assert.equal((await write(b,2,'projekte',fresh)).status,200)
  const isOpen={...fresh,team:'',person:'',phase:4}
  const myState=await read(b)
  assert.deepEqual(myState.daten.projekte,[isOpen])
  assert.deepEqual(myState.profil.eigeneProjekte,[id])
  assert.deepEqual((await read(c)).profil.eigeneProjekte,[])
  const team={id:randomUUID(),name:'Technik',mitglieder:['Kai']}
  const foreign={id:randomUUID(),name:'Forschung',mitglieder:['Lea']}
  assert.equal((await write(b,2,'teams',team)).status,200)
  assert.equal((await write(c,3,'teams',foreign)).status,200)
  const save=async (value,nr=1)=> (await write(b,2,'projekte',{...isOpen,...value},nr)).status
  assert.equal(await save({phase:0}),400)
  assert.equal(await save({phase:1,team:team.id}),400)
  assert.equal(await save({phase:2,person:'Kai'}),400)
  assert.equal(await save({phase:3,team:team.id,person:'Unbekannt'}),400)
  assert.equal(await save({phase:5,team:team.id,person:'Kai'}),400)
  assert.equal(await save({team:foreign.id}),403)
  assert.equal((await write(c,3,'projekte',{...isOpen,team:foreign.id},1)).status,403)
  assert.equal((await write(c,3,'projekte',{...isOpen,ziel:'Fremder Text'},1)).status,403)
  assert.equal((await write(a,1,'projekte',{...isOpen,phase:3},1)).status,400)
  assert.equal(await save({person:'Kai'}),200)
  assert.equal(await save({team:team.id},2),200)
  const active={team:team.id,person:'Kai',phase:0}
  assert.equal(await save(active,3),200)
  assert.equal(await save({team:team.id,phase:0},4),400)
  assert.equal(await save({},4),403)
  assert.equal((await write(a,1,'projekte',isOpen,4)).status,200)
  assert.deepEqual((await read(c)).daten.projekte,[isOpen])
  assert.equal(await save({ziel:'Ergänzung'},5),200)
})

test('Projects allow long descriptions and only known icons',async t=>{
  const {a}=await launch(t)
  const team={id:randomUUID(),name:'Technik',mitglieder:['Kim']}
  assert.equal((await write(a,1,'teams',team)).status,200)
  const project={id:randomUUID(),titel:'Projekt',phase:0,team:team.id,person:'Kim',
    ziel:'x'.repeat(100005)+'Ende',symbol:'code'}
  assert.equal((await write(a,1,'projekte',{...project,symbol:'fremd'})).status,400)
  assert.equal((await write(a,1,'projekte',project)).status,200)
  const saved=(await read(a)).daten.projekte.find(p=>p.id===project.id)
  assert.equal(saved.symbol,project.symbol)
  assert.equal(saved.ziel,project.ziel)
})

test('Only the responsible team can change its project. Article history is immutable',async t=>{
  const {a,b,c}=await launch(t)
  const team={id:randomUUID(),name:'Technik',mitglieder:['Kai']}
  assert.equal((await write(b,2,'teams',team)).status,200)
  assert.equal((await write(c,3,'teams',{...team,mitglieder:['Lea']},1)).status,403)
  const project={id:randomUUID(),titel:'Projekt',phase:0,team:team.id,person:'Kai',ziel:''}
  assert.equal((await write(b,2,'projekte',project)).status,200)
  assert.equal((await write(c,3,'projekte',{...project,phase:2},1)).status,403)
  assert.equal((await write(a,1,'projekte',{...project,phase:2},1)).status,200)
  const f={id:randomUUID(),person:'Kai',zeit:Date.now(),titel:'Anleitung',inhalt:'Fassung eins'}
  const d={id:randomUUID(),fassungen:[f]}
  assert.equal((await write(b,2,'dokumente',d)).status,200)
  const fresh={...f,id:randomUUID(),person:'Lea',inhalt:'Fassung zwei'}
  assert.equal((await write(c,3,'dokumente',{...d,fassungen:[fresh]},1)).status,403)
  assert.equal((await write(c,3,'dokumente',{...d,fassungen:[f,fresh]},1)).status,200)
})

test('Articles notify only newly mentioned members per revision, with a link to the article',async t=>{
  const {a,b,c,post: mails,ausgang: exit}=await launch(t)
  const article={id:randomUUID(),fassungen:[]}
  const save=async content=>{
    const revision=article.fassungen.length
    article.fassungen.push({id:randomUUID(),person:'Kim',zeit:Date.now(),titel:'Anleitung',inhalt: content})
    assert.equal((await write(a,1,'dokumente',article,revision)).status,200)
    await exit.warten()
  }
  const target='wissen/'+article.id
  await save('Bitte prüfen, [@Kai](/os/mitglieder/2) und @Kai. Beispiel: `@Lea`')
  assert.deepEqual(mails.map(m=>m.mail),[second])
  const notice=(await read(b)).profil.hinweise[0]
  assert.equal(notice.ziel,target)
  const short='/api/stand?posteingang=1'
  const {hinweise: notices}=await (await b(short)).json()
  assert.deepEqual(notices,[{id:notice.id,art:'erwaehnung',ziel: target}])
  assert.deepEqual((await (await c(short)).json()).hinweise,[])
  assert.ok(mails[0].text.includes('/os/'+target))
  assert.equal((await read(c)).profil.hinweise.length,0)
  await save('Danke @Kai. Siehe [@Lea](/os/wissen/'+article.id+').')
  assert.equal(mails.length,1)
  await save('Danke @Kai. Bitte ergänzen, [@Lea](/os/mitglieder/3).')
  assert.deepEqual(mails.map(m=>m.mail),[second,third])
  assert.equal((await read(c)).profil.hinweise[0].ziel,target)
  assert.equal((await read(a)).profil.hinweise.length,0)
})

test('Article comments are preserved across revisions and only the author may edit them',async t=>{
  const {a,b,c}=await launch(t)
  const f={id:randomUUID(),person:'Kim',zeit:Date.now(),titel:'Anleitung',inhalt:'Anfang'}
  const old={id:randomUUID(),fassungen:[f]}
  const save=async (doc,revision=1)=>(await write(b,2,'dokumente',doc,revision)).status
  assert.equal((await write(a,1,'dokumente',old)).status,200)
  const post={person:'Kai',zeit:Date.now(),inhalt:'Bitte ergänzen, @Lea.'}
  for (const [k,status] of [[{person:'Kim'},403],[{inhalt:'  '},400],[{inhalt:'x'.repeat(100001)},400]]) {
    assert.equal(await save({...old,kommentare:[{...post,...k}]}),status)
  }
  const article={...old,kommentare:[post]}
  assert.equal(await save(article),200)
  const state=await read(a)
  assert.deepEqual(state.daten.dokumente,[article])
  assert.equal(state.profil.hinweise[0].ziel,'wissen/'+article.id+'/kommentare?kommentar=1')
  assert.equal((await read(c)).profil.hinweise[0].betreff,'Du wurdest erwähnt')
  assert.equal((await read(b)).profil.hinweise.length,0)
  assert.equal(await save(old,2),403)
  assert.equal(await save({...article,kommentare:[]},2),403)
  assert.equal(await save({...article,kommentare:[{...post,inhalt:'Ersetzt'}]},2),403)
  const fresh={...f,id:randomUUID(),inhalt:'Überarbeitet'}
  const supplemented={...article,fassungen:[f,fresh]}
  assert.equal((await write(a,1,'dokumente',supplemented,1)).status,409)
  assert.equal((await write(a,1,'dokumente',supplemented,2)).status,200)
  assert.deepEqual((await read(b)).daten.dokumente,[supplemented])
  assert.equal((await read(a)).profil.hinweise.length,1)
  const correction={...supplemented,kommentare:[{...post,inhalt:'Bitte ergänzen, @Lea und @Kim.',bearbeitet:true}]}
  assert.equal((await write(a,1,'dokumente',correction,3)).status,403)
  assert.equal(await save(correction,3),200)
  assert.deepEqual((await read(a)).daten.dokumente,[correction])
  assert.equal((await read(c)).profil.hinweise.length,1)
  assert.equal((await read(a)).profil.hinweise[0].betreff,'Du wurdest erwähnt')
})

test('Admins can resend pending invitations. Send approval is still required',async t=>{
  const {a,browser,pool,post: mails,versand: delivery,ursprung: origin}=await launch(t)
  const target='/api/einladung'
  const contact={mail:'einladung@example.org'}
  assert.equal((await browser()(target)).status,401)
  assert.equal((await a(target,contact)).status,403)
  assert.equal((await a(target,contact,1,'https://example.org')).status,403)
  assert.equal((await a(target,{mail:second},1)).status,409)
  assert.equal((await a(target,{mail:'fremd@example.invalid'},1)).status,422)
  const preview=await (await a(target)).text()
  assert.match(preview,/Kim lädt dich ein/)
  assert.match(preview,/mitte-os.png/)
  assert.ok(preview.includes(origin+'/einladung'))
  assert.equal(mails.length,0)
  assert.equal((await a(target,contact,1)).status,204)
  assert.equal((await a(target,contact,1)).status,429)
  assert.equal(mails.length,1)
  assert.equal(mails[0].html,preview)
  assert.ok(mails[0].text.includes(origin+'/einladung'))
  assert.equal(mails[0].mail,contact.mail)
  assert.equal((await browser()('/einladung',contact)).status,200)
  assert.match(mails.at(-1).text,/\d{6}/)
  delivery.senden=async()=>{throw new Error('Simulierter Ausfall')}
  assert.equal((await a(target,{mail:'ausfall@example.org'},1)).status,503)
  assert.equal((await pool.query("SELECT id FROM mitte.konto WHERE mail='ausfall@example.org'")).rowCount,0)
})

test('Members send their own invitations without admin permissions or information about other people\'s addresses',async t=>{
  const {a,b,c,browser,post: mails,pool}=await launch(t)
  const target='/api/einladung'
  const contact={mail:'einladen@example.org'}
  assert.equal((await browser()(target,contact,2)).status,401)
  assert.equal((await b('/verwaltung')).status,403)
  assert.equal((await b('/verwaltung',{aktion:'einladen',...contact})).status,403)
  assert.equal((await b(target,contact,1)).status,401)
  assert.equal((await b(target,contact,2,'https://example.org')).status,403)
  assert.equal((await b(target,{mail:'test@example.invalid'},2)).status,422)
  const preview=await (await b(target)).text()
  assert.match(preview,/Kai lädt dich ein/)
  assert.equal(mails.length,0)
  assert.equal((await b(target,{...contact,eingeladen_von:1,verwaltung:true},2)).status,204)
  assert.equal(mails[0].html,preview)
  assert.equal(mails[0].mail,contact.mail)
  assert.equal((await b(target,contact,2)).status,204)
  assert.equal(mails.length,1)
  await pool.query("UPDATE mitte.konto SET eingeladen_am=now()-interval '2 minutes' WHERE mail=$1",[contact.mail])
  assert.equal((await c(target,contact,3)).status,204)
  assert.equal((await b(target,{mail},2)).status,204)
  await a('/verwaltung',{aktion:'sperren',id:3})
  assert.equal((await b(target,{mail:third},2)).status,204)
  assert.equal((await c(target,contact,3)).status,401)
  assert.equal(mails.length,1)
  assert.equal((await b(target,contact,2)).status,204)
  assert.equal(mails.length,2)
  const guest=browser()
  await guest('/einladung',contact)
  const code=mails.at(-1).text.match(/\d{6}/)[0]
  assert.equal((await guest('/einladung',{...contact,code})).status,303)
  assert.equal((await guest('/einladung/abschliessen',{...contact,name:'Lina',passwort: password})).status,303)
  assert.deepEqual((await fetchData(b,2)).einladungen,[{name:'Lina',von:'Kai'}])
  assert.equal((await pool.query('SELECT verwaltung FROM mitte.konto WHERE mail=$1',[contact.mail])).rows[0].verwaltung,false)
})

const linkTarget='/api/einladungslink'
const fetchData=async (b,id,data={})=>{
  const r=await b(linkTarget,data,id)
  assert.equal(r.status,200)
  const reply=await r.json()
  return {...reply,link:new URL(reply.link).hash.slice(1)}
}
test('Every member has their own reusable link. Only admins see all assignments',async t=>{
  const {a,b,c,browser,post: mails,pool}=await launch(t)
  assert.equal((await browser()(linkTarget)).status,401)
  assert.equal((await b(linkTarget,{})).status,403)
  assert.equal((await b(linkTarget,{},1)).status,401)
  assert.equal((await b(linkTarget,{},2,'https://example.org')).status,403)
  const {link}=await fetchData(b,2)
  assert.match(link,/^[\w-]{32}$/)
  assert.equal((await fetchData(b,2)).link,link)
  assert.notEqual((await fetchData(c,3)).link,link)
  assert.ok(!JSON.stringify(await read(a)).includes(link))
  assert.equal((await browser()('/einladung',{link:'x'.repeat(32)})).status,410)
  assert.equal((await browser()('/passwort',{link,mail})).status,400)
  assert.equal((await browser()('/einladung',{link,mail:'test@example.invalid'})).status,422)
  assert.equal(mails.length,0)
  for (const name of ['Jan','Ida']) {
    const guest=browser()
    const target=name.toLowerCase()+'@example.org'
    assert.match(await (await guest('/einladung',{link})).text(),/Kai<\/strong> lädt dich zu MITTE OS ein/)
    const data={link,mail:target}
    await guest('/einladung',data)
    const code=mails.at(-1).text.match(/\d{6}/)[0]
    assert.match(mails.at(-1).html,/E-Mail bestätigen/)
    assert.ok(mails.at(-1).html.includes('>'+code+'<'))
    assert.ok(!mails.at(-1).html.includes(link))
    assert.equal((await pool.query('SELECT id FROM mitte.konto WHERE mail=$1',[target])).rowCount,0)
    assert.equal((await guest('/einladung',{mail:target,code})).status,401)
    assert.equal((await guest('/einladung',{...data,link:(await fetchData(c,3)).link,code})).status,401)
    const error=await guest('/einladung',{...data,code:'000000'})
    assert.equal(error.status,401)
    assert.ok((await error.text()).includes(link))
    assert.equal((await guest('/einladung',{...data,code})).status,303)
    assert.equal((await guest('/einladung',{...data,code})).status,401)
    assert.equal((await guest('/passwort/abschliessen')).status,401)
    assert.equal((await guest('/einladung/abschliessen',{mail:target,name,passwort: password,eingeladen_von:3,verwaltung:true})).headers.get('location'),'/zweiter-faktor')
    assert.equal((await guest('/api/stand')).status,401)
    assert.equal((await guest('/zweiter-faktor',{code:'123456'})).status,303)
    assert.equal((await read(guest)).profil.verwaltung,false)
  }
  const expected=[{name:'Ida',von:'Kai'},{name:'Jan',von:'Kai'}]
  assert.deepEqual((await fetchData(b,2)).einladungen,expected)
  assert.deepEqual((await fetchData(c,3)).einladungen,[])
  assert.deepEqual((await fetchData(a,1)).einladungen.slice(0,2),expected)
  assert.match(await (await a('/verwaltung')).text(),/Eingeladen von Kai/)
  assert.equal((await pool.query('SELECT * FROM mitte.linkcode')).rowCount,0)
})

test('Only new and still pending accounts can join via a link. No sending to registered or blocked people',async t=>{
  const {a,b,browser,pool,post: mails}=await launch(t)
  const {link}=await fetchData(b,2)
  const guest=browser()
  await a('/verwaltung',{aktion:'sperren',id:3})
  for (const mail of [second,third]) await guest('/einladung',{mail,link})
  assert.equal(mails.length,0)
  const target='auchpermail@example.org'
  await a('/verwaltung',{aktion:'einladen',mail:target})
  await guest('/einladung',{mail:target,link})
  assert.equal(mails.length,1)
  await guest('/einladung',{mail:target,link,code:mails[0].text.match(/\d{6}/)[0]})
  const ok=await guest('/einladung/abschliessen',{mail:target,name:'Leonie',passwort: password})
  assert.equal(ok.headers.get('location'),'/zweiter-faktor')
  assert.deepEqual((await fetchData(b,2)).einladungen,[{name:'Leonie',von:'Kai'}])
  assert.equal((await pool.query('SELECT eingeladen_von FROM mitte.konto WHERE mail=$1',[third])).rows[0].eingeladen_von,1)
})

test('Changing the link and blocking invalidate old links and sign-ins in progress',async t=>{
  const {a,b,browser,pool,post: mails}=await launch(t)
  const {link}=await fetchData(b,2)
  const guest=browser()
  const data={mail:'neu@example.org',link}
  await guest('/einladung',data)
  const code=mails[0].text.match(/\d{6}/)[0]
  await guest('/einladung',{...data,code})
  const fresh=await fetchData(b,2,{ersetzen:link})
  assert.notEqual(fresh.link,link)
  assert.equal((await b(linkTarget,{ersetzen:link},2)).status,409)
  assert.equal((await guest('/einladung',data)).status,410)
  assert.equal((await guest('/einladung/abschliessen',{mail:data.mail,name:'Neu',passwort: password})).status,401)
  assert.equal((await pool.query('SELECT id FROM mitte.konto WHERE mail=$1',[data.mail])).rowCount,0)
  await a('/verwaltung',{aktion:'sperren',id:2})
  assert.equal((await guest('/einladung',{link:fresh.link})).status,410)
  await a('/verwaltung',{aktion:'aktivieren',id:2})
  assert.equal((await guest('/einladung',{link:fresh.link})).status,410)
  assert.equal(mails.length,1)
})

test('Members can reply to closed tickets too. Only the author and admins change the status',async t=>{
  const {a,b,c,browser}=await launch(t)
  const ticket={id:randomUUID(),titel:'Karte',art:'wunsch',zeit:Date.now(),inhalt:'Orte anzeigen',person:'Kai',kommentare:[],erledigt:false}
  const send=(who,n,t,f=0,images=[])=>write(who,n,'feedback',t,f,images)
  assert.equal((await send(c,3,ticket)).status,403)
  const file={id:'1234567890123456',format:'video/mp4',inhalt:Buffer.from('kein Video').toString('base64')}
  assert.equal((await send(b,2,{...ticket,inhalt:'![Test](video:'+file.id+')'},0,[file])).status,400)
  assert.equal((await send(b,2,ticket)).status,200)
  assert.equal((await browser()('/api/stand')).status,401)
  assert.deepEqual((await read(c)).daten.feedback,[ticket])
  assert.equal((await read(a)).profil.hinweise[0].ziel,'feedback/'+ticket.id)
  assert.equal((await send(c,3,{...ticket,erledigt:true},1)).status,403)
  assert.equal((await send(a,1,{...ticket,titel:'Anderer Titel'},1)).status,403)
  ticket.erledigt=true
  assert.equal((await send(a,1,ticket,1)).status,200)
  ticket.kommentare.push({zeit:Date.now(),person:'Lea',inhalt:'Gute Idee!'})
  assert.equal((await send(c,3,ticket,2)).status,200)
  assert.deepEqual((await read(b)).daten.feedback[0].kommentare,ticket.kommentare)
  assert.equal((await read(b)).profil.hinweise[0].ziel,'feedback/'+ticket.id+'?kommentar=1')
  assert.equal((await send(b,2,{...ticket,kommentare:[]},3)).status,403)
  assert.equal((await send(b,2,{...ticket,erledigt:false},3)).status,200)
  const image='/api/bilder/'+(await read(a)).daten.konten.find(k=>k.name==='Kai').foto
  assert.equal((await c(image)).status,200)
  await a('/verwaltung',{aktion:'sperren',id:2})
  assert.equal((await c(image)).status,404)
})

test('Profile changes affect only your own account and only the changed fields',async t=>{
  const {a,b,browser,post: mails,dateien: files,pool}=await launch(t)
  const before=(await read(a)).daten.konten[0]
  const images=files.size
  const location=place=>registration({ort: place,alterOrt:before.ort,foto:null})
  const photo=()=>registration({ort:null,altesFoto:before.foto})
  assert.equal((await browser()('/api/profil',photo(),1)).status,401)
  assert.equal((await b('/api/profil',photo(),1)).status,401)
  assert.equal((await a('/api/profil',location('Ulm'),1,'https://example.org')).status,403)
  const foreign=location('Ulm')
  foreign.set('konto','2')
  assert.equal((await a('/api/profil',foreign,1)).status,400)
  for (const value of ['  ','x'.repeat(61)]) assert.equal((await a('/api/profil',location(value),1)).status,400)
  const broken=location('Ulm')
  broken.set('foto',new Blob(['Kein Bild'],{type:'image/png'}))
  broken.set('altesFoto',before.foto)
  assert.equal((await a('/api/profil',broken,1)).status,400)
  assert.deepEqual((await read(a)).daten.konten[0],before)

  const address='/api/bilder/'+before.foto
  assert.equal((await b(address)).status,200)
  const parallel=await Promise.all([a('/api/profil',location('  Ulm  '),1),a('/api/profil',photo(),1)])
  assert.deepEqual(parallel.map(r=>r.status),[200,200])
  const [fresh,other]=(await read(b)).daten.konten
  assert.equal(fresh.ort,'Ulm')
  assert.notEqual(fresh.foto,before.foto)
  assert.deepEqual(fresh,{...before,ort:'Ulm',foto:fresh.foto})
  assert.equal(other.ort,'Leipzig')
  assert.equal((await b(address)).status,404)
  assert.equal((await b('/api/bilder/'+fresh.foto)).headers.get('content-type'),'image/jpeg')
  assert.equal((await a('/api/profil',photo(),1)).status,409)
  assert.equal((await a('/api/profil',location('Bonn'),1)).status,409)
  assert.deepEqual((await read(a)).daten.konten[0],fresh)
  const change=(post,oldPost='')=>a('/api/profil',registration({beitrag: post,alterBeitrag: oldPost,ort:null,foto:null}),1)
  assert.equal((await change('a'.repeat(301))).status,400)
  assert.equal((await change('Redaktion')).status,200)
  assert.equal((await read(b)).daten.konten[0].beitrag,'Redaktion')
  assert.equal((await change('Forschung')).status,409)
  assert.equal((await change('','Redaktion')).status,200)
  assert.equal((await read(b)).daten.konten[0].beitrag,'')
  assert.equal(files.size,images)
  assert.equal(mails.length,0)
  assert.equal((await pool.query("SELECT count(*)::int AS zahl FROM mitte.eintrag WHERE bereich='profil' AND autor=1")).rows[0].zahl,1)
})

test('Contact details are optional, visible to members and editable only in your own profile',async t=>{
  const {a,b,browser,pool}=await launch(t)
  const send=(who,values,id=1)=>who('/api/profil',registration({ort:null,foto:null,...values}),id)
  const kim=async who=>(await read(who)).daten.konten[0]
  const before=await kim(b)
  assert.equal('kontakt' in before,false)
  const values={instagram:'@kim','bisher-instagram':'',kontaktmail:'hallo@example.org','bisher-kontaktmail':'',
    webseite1:'example.org','bisher-webseite1':''}
  assert.equal((await send(browser(),values)).status,401)
  assert.equal((await send(b,values)).status,401)
  assert.equal((await send(a,{...values,konto:'2'})).status,400)
  assert.equal((await send(a,{...values,webseite3:'example.net','bisher-webseite3':''})).status,400)
  assert.equal((await send(a,{x:'https://example.org/kim','bisher-x':''})).status,400)
  assert.deepEqual(await kim(b),before)

  assert.equal((await send(a,values)).status,200)
  const contact={instagram:'https://www.instagram.com/kim',kontaktmail:'hallo@example.org',webseite1:'https://example.org/'}
  assert.deepEqual(await kim(b),{...before,kontakt: contact})
  assert.equal(JSON.stringify((await read(b)).daten).includes(mail),false)
  assert.equal((await send(a,{instagram:'andere','bisher-instagram':''})).status,409)

  // Older programs send only the previous fields.
  assert.equal((await send(a,{ort:'Ulm',alterOrt:before.ort,beitrag:'Redaktion',alterBeitrag:before.beitrag})).status,200)
  assert.deepEqual((await kim(b)).kontakt,contact)
  const parallel=await Promise.all([send(a,{github:'kim','bisher-github':''}),send(a,{telefon:'030 1234567','bisher-telefon':''})])
  assert.deepEqual(parallel.map(r=>r.status),[200,200])
  assert.deepEqual((await kim(b)).kontakt,{...contact,github:'https://github.com/kim',telefon:'030 1234567'})
  const everything=(await kim(a)).kontakt
  assert.equal((await send(a,Object.fromEntries(Object.entries(everything).flatMap(([k,w])=>[[k,''],['bisher-'+k,w]])))).status,200)
  assert.equal('kontakt' in await kim(b),false)

  await pool.query("DELETE FROM mitte.bild WHERE bereich='profil' AND eintrag IN (SELECT id FROM mitte.eintrag WHERE autor=2)")
  await pool.query("DELETE FROM mitte.eintrag WHERE bereich='profil' AND autor=2")
  assert.equal((await send(b,{github:'kai','bisher-github':''},2)).status,200)
  assert.deepEqual((await read(a)).daten.konten[1].kontakt,{github:'https://github.com/kai'})
})

test('An existing account without a profile entry can add a photo first',async t=>{
  const {a,b,pool}=await launch(t)
  await pool.query("DELETE FROM mitte.bild WHERE bereich='profil' AND eintrag IN (SELECT id FROM mitte.eintrag WHERE autor=1)")
  await pool.query("DELETE FROM mitte.eintrag WHERE bereich='profil' AND autor=1")
  await pool.query("UPDATE mitte.konto SET ort='' WHERE id=1")
  const r=await a('/api/profil',registration({ort:null,altesFoto:''}),1)
  assert.equal(r.status,200)
  const photo=(await r.json()).foto
  assert.equal((await b('/api/bilder/'+photo)).status,200)
  assert.equal((await a('/api/profil',registration({ort:'Bonn',alterOrt:'',foto:null}),1)).status,200)
  const person=(await read(b)).daten.konten[0]
  assert.equal(person.foto,photo)
  assert.equal(person.ort,'Bonn')
})
test('The text preview belongs only to the recipient and works even after a failed attempt',async t=>{
  const {a,b,c,pool,post: mails,versand: delivery,ausgang: exit}=await launch(t)
  const target='/api/mailvorschau'
  assert.equal((await read(c)).profil.mailvorschau,true)
  assert.equal((await b(target,{aktiv:false},3)).status,401)
  assert.equal((await c(target,{aktiv:'false'},3)).status,400)
  const m={id:randomUUID(),von:'Kai',an:'Lea',inhalt:'Nur für Lea',zeit:Date.now(),gelesen:[]}
  const send=delivery.senden
  delivery.senden=async()=>{throw new Error('Simulierter Ausfall')}
  assert.equal((await write(b,2,'nachrichten',m)).status,200)
  await exit()
  const isOpen=(await pool.query('SELECT kontext,status FROM mitte.hinweis')).rows[0]
  assert.equal(isOpen.status,'offen')
  assert.deepEqual(isOpen.kontext,{autor:2,nachricht:m.id})
  assert.equal((await c(target,{aktiv:false},3)).status,200)
  assert.equal((await read(c)).profil.mailvorschau,false)
  assert.equal((await read(b)).profil.mailvorschau,true)
  assert.ok(!(await read(a)).daten.konten.some(k=>'mailvorschau' in k))
  delivery.senden=send
  await pool.query("UPDATE mitte.hinweis SET ab=now()")
  await exit()
  assert.equal(mails.length,1)
  assert.equal(mails[0].mail,third)
  assert.match(mails[0].html,/Kai/)
  assert.match(mails[0].html,/cid:profil@mitte.de/)
  assert.ok(mails[0].optionen.hinweis)
  assert.doesNotMatch(mails[0].html+mails[0].text,/Nur für Lea/)
  assert.equal((await pool.query('SELECT kontext FROM mitte.hinweis')).rows[0].kontext,null)
  // Even a wrongly assigned send job must not pass on the message.
  await pool.query("INSERT INTO mitte.hinweis(konto,art,ziel,status,kontext) VALUES(1,'direkt','nachrichten','offen',$1)",[isOpen.kontext])
  await exit()
  assert.equal(mails.length,1)
  assert.equal((await pool.query('SELECT status FROM mitte.hinweis WHERE konto=1')).rows[0].status,'gesperrt')
})

test('A missing profile photo prevents neither the comment nor the link to the matching place',async t=>{
  const {a,b,pool,post: mails,ausgang: exit,speicher: storage}=await launch(t)
  const job=task()
  assert.equal((await write(a,1,'aufgaben',job)).status,200)
  await exit()
  assert.equal(mails.length,1)
  assert.match(mails[0].html,/MIT-01/)
  assert.match(mails[0].text,/Kim hat dir diese Aufgabe zugewiesen/)
  assert.match(mails[0].text,/Priorität · Normal/)
  storage.lesen=async()=>{throw new Error('Foto nicht verfügbar')}
  job.kommentare=['Erster Beitrag','Zweiter Beitrag'].map(content=>({inhalt: content,person:'Kai',zeit:Date.now()}))
  assert.equal((await write(b,2,'aufgaben',job,1)).status,200)
  await exit()
  // The second comment waits for the combined mail. On its own, it keeps the detailed template.
  assert.equal(mails.length,2)
  assert.equal((await pool.query("UPDATE mitte.hinweis SET ab=now() WHERE status='offen' AND ab>now()+interval '29 minutes'")).rowCount,1)
  await exit()
  assert.equal(mails.length,3)
  for (const [i,letter] of mails.slice(1).entries()) {
    assert.equal(letter.mail,mail)
    assert.ok(letter.html.includes(job.kommentare[i].inhalt))
    assert.ok(letter.html.includes('?kommentar='+(i+1)))
    assert.match(letter.html,/>K<\/div>/)
    assert.doesNotMatch(letter.html,/cid:/)
    assert.equal(letter.optionen.foto,undefined)
  }
})

test('A reply reference survives corrections, likes and reloading without a text copy',async t=>{
  const {a,b,pool}=await launch(t)
  const f={id:randomUUID(),titel:'Wer testet?',person:'Kim',zeit:Date.now(),grund:'',
    projekt:'',entwurf:'',verlauf:[],beitraege:[]}
  assert.equal((await write(a,1,'fragen',f)).status,200)
  const original={person:'Kim',zeit:Date.now(),inhalt:'Wer hat Zeit?',anzahl:0,zustimmung:[]}
  f.beitraege.push(original)
  assert.equal((await write(a,1,'fragen',f,1)).status,200)
  const reply={...original,person:'Kai',inhalt:'Morgen!',antwortAuf:1}
  f.beitraege.push(reply)
  assert.equal((await write(b,2,'fragen',f,2)).status,200)
  Object.assign(original,{inhalt:'Wer kann morgen testen?',bearbeitet:true})
  reply.zustimmung=['Kim']
  assert.equal((await write(a,1,'fragen',f,3)).status,200)
  const {inhalt: content,zusatz: extra}=(await pool.query('SELECT inhalt,zusatz FROM mitte.eintrag WHERE id=$1',[f.id])).rows[0]
  assert.ok(!('antwortAuf' in content.beitraege[1]))
  assert.deepEqual(extra.antworten,[[1,1]])
  assert.deepEqual((await read(b)).daten.fragen,[f])
})

test('v0.1 can edit shared content without losing v0.2 features',async t=>{
  const {a,pool}=await launch(t)
  const time=Date.now()
  const help={faehigkeiten:'Testen',aufwand:'20 Minuten',kontakt:'Kim',einstieg:true,zeit: time}
  const x={...task(),hilfe: help}
  const f={id:randomUUID(),titel:'Hallo',person:'Kim',zeit: time,grund:'Ich bin Kim',vorstellung:true,
    projekt:'',entwurf:'',verlauf:[],beitraege:[]}
  assert.equal((await write(a,1,'fragen',f)).status,200)
  assert.equal((await write(a,1,'aufgaben',x)).status,200)
  const comment={person:'Kim',zeit: time,inhalt:'Erste Fassung'}
  x.kommentare.push(comment)
  assert.equal((await write(a,1,'aufgaben',x,1)).status,200)
  Object.assign(comment,{inhalt:'Zweite Fassung',bearbeitet:true})
  assert.equal((await write(a,1,'aufgaben',x,2)).status,200)
  const old=async id=>(await pool.query('SELECT inhalt FROM mitte.eintrag WHERE id=$1',[id])).rows[0].inhalt
  assert.ok(!('vorstellung' in await old(f.id)))
  const value=await old(x.id)
  assert.ok(!('hilfe' in value))
  assert.deepEqual(value.kommentare,[{person:'Kim',zeit:comment.zeit,inhalt:'Zweite Fassung'}])
  value.kommentare.push({person:'Kai',zeit:time+1,inhalt:'Ich helfe mit.'})
  await pool.query('UPDATE mitte.eintrag SET inhalt=$1,fassung=fassung+1 WHERE id=$2',[value,x.id])
  const {daten: data}=await read(a)
  assert.deepEqual(data.fragen,[f])
  assert.deepEqual(data.aufgaben,[{...x,kommentare:[comment,value.kommentare[1]]}])
  delete x.hilfe
  x.kommentare=value.kommentare
  x.kommentare[0]=comment
  assert.equal((await write(a,1,'aufgaben',x,4)).status,200)
  assert.deepEqual((await read(a)).daten.aufgaben,[x])
})
