import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {testEnvironment} from './test-environment.mjs'
import {onSignIn,revision} from '../apps/staging/participation.mjs'
import {accountDeletion} from '../apps/staging/account-deletion.mjs'
import {load,save,pollResult} from '../apps/staging/data.mjs'
import {backUp} from '../apps/staging/backup.mjs'

const password=randomUUID(),code='123456',path='/api/sicherheit'
const confirmed={aktion:'loeschen',geprueft:true,passwort: password,code}
const video={url:'wss://mitte-test.livekit.cloud',key:'test',secret:randomUUID()}

async function environment(t,testMode=false) {
  const u=await testEnvironment(t,0,false,testMode,'127.0.0.1',undefined,video,!testMode,false,!testMode)
  async function person(name,administration=false) {
    const uid=randomUUID(),mail=name.toLowerCase()+'@example.org'
    const {rows:[{id}]}=await u.pool.query('INSERT INTO mitte.konto(uid,mail,name,verwaltung,ort,teilnahme) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',[uid,mail,name,administration,'Bonn',onSignIn({meinungen:revision})])
    u.konten.set(uid,password)
    u.faktoren.add(uid)
    const identifier=randomUUID()
    await u.pool.query("INSERT INTO mitte.sitzung(kennung,konto,bis) VALUES($1,$2,now()+interval '1 hour')",[identifier,id])
    const b=u.browser()
    async function signIn(browser=b) {
      const r=await browser('/anmelden',{mail,passwort: password})
      return r.status===303?browser('/zweiter-faktor',{code}):r
    }
    await signIn()
    return {id,uid,name,mail,b,anmelden: signIn,profil:{id,name,mail,kennung: identifier,generation:0,verwaltung: administration}}
  }
  const set=(p,area,value,revision=0)=>save(u.pool,p.profil,{aenderungen:[{bereich: area,fassung: revision,wert:structuredClone(value)}],bilder:[]},u.speicher,u.versand)
  const state=async p=>(await load(u.pool,p.profil,null,u.versand)).daten
  const line=async(sql,...values)=>(await u.pool.query(sql,values)).rows[0]
  return {...u,setzen: set,stand: state,zeile: line,adam:await person('Adam',true),kim:await person('Kim'),lea:await person('Lea')}
}

test('After deletion, posts remain without a name. Personal details and access are removed',async t=>{
  const u=await environment(t),{pool,kim,lea,adam,zeile: line}=u
  await u.setzen(kim,'teams',{id:randomUUID(),name:'Runde',mitglieder:['Kim','Lea']})
  await u.setzen(kim,'teams',{id:randomUUID(),name:'Allein',mitglieder:['Kim']})
  const time=Date.now(),question={id:randomUUID(),titel:'Was hilft?',grund:'Kim schreibt selbst',projekt:'',person:'Kim',zeit: time,entwurf:'',verlauf:[],beitraege:[],
    umfrage:{optionen:['Heute','Morgen'],mehrfach:false,ohneNamen:false,frist:null}}
  await u.setzen(kim,'fragen',question)
  await pollResult(pool,kim.profil,question.id,{vorher:[],auswahl:[1]})
  const reply={...(await u.stand(lea)).fragen[0]}
  reply.zeit=time+1
  reply.beitraege=[{person:'Lea',zeit:time+1,inhalt:'Danke [@Kim](/os/mitglieder/'+kim.id+') und [@Lea](/os/mitglieder/'+lea.id+')',anzahl:0,zustimmung:[]}]
  await u.setzen(lea,'fragen',reply,1)
  const vote=(await u.stand(kim)).fragen[0]
  vote.beitraege[0].ablehnung=['Kim']
  await u.setzen(kim,'fragen',vote,2)
  await u.setzen(kim,'nachrichten',{id:randomUUID(),von:'Kim',an:'Lea',zeit: time,inhalt:'Hallo Lea',gelesen:[]})
  await u.setzen(lea,'aufgaben',{id:randomUUID(),titel:'Plakat',nummer:1,inhalt:'',erstelltVon:'Lea',kommentare:[],status:'offen',fertig:false,person:'Kim',prioritaet:'normal',projekt:'',
    hilfe:{faehigkeiten:'',aufwand:'',kontakt:'Kim',einstieg:false,zeit: time}})
  const profile=randomUUID()
  await pool.query("INSERT INTO mitte.eintrag(bereich,id,autor,inhalt,fassung) VALUES('profil',$1,$2,$3,1)",[profile,kim.id,{foto:'0123456789abcdef',beitrag:'Recherche',kontakt:{telefon:'123'}}])
  await pool.query("INSERT INTO mitte.bild(id,bereich,eintrag,format,pfad) VALUES('0123456789abcdef','profil',$1,'image/jpeg','foto')",[profile])
  u.dateien.set('foto',Buffer.from('Foto'))
  await pool.query("INSERT INTO mitte.bewerbung(name,mail,inhalt,eingang,zustand,konto) VALUES('Kim','kim@example.org','Bewerbung','2026-01-01','zugesagt',$1)",[kim.id])
  await pool.query("UPDATE mitte.konto SET beitragskonto='kim-git',persoenlich='{\"gemerkt\":[]}' WHERE id=$1",[kim.id])
  assert.equal((await kim.b(path,{aktion:'codes',passwort: password,code},kim.id)).status,200)

  // Without explicit consent or with a wrong proof, nothing happens.
  for (const wrong of [{geprueft:false},{code:'000000'},{passwort:'falsches-passwort'}]) {
    assert.equal((await kim.b(path,{...confirmed,...wrong},kim.id)).status,403)
  }
  assert.equal((await line('SELECT name FROM mitte.konto WHERE id=$1',kim.id)).name,'Kim')
  u.post.length=0
  const r=await kim.b(path,confirmed,kim.id)
  assert.deepEqual([r.status,await r.json()],[200,{ziel:'/anmelden?geloescht=1'}])
  assert.match(r.headers.get('set-cookie'),/sitzung=;.*Max-Age=0/)
  assert.match(await (await kim.b('/anmelden?geloescht=1')).text(),/Dein Konto wurde gelöscht/)
  assert.equal((await kim.anmelden()).status,401)
  assert.deepEqual(u.post.map(p=>[p.mail,p.titel]),[['kim@example.org','Dein MITTE-Konto wurde gelöscht']])

  const fresh='Ehemaliges Mitglied '+kim.id
  const k=await line('SELECT * FROM mitte.konto WHERE id=$1',kim.id)
  assert.deepEqual([k.name,k.mail,k.aktiv,k.ort,k.persoenlich,k.beitragskonto,k.beigetreten],[fresh,'geloescht:'+kim.id,false,'',{},null,null])
  assert.notEqual(k.uid,kim.uid)
  assert.ok(!u.konten.has(kim.uid) && !u.dateien.has('foto'))
  for (const table of ['sitzung','passkey','rueckweg','einmal','mcp_verbindung','einladungslink','bewerbung']) {
    assert.equal((await pool.query('SELECT 1 FROM mitte.'+table+' WHERE konto=$1',[kim.id])).rowCount,0,table)
  }
  assert.deepEqual((await line("SELECT inhalt FROM mitte.eintrag WHERE bereich='profil' AND autor=$1",kim.id)).inhalt,{})

  const d=await u.stand(lea)
  assert.ok(!d.konten.some(p=>p.konto===kim.id))
  assert.deepEqual(d.teams.map(x=>x.mitglieder),[['Lea'],[fresh]])
  assert.deepEqual([d.fragen[0].person,d.fragen[0].grund],[fresh,'Kim schreibt selbst'])
  assert.deepEqual(d.fragen[0].beitraege[0].ablehnung,[fresh])
  assert.equal(d.fragen[0].beitraege[0].inhalt,'Danke [@'+fresh+'](/os/mitglieder/'+kim.id+') und [@Lea](/os/mitglieder/'+lea.id+')')
  assert.deepEqual([d.nachrichten[0].von,d.nachrichten[0].inhalt],[fresh,'Hallo Lea'])
  assert.deepEqual([d.aufgaben[0].person,d.aufgaben[0].hilfe.kontakt],[fresh,fresh])
  // Even in the database itself, the name only remains in freely written text.
  const {rows}=await pool.query("SELECT inhalt-'grund' AS inhalt,zusatz,gegenstimmen,bezuege FROM mitte.eintrag")
  assert.ok(!JSON.stringify(rows).includes('Kim'))
  assert.deepEqual((await line('SELECT umfrage FROM mitte.eintrag WHERE id=$1',question.id)).umfrage.stimmen,{[kim.id]:[1]})

  // Others keep working on the same entries. The address is free again, the old account stays deleted.
  const f=(await u.stand(lea)).fragen[0],revision=(await line('SELECT fassung FROM mitte.eintrag WHERE id=$1',f.id)).fassung
  f.zeit=Date.now()
  f.beitraege.push({person:'Lea',zeit:f.zeit,inhalt:'Weiter',anzahl:0,zustimmung:[]})
  await u.setzen(lea,'fragen',f,revision)
  assert.equal((await u.stand(lea)).fragen[0].person,fresh)
  const page=await (await adam.b('/verwaltung')).text()
  assert.ok(!page.includes('geloescht:') && page.includes('lea@example.org'))
  assert.equal((await adam.b('/verwaltung',{aktion:'aktivieren',id:kim.id})).status,404)
  assert.equal((await adam.b('/verwaltung',{aktion:'einladen',mail:'kim@example.org'})).status,303)
  assert.equal(await backUp(pool,u.speicher,async()=>{}),true)
})

test('In quotes, only the names on clearly attributed sources disappear',async t=>{
  const u=await environment(t),{kim,lea}=u
  const id=randomUUID(),time=Date.now()
  await u.setzen(kim,'fragen',{id,titel:'Was hilft?',grund:'Ein Treffen',projekt:'',person:'Kim',zeit: time,entwurf:'',verlauf:[],beitraege:[]})
  async function reply(p,content) {
    const f=(await u.stand(p)).fragen[0]
    f.zeit++
    f.beitraege.push({person:p.name,zeit:f.zeit,inhalt: content,anzahl:0,zustimmung:[]})
    await u.setzen(p,'fragen',f,f.beitraege.length)
  }
  await reply(lea,'Wann?')
  await reply(kim,'Am Freitag')
  const link='/os/frage/'+id
  const quotes=name=>`> [${name}](${link})\n> Ein Treffen\n\n> [${name}](${link}?kommentar=2)\n> Am Freitag\n\n`
  const unchanged=[
    `> [Lea](${link}?kommentar=1)\n> Wann?`,
    `> [Kim](${link}?kommentar=1)\n> Andere Person`,
    `> [Kim](/os/frage/${randomUUID()})\n> Andere Diskussion`,
    `> [Hinweis](${link})\n> Eigener Linktext`,
    `Danke Kim! [Kim](${link})`,
    '```\n'+quotes('Kim')+'```'
  ].join('\n\n')
  await reply(lea,quotes('Kim')+unchanged)
  assert.equal((await kim.b(path,confirmed,kim.id)).status,200)
  const f=(await u.stand(lea)).fragen[0]
  assert.equal(f.beitraege[2].inhalt,quotes('Ehemaliges Mitglied '+kim.id)+unchanged)
})

test('Your own running recordings prevent the deletion. The last delete permission needs a confirmation',async t=>{
  const {pool,kim,lea,adam,zeile: line}=await environment(t)
  // Check both revisions together even without the standalone extension 009.
  if (!(await line("SELECT to_regclass('mitte.aufnahme') AS t")).t) {
    await pool.query('CREATE TABLE mitte.aufnahme(id uuid PRIMARY KEY,termin uuid,raum text,von integer,beteiligte integer[],status text)')
  }
  const event=randomUUID()
  const plan={vorgang:event,titel:'Runde',zeiten:[Math.ceil(Date.now()/60000)*60000+3600000],dauer:45,gaeste:[kim.id],ort:{art:'livekit'},fest:true}
  assert.equal((await lea.b('/api/termine',plan,lea.id)).status,200)
  async function recording(involved) {
    const id=randomUUID()
    await pool.query("INSERT INTO mitte.aufnahme(id,termin,raum,von,beteiligte,status) VALUES ($1,$2,'test',$3,$4,'fertig')",[id,event,kim.id,involved])
    return id
  }
  const alone=await recording([kim.id]),together=await recording([kim.id,lea.id]),foreign=await recording([adam.id])
  const status=async id=>(await line('SELECT status FROM mitte.aufnahme WHERE id=$1',id)).status
  const withRecordings={...confirmed,aufnahmenLoeschen:true}
  for (const value of ['startet','laeuft','stoppt']) {
    await pool.query('UPDATE mitte.aufnahme SET status=$2 WHERE id=$1',[alone,value])
    assert.equal((await kim.b(path,withRecordings,kim.id)).status,423)
    assert.equal(await status(alone),value)
  }
  await pool.query("UPDATE mitte.aufnahme SET status='fertig' WHERE id=$1",[alone])
  // If the person who started it is blocked, only Lea still has a
  // delete permission.
  await pool.query('UPDATE mitte.konto SET aktiv=false WHERE id=$1',[kim.id])
  for (const value of ['startet','laeuft','stoppt']) {
    await pool.query('UPDATE mitte.aufnahme SET status=$2 WHERE id=$1',[together,value])
    assert.equal((await lea.b(path,withRecordings,lea.id)).status,423)
    assert.equal(await status(together),value)
  }
  await pool.query("UPDATE mitte.aufnahme SET status='fertig' WHERE id=$1",[together])
  await pool.query('UPDATE mitte.konto SET aktiv=true WHERE id=$1',[kim.id])
  assert.equal((await kim.b(path,confirmed,kim.id)).status,428)
  assert.equal(await status(alone),'fertig')
  assert.equal((await kim.b(path,withRecordings,kim.id)).status,200)
  assert.equal(await status(alone),'geloescht')
  assert.equal(await status(together),'fertig')
  assert.equal(await status(foreign),'fertig')
  assert.equal((await lea.b(path,confirmed,lea.id)).status,428)
  assert.equal((await lea.b(path,withRecordings,lea.id)).status,200)
  assert.equal(await status(together),'geloescht')
})

test('Your own upcoming events are canceled, the member leaves all others',async t=>{
  const u=await environment(t),{pool,kim,lea,adam,zeile: line}=u
  const time=Math.ceil(Date.now()/60000)*60000+3600000
  async function event(from,guests,fields) {
    const id=randomUUID()
    const r=await from.b('/api/termine',{vorgang:id,titel:'Runde',zeiten:[time],dauer:45,gaeste: guests,ort:{art:'livekit'},...fields},from.id)
    assert.equal(r.status,200)
    return id
  }
  const withMail=await event(kim,[lea.id],{fest:true,perMail:true}),still=await event(kim,[lea.id]),foreign=await event(lea,[kim.id],{fest:true}),past=await event(kim,[lea.id],{fest:true})
  await pool.query("UPDATE mitte.termin SET inhalt=inhalt||'{\"zeit\":60000,\"zeiten\":[60000]}' WHERE id=$1",[past])
  await u.ausgang.warten()
  u.post.length=0
  assert.equal((await kim.b(path,confirmed,kim.id)).status,200)
  await u.ausgang.warten()
  const content=async id=>(await line('SELECT inhalt FROM mitte.termin WHERE id=$1',id)).inhalt
  assert.ok((await content(withMail)).abgesagt && (await content(still)).abgesagt)
  assert.deepEqual((await content(foreign)).kreis,[lea.id])
  assert.equal((await content(past)).abgesagt,undefined)
  const cancel=u.post.filter(p=>p.titel.startsWith('Abgesagt'))
  assert.deepEqual(cancel.map(p=>p.mail),['lea@example.org'])
  assert.match(cancel[0].text,/Ehemaliges Mitglied \d+ hat das Treffen abgesagt/)
  assert.match(String(cancel[0].optionen.kalender),/METHOD:CANCEL/)
})

test('Admins, other people\'s profiles and staging cannot delete an account',async t=>{
  const u=await environment(t),{adam,kim,lea}=u
  assert.equal((await adam.b(path,confirmed,adam.id)).status,403)
  assert.equal((await kim.b(path,confirmed,lea.id)).status,401)
  const {loeschen: remove}=accountDeletion(u.pool,u.anbieter,u.speicher)
  await assert.rejects(remove({...kim.profil,freigabe:randomUUID()}),{status:403})
  await assert.rejects(remove({...kim.profil,generation:9}),{status:401})
  const s=await environment(t,true)
  assert.equal((await s.kim.b(path,confirmed,s.kim.id)).status,403)
  for (const x of [u,s]) assert.equal((await x.pool.query('SELECT 1 FROM mitte.konto WHERE aktiv')).rowCount,3)
})

test('If the sign-in service fails, the account is still closed and the rest is completed later',async t=>{
  const u=await environment(t),{kim,lea,zeile: line}=u
  const remove=u.anbieter.entfernen
  u.anbieter.entfernen=async()=>{throw new Error('Ausfall')}
  assert.equal((await kim.b(path,confirmed,kim.id)).status,200)
  assert.equal((await kim.anmelden()).status,401)
  assert.deepEqual(await line('SELECT mail,uid FROM mitte.konto WHERE id=$1',kim.id),{mail:'loeschung-offen:'+kim.id,uid:kim.uid})
  const {catchUp}=accountDeletion(u.pool,u.anbieter,u.speicher)
  await catchUp()
  assert.ok(u.konten.has(kim.uid))
  u.anbieter.entfernen=remove
  await catchUp()
  assert.equal((await line('SELECT mail FROM mitte.konto WHERE id=$1',kim.id)).mail,'geloescht:'+kim.id)
  assert.ok(!u.konten.has(kim.uid) && u.konten.has(lea.uid))
})

test('The application service\'s existing permissions are enough for deletion',async t=>{
  const u=await environment(t),{kim}=u
  await u.setzen(kim,'teams',{id:randomUUID(),name:'Runde',mitglieder:['Kim','Lea']})
  const db=await u.pool.connect()
  await db.query('BEGIN')
  try {
    // The role applies to the whole instance and disappears again with the
    // rollback.
    await db.query(await readFile(new URL('../apps/staging/access-rights.sql',import.meta.url),'utf8'))
    await db.query('SET LOCAL ROLE mitte_staging')
    const query=(sql,...remainder)=>['BEGIN','COMMIT'].includes(sql)?undefined:db.query(sql,...remainder)
    await accountDeletion({query,connect:async()=>({query,release(){}})},u.anbieter,u.speicher).loeschen(kim.profil)
    assert.equal((await db.query('SELECT mail FROM mitte.konto WHERE id=$1',[kim.id])).rows[0].mail,'geloescht:'+kim.id)
  } finally {
    await db.query('ROLLBACK')
    db.release()
  }
})
