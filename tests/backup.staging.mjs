import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { testEnvironment } from './test-environment.mjs'
import { backUp,restore } from '../apps/staging/backup.mjs'

test('An outdated database view must not upload a second backup',async t=>{
  const u=await testEnvironment(t)
  const files=[]
  const write=async path=>files.push(path)
  // The first process has established its read view. Right before the lock, a
  // second process finishes the backup and releases its lock again.
  const shifted={async connect(){
    const db=await u.pool.connect()
    return {
      release:()=>db.release(),
      async query(sql,...values) {
        if (sql.includes('pg_try_advisory_xact_lock')) {
          await db.query('SELECT version FROM mitte.stand')
          assert.equal(await backUp(u.pool,u.speicher,write),true)
        }
        return db.query(sql,...values)
      }
    }
  }}
  assert.equal(await backUp(shifted,u.speicher,write),false)
  assert.equal(files.length,1)
  assert.equal((await u.pool.query('SELECT 1 FROM mitte.sicherung')).rowCount,1)
})

test('A failed upload releases the day for the next attempt',async t=>{
  const u=await testEnvironment(t)
  await assert.rejects(backUp(u.pool,u.speicher,async()=>{throw new Error('Übertragung fehlgeschlagen')}),/Übertragung fehlgeschlagen/)
  assert.equal((await u.pool.query('SELECT 1 FROM mitte.sicherung')).rowCount,0)
  assert.equal(await backUp(u.pool,u.speicher,async()=>{}),true)
})

test('Restoring keeps the account ID for a reassigned name',async t=>{
  const u=await testEnvironment(t),target=await testEnvironment(t)
  await u.pool.query("INSERT INTO mitte.konto(mail,name,uid) VALUES ('ada@example.org','Ada',$1)",[randomUUID()])
  const id=randomUUID()
  await u.pool.query("INSERT INTO mitte.eintrag(bereich,id,fassung,autor,inhalt) VALUES ('fragen',$1,1,1,$2)",
    [id,{id,person:'Ada',titel:'Ada'}])
  await u.pool.query("UPDATE mitte.konto SET name='Ada Neu' WHERE id=1")
  await u.pool.query("INSERT INTO mitte.konto(mail,name,uid) VALUES ('neu@example.org','Ada',$1)",[randomUUID()])
  const archive=new Map()
  await backUp(u.pool,u.speicher,async (name,buffer)=>archive.set(name.split('/').at(-1),buffer))
  await restore(target.pool,name=>archive.get(name),target.speicher)
  const {rows:[entry]}=await target.pool.query('SELECT bezuege FROM mitte.eintrag WHERE id=$1',[id])
  assert.deepEqual(entry.bezuege,{Ada:1})
})

test('The daily state with history, media and accounts is complete and can only be restored separately',async t=>{
  const u=await testEnvironment(t)
  const target=await testEnvironment(t)
  const id=randomUUID()
  const file=Buffer.from('Beispielbild')
  const image='0123456789abcdef'
  const path=randomUUID()
  const article={id,fassungen:['Alt','Neu'].map(title=>({titel: title,inhalt:'![Foto](bild:'+image+')'}))}
  await u.pool.query("INSERT INTO mitte.konto(mail,name,uid) VALUES ('ada@example.org','Ada',$1)",[randomUUID()])
  await u.pool.query("INSERT INTO mitte.eintrag(bereich,id,fassung,autor,inhalt) VALUES ('dokumente',$1,2,1,$2)",[id,article])
  const event={id:randomUUID(),kreis:[1,2],titel:'Testtermin',antworten:{1:['ja']},teilnahmen:{2:{wahl:'vielleicht',stand:Date.now()}}}
  await u.pool.query('INSERT INTO mitte.termin VALUES ($1,$2)',[event.id,event])
  const votesAgainst={0:['Ada'],1:['Ada']}
  const poll={vorgabe:{optionen:['Ja','Nein'],mehrfach:false,ohneNamen:true,frist:null},stimmen:{1:[0]}}
  await u.pool.query("INSERT INTO mitte.eintrag(bereich,id,fassung,autor,inhalt,gegenstimmen,umfrage) VALUES ('fragen',$1,2,1,$2,$3,$4)",
    [randomUUID(),{titel:'Was fehlt?',beitraege:[{inhalt:'Ein Test.'}]},votesAgainst,poll])
  await u.pool.query("INSERT INTO mitte.bild VALUES ($1,'dokumente',$2,'image/jpeg',$3)",[image,id,path])
  await u.pool.query("INSERT INTO mitte.hinweis(konto,art,ziel,status) VALUES (1,'test','beispiel','offen')")
  await u.pool.query("INSERT INTO mitte.sitzung VALUES ('beispiel',1,now())")
  await u.pool.query("INSERT INTO mitte.einladungslink VALUES (1,'beispiel')")
  await u.pool.query("INSERT INTO mitte.konto(mail,eingeladen_von) VALUES ('gast@example.org',1)")
  const archive=new Map()
  const write=async (name,buffer)=>archive.set(name.split('/').slice(3).join('/'),buffer)
  const run=()=>backUp(u.pool,u.speicher,write)
  await assert.rejects(run(),/Anhang fehlt/)
  assert.equal(archive.has('stand.json.gz'),false)
  assert.ok(archive.has('unvollstaendig.json.gz'))
  archive.clear()
  assert.equal((await u.pool.query('SELECT * FROM mitte.sicherung')).rowCount,0)
  u.dateien.set(path,file)
  const attempts=await Promise.all([run(),run()])
  assert.equal(attempts.filter(Boolean).length,1)
  assert.equal(await run(),false)
  assert.equal(archive.size,2)
  const read=name=>archive.get(name)
  await assert.rejects(restore(u.pool,read,u.speicher),/nicht leer/)
  await assert.rejects(restore(target.pool,name=>name.startsWith('dateien')?Buffer.from('Fehler'):read(name),target.speicher),/beschädigt/)
  assert.equal((await target.pool.query('SELECT * FROM mitte.konto')).rowCount,0)
  const report=await restore(target.pool,read,target.speicher)
  assert.equal(report.dateien,1)
  assert.deepEqual(target.dateien.get(path),file)
  const value=async sql=>(await target.pool.query(sql)).rows[0]
  assert.deepEqual((await value("SELECT inhalt FROM mitte.eintrag WHERE bereich='dokumente'")).inhalt,article)
  assert.deepEqual((await value("SELECT gegenstimmen FROM mitte.eintrag WHERE bereich='fragen'")).gegenstimmen,votesAgainst)
  assert.deepEqual((await value("SELECT umfrage FROM mitte.eintrag WHERE bereich='fragen'")).umfrage,poll)
  assert.deepEqual((await value('SELECT inhalt FROM mitte.termin')).inhalt,event)
  assert.equal((await value('SELECT aktiv FROM mitte.konto')).aktiv,false)
  assert.equal((await value('SELECT status FROM mitte.hinweis')).status,'gesperrt')
  assert.equal((await target.pool.query('SELECT * FROM mitte.sitzung')).rowCount,0)
  assert.equal((await target.pool.query('SELECT * FROM mitte.einladungslink')).rowCount,0)
  assert.equal((await value('SELECT eingeladen_von FROM mitte.konto WHERE id=2')).eingeladen_von,1)
  assert.equal((await value("INSERT INTO mitte.konto(mail) VALUES('neu@example.org') RETURNING id")).id,3)
})

test('A new image or a wrong checksum stops the run before the first replacement',async t=>{
  const {imageInventory}=await import('../apps/staging/image-inventory.mjs')
  const {default:sharp}=await import('sharp')
  const {gunzipSync}=await import('node:zlib')
  const {pool,speicher: storage,dateien: files}=await testEnvironment(t)
  await pool.query("INSERT INTO mitte.konto(mail) VALUES('probe@example.org')")
  const id=randomUUID()
  await pool.query("INSERT INTO mitte.eintrag(bereich,id,autor,inhalt,fassung) VALUES('fragen',$1,1,'{}',1)",[id])
  const png=await sharp({create:{width:8,height:5,channels:4,background:'blue'}})
    .withMetadata().png().toBuffer()
  const add=async nr=>{
    const path=randomUUID()
    files.set(path,png)
    await pool.query("INSERT INTO mitte.bild(id,bereich,eintrag,format,pfad) VALUES($1,'fragen',$2,'image/png',$3)",
      [nr.repeat(16),id,path])
  }
  await add('a')
  await add('b')
  let state
  await backUp(pool,storage,async (name,bytes)=>{if (name.endsWith('stand.json.gz')) state=JSON.parse(gunzipSync(bytes))})
  const approval=state.tag
  const before=new Map(files)
  const wrong={...state.pruefsummen,['b'.repeat(16)]:'abweichend'}
  await assert.rejects(imageInventory(pool,storage,{...state,pruefsummen:wrong},{freigabe: approval}),/stimmt nicht/)
  assert.deepEqual(files,before)
  // A later profile photo and a video are not part of the image cleanup.
  await pool.query("INSERT INTO mitte.eintrag(bereich,id,autor,inhalt,fassung) VALUES('profil',$1,1,'{}',1)",[id])
  await pool.query(`INSERT INTO mitte.bild(id,bereich,eintrag,format,pfad) VALUES
    ('1111111111111111','profil',$1,'image/jpeg',$2),('2222222222222222','fragen',$1,'video/mp4',$3)`,
    [id,randomUUID(),randomUUID()])
  assert.deepEqual(await imageInventory(pool,storage,state),{geprueft:2,abweichend:2,ersetzt:0,uebersprungen:0})
  assert.deepEqual(files,before)
  await add('c')
  const current=new Map(files)
  await assert.rejects(imageInventory(pool,storage,state),/nicht gesichert/)
  await assert.rejects(imageInventory(pool,storage,state,{freigabe: approval}),/nicht gesichert/)
  assert.deepEqual(files,current)
})

test('Replace images only after matching approval and compare the backup beforehand',async t=>{
  const {imageInventory}=await import('../apps/staging/image-inventory.mjs')
  const {default:sharp}=await import('sharp')
  const {gunzipSync}=await import('node:zlib')
  const {pool,speicher: storage,dateien: files}=await testEnvironment(t)
  const id=randomUUID(),path=randomUUID()
  const file=await sharp({create:{width:12,height:15,channels:3,background:'green'}}).withMetadata({orientation:6}).jpeg().toBuffer()
  files.set(path,file)
  await pool.query("INSERT INTO mitte.konto(mail) VALUES('probe@example.org')")
  await pool.query("INSERT INTO mitte.eintrag(bereich,id,autor,inhalt,fassung) VALUES('fragen',$1,1,'{}',1)",[id])
  await pool.query("INSERT INTO mitte.bild(id,bereich,eintrag,format,pfad) VALUES('ab12ab12ab12ab12','fragen',$1,'image/jpeg',$2)",[id,path])
  let state
  await backUp(pool,storage,async (name,bytes)=>{if (name.endsWith('stand.json.gz')) state=JSON.parse(gunzipSync(bytes))})
  const approval=state.tag
  assert.deepEqual(await imageInventory(pool,storage,state),{geprueft:1,abweichend:1,ersetzt:0,uebersprungen:0})
  await assert.rejects(imageInventory(pool,storage,state,{freigabe:'falscher Tag'}),/Freigabe/)
  await assert.rejects(imageInventory(pool,storage,{...state,pruefsummen:{}},{freigabe: approval}),/stimmt nicht/)
  assert.equal(files.get(path),file)
  assert.equal((await imageInventory(pool,storage,state,{freigabe: approval})).ersetzt,1)
  assert.equal(files.has(path),false)
  const fresh=(await pool.query('SELECT pfad FROM mitte.bild')).rows[0].pfad
  const meta=await sharp(files.get(fresh)).metadata()
  assert.deepEqual([meta.width,meta.height,meta.exif],[15,12,undefined])
  await assert.rejects(imageInventory(pool,storage,state,{freigabe: approval}),/nicht gesichert/)
  assert.deepEqual([...files.keys()],[fresh])
})
