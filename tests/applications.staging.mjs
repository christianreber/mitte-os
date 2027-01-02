import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { gunzipSync, gzipSync } from 'node:zlib'
import { testEnvironment } from './test-environment.mjs'
import { onSignIn, revision } from '../apps/staging/participation.mjs'
import { backUp,restore } from '../apps/staging/backup.mjs'

const password=randomUUID()
const application=(mail='nora@example.org')=>({aktion:'eingang',name:'Nora Beispiel',mail,inhalt:'Ich möchte\nmitarbeiten.',eingang:'2026-01-15'})

async function launch(t) {
  const u=await testEnvironment(t)
  await u.pool.query("INSERT INTO mitte.konto(mail,verwaltung) VALUES('kim@example.org',true),('kai@example.org',false)")
  const signIn=async (mail,name)=>{
    const b=u.browser()
    assert.equal((await b('/einladung',{mail})).status,200)
    const code=u.post.at(-1).text.match(/\d{6}/)[0]
    await b('/einladung',{mail,code})
    await b('/einladung/abschliessen',{mail,name,passwort: password})
    assert.equal((await b('/zweiter-faktor',{code:'123456'})).headers.get('location'),'/os/')
    return b
  }
  const kim=await signIn('kim@example.org','Kim'), kai=await signIn('kai@example.org','Kai')
  u.post.length=0
  const send=(value,b=kim,profile=1)=>b('/api/bewerbungen',value,profile)
  const read=async id=>(await kim('/api/bewerbungen'+(id?'?id='+id:''))).json()
  const act=async (action,id,note)=>(await send({aktion: action,id,...(note===undefined?{}:{notiz: note})})).status
  const register=async mail=>(await (await send(application(mail))).json()).id
  return {...u,kim,kai,senden: send,lesen: read,act,eintragen: register,anmelden: signIn}
}
const steps=b=>b.verlauf.map(v=>[v.aktion,v.person,v.notiz])

test('If sending is disrupted, the exact draft is kept, after expiry it is locked',async t=>{
  const u=await launch(t)
  const id=await u.eintragen()
  await u.act('pruefung',id)
  const suggestion={id,art:'absage',stand:2,nachricht:'Vielen Dank für deine Zeit.'}
  const prepare=()=>u.kim('/api/bewerbungen/mcp?app=Test',suggestion,1)
  assert.equal((await prepare()).status,200)
  const f={id,aktion:'bestaetigen',entwurf:(await u.lesen(id)).entwurf.id}
  const dispatch=u.versand.senden
  u.versand.senden=async()=>{throw new Error('Verbindung unterbrochen')}
  assert.equal((await u.senden(f)).status,503)
  const b=await u.lesen(id)
  assert.equal(b.entwurf.id,f.entwurf)
  assert.equal(b.verlauf.length,2)
  assert.equal(b.zustand,'pruefung')
  u.versand.senden=dispatch
  await u.pool.query("UPDATE mitte.bewerbungsentwurf SET bis=now()-interval '1 second'")
  assert.equal((await u.senden(f)).status,409)
  assert.equal((await u.lesen(id)).entwurf,undefined)
  assert.equal(u.post.length,0)
  await prepare()
  const e=(await u.lesen(id)).entwurf
  assert.equal((await u.senden({...f,entwurf:e.id})).status,200)
  assert.equal((await u.lesen(id)).zustand,'abgesagt')
  assert.equal(u.post.length,1)
  assert.match(u.post[0].text,/Vielen Dank für deine Zeit/)
})

test('Before the migration, admins can keep processing existing applications',async t=>{
  const u=await launch(t)
  const id=await u.eintragen()
  await u.pool.query('DROP TABLE mitte.bewerbungsentwurf')
  assert.equal(await u.act('pruefung',id),200)
  assert.equal((await u.lesen(id)).zustand,'pruefung')
})

test('An application goes through follow-up question and acceptance and only reaches the invitation with a separate step',async t=>{
  const u=await launch(t)
  const id=await u.eintragen()
  let b=await u.lesen(id)
  assert.equal(b.zustand,'eingegangen')
  assert.equal(b.eingang,'2026-01-15')
  assert.equal(b.inhalt,'Ich möchte\nmitarbeiten.')
  assert.equal(await u.act('pruefung',id),200)
  assert.equal(await u.act('rueckfrage',id,'Woran möchtest du arbeiten?'),200)
  assert.equal((await u.lesen(id)).zustand,'rueckfrage')
  assert.equal(await u.act('antwort',id,'An der Recherche.'),200)
  assert.equal(await u.act('einladung',id),409)
  assert.equal(await u.act('zusage',id,'Passt.'),200)
  b=await u.lesen(id)
  assert.deepEqual([b.zustand,b.eingeladen,b.beigetreten],['zugesagt',false,false])
  assert.equal(u.post.length,0)
  assert.equal((await u.pool.query("SELECT 1 FROM mitte.konto WHERE mail='nora@example.org'")).rowCount,0)

  assert.equal(await u.act('einladung',id),200)
  assert.deepEqual(u.post.map(p=>p.mail),['nora@example.org'])
  b=await u.lesen(id)
  assert.equal(b.eingeladen,true)
  assert.deepEqual(steps(b),[['eingang','Kim',''],['pruefung','Kim',''],['rueckfrage','Kim','Woran möchtest du arbeiten?'],
    ['antwort','Kim','An der Recherche.'],['zusage','Kim','Passt.'],['einladung','Kim','']])
  assert.ok(b.verlauf.every(v=>Date.parse(v.zeit)))
  assert.equal(await u.act('oeffnen',id),409)
  // The guard against sending twice applies here too.
  assert.equal(await u.act('einladung',id),429)
  assert.equal(u.post.length,1)
  await u.anmelden('nora@example.org','Nora')
  assert.equal((await u.lesen(id)).beigetreten,true)
  assert.equal(await u.act('einladung',id),409)
})

test('A rejection sends nothing and leaves registration blocked',async t=>{
  const u=await launch(t)
  const id=await u.eintragen()
  await u.act('pruefung',id)
  assert.equal(await u.act('absage',id,'Derzeit kein Platz.'),200)
  assert.equal((await u.lesen(id)).zustand,'abgesagt')
  assert.equal(await u.act('einladung',id),409)
  assert.equal(await u.act('zusage',id),409)
  assert.equal(await u.act('oeffnen',id),200)
  assert.equal((await u.lesen(id)).zustand,'pruefung')
  assert.equal(u.post.length,0)
})

test('Neither receipt nor acceptance allow registration without an invitation',async t=>{
  const u=await launch(t)
  const id=await u.eintragen()
  const guest=u.browser()
  const locked=async()=>{
    for (const route of ['/registrieren','/registrieren/abschliessen']) assert.equal((await guest(route,{mail:'nora@example.org'})).status,403)
    await guest('/einladung',{mail:'nora@example.org'})
    assert.equal(u.post.length,0)
    assert.equal((await guest('/api/stand')).status,401)
    assert.equal((await u.pool.query("SELECT 1 FROM mitte.konto WHERE mail='nora@example.org'")).rowCount,0)
  }
  await locked()
  await u.act('pruefung',id)
  await u.act('zusage',id)
  await locked()
})

test('Only admins can read and process applications',async t=>{
  const u=await launch(t)
  const id=await u.eintragen()
  for (const route of ['','?id='+id]) {
    assert.equal((await u.browser()('/api/bewerbungen'+route)).status,401)
    assert.equal((await u.kai('/api/bewerbungen'+route)).status,403)
  }
  for (const value of [application('x@example.org'),{aktion:'pruefung',id},{aktion:'loeschen',id}]) {
    assert.equal((await u.senden(value,u.kai,2)).status,403)
  }
  assert.equal((await u.kim('/api/bewerbungen',{aktion:'loeschen',id},1,'https://fremd.example')).status,403)
  assert.doesNotMatch(await (await u.kai('/api/stand')).text(),/Nora|nora@/)
  assert.doesNotMatch(await (await u.kim('/api/stand')).text(),/Nora|nora@/)
  assert.doesNotMatch(await (await u.kim('/api/bewerbungen')).text(),/mitarbeiten/)
  await u.pool.query('UPDATE mitte.konto SET verwaltung=false WHERE id=1')
  assert.equal((await u.kim('/api/bewerbungen')).status,403)
  assert.equal(await u.act('loeschen',id),403)
  assert.equal((await u.pool.query('SELECT 1 FROM mitte.bewerbung')).rowCount,1)
})

test('In test mode, applications are locked even for admins',async t=>{
  const {pool,browser,anbieter: provider}=await testEnvironment(t,0,false,true)
  const uid=await provider.registrieren('kim@example.org',password)
  await pool.query("INSERT INTO mitte.konto(mail,name,uid,verwaltung,teilnahme) VALUES('kim@example.org','Kim',$1,true,$2)",[uid,onSignIn({meinungen:revision})])
  const kim=browser()
  assert.equal((await kim('/anmelden',{mail:'kim@example.org',passwort: password})).headers.get('location'),'/zweiter-faktor')
  assert.equal((await kim('/zweiter-faktor',{code:'123456'})).headers.get('location'),'/os/')
  assert.equal((await kim('/api/stand')).status,200)
  assert.equal((await kim('/api/bewerbungen')).status,403)
  assert.equal((await kim('/api/bewerbungen',application(),1)).status,403)
  assert.equal((await pool.query('SELECT 1 FROM mitte.bewerbung')).rowCount,0)
})

test('If sending fails, the acceptance stands without an invitation',async t=>{
  const u=await launch(t)
  const id=await u.eintragen()
  await u.act('pruefung',id)
  await u.act('zusage',id)
  const send=u.versand.senden
  u.versand.senden=async()=>{throw new Error('Versand gestört')}
  assert.equal(await u.act('einladung',id),503)
  const b=await u.lesen(id)
  assert.deepEqual([b.zustand,b.eingeladen,b.verlauf.at(-1).aktion],['zugesagt',false,'zusage'])
  assert.equal((await u.pool.query("SELECT 1 FROM mitte.konto WHERE mail='nora@example.org'")).rowCount,0)
  u.versand.senden=send
  assert.equal(await u.act('einladung',id),200)
  assert.equal(u.post.length,1)
})

test('Invalid steps, duplicate and incomplete applications are rejected',async t=>{
  const u=await launch(t)
  const id=await u.eintragen()
  for (const action of ['zusage','absage','oeffnen','einladung']) assert.equal(await u.act(action,id),409)
  assert.equal(await u.act('rueckfrage',id,'Frage?'),409)
  assert.equal(await u.act('rueckfrage',id,' '),400)
  assert.equal(await u.act('pruefung',999),404)
  assert.equal((await u.senden(application('NORA@example.org'))).status,409)
  for (const wrong of [{name:''},{mail:'keine'},{inhalt:' '},{eingang:'2999-01-01'},{eingang:'gestern'},{punkte:3}]) {
    assert.equal((await u.senden({...application('eva@example.org'),...wrong})).status,400)
  }
  await u.act('pruefung',id)
  await u.act('absage',id)
  const fresh=await u.eintragen()
  assert.notEqual(fresh,id)
  // An older decision cannot be reopened alongside a new open application.
  assert.equal(await u.act('oeffnen',id),409)
  const concurrent=await Promise.all([u.act('pruefung',fresh),u.act('pruefung',fresh)])
  assert.deepEqual(concurrent.sort(),[200,409])
  assert.equal((await u.lesen(fresh)).verlauf.length,2)
})

test('Deleting removes details and history and leaves only the number',async t=>{
  const u=await launch(t)
  const id=await u.eintragen()
  await u.act('pruefung',id)
  assert.equal(await u.act('loeschen',id),200)
  assert.equal((await u.kim('/api/bewerbungen?id='+id)).status,404)
  assert.deepEqual(await u.lesen(),[])
  assert.equal((await u.pool.query('SELECT 1 FROM mitte.bewerbungsverlauf')).rowCount,0)
  const {rows}=await u.pool.query("SELECT konto,ziel FROM mitte.protokoll WHERE aktion='bewerbung-loeschen'")
  assert.deepEqual(rows,[{konto:1,ziel:String(id)}])
})

test('Applications can be restored from the daily backup, older backups stay readable',async t=>{
  const u=await launch(t)
  const id=await u.eintragen()
  await u.act('pruefung',id)
  await u.act('rueckfrage',id,'Frage?')
  const archive=new Map()
  await backUp(u.pool,u.speicher,async (name,buffer)=>archive.set(name.split('/').slice(3).join('/'),buffer))
  const target=await testEnvironment(t)
  await restore(target.pool,name=>archive.get(name),target.speicher)
  const line=async sql=>(await target.pool.query(sql)).rows
  assert.deepEqual(await line('SELECT name,mail,eingang::text,zustand FROM mitte.bewerbung'),
    [{name:'Nora Beispiel',mail:'nora@example.org',eingang:'2026-01-15',zustand:'rueckfrage'}])
  assert.deepEqual((await line('SELECT aktion FROM mitte.bewerbungsverlauf ORDER BY id')).map(v=>v.aktion),['eingang','pruefung','rueckfrage'])
  assert.equal((await line("INSERT INTO mitte.bewerbung(name,mail,inhalt,eingang) VALUES('A','a@example.org','B','2026-01-01') RETURNING id"))[0].id,id+1)

  // Backups from before applications do not know the two tables yet.
  const old=JSON.parse(gunzipSync(archive.get('stand.json.gz')))
  delete old.bewerbung
  delete old.bewerbungsverlauf
  const earlier=await testEnvironment(t)
  await restore(earlier.pool,name=>name==='stand.json.gz'?gzipSync(JSON.stringify(old)):archive.get(name),earlier.speicher)
  assert.equal((await earlier.pool.query('SELECT 1 FROM mitte.konto')).rowCount,2)
  assert.equal((await earlier.pool.query('SELECT 1 FROM mitte.bewerbung')).rowCount,0)
})

test('The application service may edit applications but not change the history',async t=>{
  const u=await launch(t)
  const id=await u.eintragen()
  const db=await u.pool.connect()
  await db.query('BEGIN')
  try {
    // The role applies to the whole instance and disappears again with the
    // rollback.
    await db.query(await readFile(new URL('../apps/staging/access-rights.sql',import.meta.url),'utf8'))
    await db.query('SET LOCAL ROLE mitte_staging')
    assert.equal((await db.query('SELECT 1 FROM mitte.bewerbung')).rowCount,1)
    await db.query("UPDATE mitte.bewerbung SET zustand='pruefung' WHERE id=$1",[id])
    await db.query("INSERT INTO mitte.bewerbungsverlauf(bewerbung,konto,aktion) VALUES($1,1,'pruefung')",[id])
    await db.query("INSERT INTO mitte.bewerbung(name,mail,inhalt,eingang) VALUES('A','a@example.org','B','2026-01-01')")
    for (const sql of ["UPDATE mitte.bewerbungsverlauf SET notiz='anders'",'DELETE FROM mitte.bewerbungsverlauf']) {
      await db.query('SAVEPOINT versuch')
      await assert.rejects(db.query(sql),{code:'42501'})
      await db.query('ROLLBACK TO versuch')
    }
    assert.equal((await db.query('DELETE FROM mitte.bewerbung WHERE id=$1',[id])).rowCount,1)
    assert.equal((await db.query('SELECT 1 FROM mitte.bewerbungsverlauf')).rowCount,0)
  } finally {
    await db.query('ROLLBACK')
    db.release()
  }
})

test('The application form checks the address before the upload and consumes each receipt once',async t=>{
  const u=await testEnvironment(t)
  const mail='testperson@example.org'
  const send=(route,fields,receipt)=>fetch(u.ort+'/api/bewerben/'+route,{method:'POST',
    headers:{origin:u.ursprung,...(fields instanceof FormData?{}:{'content-type':'application/json'}),...(receipt?{'X-Mitte-Bewerbung':receipt}:{})},
    body:fields instanceof FormData?fields:JSON.stringify(fields)})
  const f=new FormData()
  f.set('mail',mail)
  f.set('name','Testperson')
  f.set('inhalt','Ich möchte beim Testen helfen.')
  assert.equal((await send('einreichen',f)).status,401)
  assert.equal((await send('code',{mail})).status,204)
  const code=u.post.at(-1).text.match(/\d{6}/)[0]
  assert.equal((await send('pruefen',{mail,code:'000000'})).status,401)
  const {beleg: receipt}=await (await send('pruefen',{mail,code})).json()
  assert.equal((await send('pruefen',{mail,code})).status,401)
  f.set('mail','andere@example.org')
  assert.equal((await send('einreichen',f,receipt)).status,401)
  f.set('mail',mail)
  const both=await Promise.all([send('einreichen',f,receipt),send('einreichen',f,receipt)])
  assert.deepEqual(both.map(r=>r.status).sort(),[204,401])
})
