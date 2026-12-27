import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { pruefumgebung } from './pruefumgebung.mjs'
import { sichern,wiederherstellen } from '../apps/staging/sicherung.mjs'

test('Eine überholte Datenbanksicht darf keine zweite Sicherung hochladen',async t=>{
  const u=await pruefumgebung(t)
  const dateien=[]
  const schreiben=async pfad=>dateien.push(pfad)
  // Der erste Prozess hat seine Lesesicht festgelegt. Genau vor der Sperre schließt
  // ein zweiter Prozess die Sicherung ab und gibt seine Sperre wieder frei.
  const versetzt={async connect(){
    const db=await u.pool.connect()
    return {
      release:()=>db.release(),
      async query(sql,...werte) {
        if (sql.includes('pg_try_advisory_xact_lock')) {
          await db.query('SELECT version FROM mitte.stand')
          assert.equal(await sichern(u.pool,u.speicher,schreiben),true)
        }
        return db.query(sql,...werte)
      }
    }
  }}
  assert.equal(await sichern(versetzt,u.speicher,schreiben),false)
  assert.equal(dateien.length,1)
  assert.equal((await u.pool.query('SELECT 1 FROM mitte.sicherung')).rowCount,1)
})

test('Ein fehlgeschlagener Upload gibt den Tag für den nächsten Versuch frei',async t=>{
  const u=await pruefumgebung(t)
  await assert.rejects(sichern(u.pool,u.speicher,async()=>{throw new Error('Übertragung fehlgeschlagen')}),/Übertragung fehlgeschlagen/)
  assert.equal((await u.pool.query('SELECT 1 FROM mitte.sicherung')).rowCount,0)
  assert.equal(await sichern(u.pool,u.speicher,async()=>{}),true)
})

test('Wiederherstellung behält die Kontokennung bei einem neu vergebenen Namen',async t=>{
  const u=await pruefumgebung(t),ziel=await pruefumgebung(t)
  await u.pool.query("INSERT INTO mitte.konto(mail,name,uid) VALUES ('ada@example.org','Ada',$1)",[randomUUID()])
  const id=randomUUID()
  await u.pool.query("INSERT INTO mitte.eintrag(bereich,id,fassung,autor,inhalt) VALUES ('fragen',$1,1,1,$2)",
    [id,{id,person:'Ada',titel:'Ada'}])
  await u.pool.query("UPDATE mitte.konto SET name='Ada Neu' WHERE id=1")
  await u.pool.query("INSERT INTO mitte.konto(mail,name,uid) VALUES ('neu@example.org','Ada',$1)",[randomUUID()])
  const archiv=new Map()
  await sichern(u.pool,u.speicher,async (name,puffer)=>archiv.set(name.split('/').at(-1),puffer))
  await wiederherstellen(ziel.pool,name=>archiv.get(name),ziel.speicher)
  const {rows:[eintrag]}=await ziel.pool.query('SELECT bezuege FROM mitte.eintrag WHERE id=$1',[id])
  assert.deepEqual(eintrag.bezuege,{Ada:1})
})

test('Tagesstand mit Historie, Medien und Konten ist vollständig und nur getrennt wiederherstellbar',async t=>{
  const u=await pruefumgebung(t)
  const ziel=await pruefumgebung(t)
  const id=randomUUID()
  const datei=Buffer.from('Beispielbild')
  const bild='0123456789abcdef'
  const pfad=randomUUID()
  const artikel={id,fassungen:['Alt','Neu'].map(titel=>({titel,inhalt:'![Foto](bild:'+bild+')'}))}
  await u.pool.query("INSERT INTO mitte.konto(mail,name,uid) VALUES ('ada@example.org','Ada',$1)",[randomUUID()])
  await u.pool.query("INSERT INTO mitte.eintrag(bereich,id,fassung,autor,inhalt) VALUES ('dokumente',$1,2,1,$2)",[id,artikel])
  const termin={id:randomUUID(),kreis:[1],titel:'Testtermin',antworten:{1:['ja']}}
  await u.pool.query('INSERT INTO mitte.termin VALUES ($1,$2)',[termin.id,termin])
  const gegenstimmen={0:['Ada'],1:['Ada']}
  const umfrage={vorgabe:{optionen:['Ja','Nein'],mehrfach:false,ohneNamen:true,frist:null},stimmen:{1:[0]}}
  await u.pool.query("INSERT INTO mitte.eintrag(bereich,id,fassung,autor,inhalt,gegenstimmen,umfrage) VALUES ('fragen',$1,2,1,$2,$3,$4)",
    [randomUUID(),{titel:'Was fehlt?',beitraege:[{inhalt:'Ein Test.'}]},gegenstimmen,umfrage])
  const {rows:[{id:frage}]}=await u.pool.query("SELECT id FROM mitte.eintrag WHERE bereich='fragen'")
  const vorschlag={id:frage,fassungen:[{ziel:'Testziel'}],punkte:[],pruefungen:[],abstimmungen:[{stimmen:{1:'ja'}}]}
  await u.pool.query('INSERT INTO mitte.beschlussvorlage(id,inhalt) VALUES ($1,$2)',[frage,vorschlag])
  await u.pool.query("INSERT INTO mitte.bild VALUES ($1,'dokumente',$2,'image/jpeg',$3)",[bild,id,pfad])
  await u.pool.query("INSERT INTO mitte.hinweis(konto,art,ziel,status) VALUES (1,'test','beispiel','offen')")
  await u.pool.query("INSERT INTO mitte.sitzung VALUES ('beispiel',1,now())")
  await u.pool.query("INSERT INTO mitte.einladungslink VALUES (1,'beispiel')")
  await u.pool.query("INSERT INTO mitte.konto(mail,eingeladen_von) VALUES ('gast@example.org',1)")
  const archiv=new Map()
  const schreiben=async (name,puffer)=>archiv.set(name.split('/').slice(3).join('/'),puffer)
  const lauf=()=>sichern(u.pool,u.speicher,schreiben)
  await assert.rejects(lauf(),/Anhang fehlt/)
  assert.equal(archiv.has('stand.json.gz'),false)
  assert.ok(archiv.has('unvollstaendig.json.gz'))
  archiv.clear()
  assert.equal((await u.pool.query('SELECT * FROM mitte.sicherung')).rowCount,0)
  u.dateien.set(pfad,datei)
  const versuche=await Promise.all([lauf(),lauf()])
  assert.equal(versuche.filter(Boolean).length,1)
  assert.equal(await lauf(),false)
  assert.equal(archiv.size,2)
  const lesen=name=>archiv.get(name)
  await assert.rejects(wiederherstellen(u.pool,lesen,u.speicher),/nicht leer/)
  await assert.rejects(wiederherstellen(ziel.pool,name=>name.startsWith('dateien')?Buffer.from('Fehler'):lesen(name),ziel.speicher),/beschädigt/)
  assert.equal((await ziel.pool.query('SELECT * FROM mitte.konto')).rowCount,0)
  const bericht=await wiederherstellen(ziel.pool,lesen,ziel.speicher)
  assert.equal(bericht.dateien,1)
  assert.deepEqual(ziel.dateien.get(pfad),datei)
  const wert=async sql=>(await ziel.pool.query(sql)).rows[0]
  assert.deepEqual((await wert("SELECT inhalt FROM mitte.eintrag WHERE bereich='dokumente'")).inhalt,artikel)
  assert.deepEqual((await wert("SELECT gegenstimmen FROM mitte.eintrag WHERE bereich='fragen'")).gegenstimmen,gegenstimmen)
  assert.deepEqual((await wert("SELECT umfrage FROM mitte.eintrag WHERE bereich='fragen'")).umfrage,umfrage)
  assert.deepEqual((await wert('SELECT inhalt FROM mitte.termin')).inhalt,termin)
  assert.deepEqual((await wert('SELECT inhalt FROM mitte.beschlussvorlage')).inhalt,vorschlag)
  assert.equal((await wert('SELECT aktiv FROM mitte.konto')).aktiv,false)
  assert.equal((await wert('SELECT status FROM mitte.hinweis')).status,'gesperrt')
  assert.equal((await ziel.pool.query('SELECT * FROM mitte.sitzung')).rowCount,0)
  assert.equal((await ziel.pool.query('SELECT * FROM mitte.einladungslink')).rowCount,0)
  assert.equal((await wert('SELECT eingeladen_von FROM mitte.konto WHERE id=2')).eingeladen_von,1)
  assert.equal((await wert("INSERT INTO mitte.konto(mail) VALUES('neu@example.org') RETURNING id")).id,3)
})

test('Ein neues Bild oder eine falsche Prüfsumme stoppt den Lauf vor dem ersten Austausch',async t=>{
  const {bildbestand}=await import('../apps/staging/bildbestand.mjs')
  const {default:sharp}=await import('sharp')
  const {gunzipSync}=await import('node:zlib')
  const {pool,speicher,dateien}=await pruefumgebung(t)
  await pool.query("INSERT INTO mitte.konto(mail) VALUES('probe@example.org')")
  const id=randomUUID()
  await pool.query("INSERT INTO mitte.eintrag(bereich,id,autor,inhalt,fassung) VALUES('fragen',$1,1,'{}',1)",[id])
  const png=await sharp({create:{width:8,height:5,channels:4,background:'blue'}})
    .withMetadata().png().toBuffer()
  const hinzufuegen=async nr=>{
    const pfad=randomUUID()
    dateien.set(pfad,png)
    await pool.query("INSERT INTO mitte.bild(id,bereich,eintrag,format,pfad) VALUES($1,'fragen',$2,'image/png',$3)",
      [nr.repeat(16),id,pfad])
  }
  await hinzufuegen('a')
  await hinzufuegen('b')
  let stand
  await sichern(pool,speicher,async (name,bytes)=>{if (name.endsWith('stand.json.gz')) stand=JSON.parse(gunzipSync(bytes))})
  const freigabe=stand.tag
  const vorher=new Map(dateien)
  const falsch={...stand.pruefsummen,['b'.repeat(16)]:'abweichend'}
  await assert.rejects(bildbestand(pool,speicher,{...stand,pruefsummen:falsch},{freigabe}),/stimmt nicht/)
  assert.deepEqual(dateien,vorher)
  // Ein späteres Profilfoto und ein Video gehören nicht zur Bildbereinigung.
  await pool.query("INSERT INTO mitte.eintrag(bereich,id,autor,inhalt,fassung) VALUES('profil',$1,1,'{}',1)",[id])
  await pool.query(`INSERT INTO mitte.bild(id,bereich,eintrag,format,pfad) VALUES
    ('1111111111111111','profil',$1,'image/jpeg',$2),('2222222222222222','fragen',$1,'video/mp4',$3)`,
    [id,randomUUID(),randomUUID()])
  assert.deepEqual(await bildbestand(pool,speicher,stand),{geprueft:2,abweichend:2,ersetzt:0,uebersprungen:0})
  assert.deepEqual(dateien,vorher)
  await hinzufuegen('c')
  const aktuell=new Map(dateien)
  await assert.rejects(bildbestand(pool,speicher,stand),/nicht gesichert/)
  await assert.rejects(bildbestand(pool,speicher,stand,{freigabe}),/nicht gesichert/)
  assert.deepEqual(dateien,aktuell)
})

test('Bilder erst nach passender Freigabe austauschen und Sicherung vorab vergleichen',async t=>{
  const {bildbestand}=await import('../apps/staging/bildbestand.mjs')
  const {default:sharp}=await import('sharp')
  const {gunzipSync}=await import('node:zlib')
  const {pool,speicher,dateien}=await pruefumgebung(t)
  const id=randomUUID(),pfad=randomUUID()
  const datei=await sharp({create:{width:12,height:15,channels:3,background:'green'}}).withMetadata({orientation:6}).jpeg().toBuffer()
  dateien.set(pfad,datei)
  await pool.query("INSERT INTO mitte.konto(mail) VALUES('probe@example.org')")
  await pool.query("INSERT INTO mitte.eintrag(bereich,id,autor,inhalt,fassung) VALUES('fragen',$1,1,'{}',1)",[id])
  await pool.query("INSERT INTO mitte.bild(id,bereich,eintrag,format,pfad) VALUES('ab12ab12ab12ab12','fragen',$1,'image/jpeg',$2)",[id,pfad])
  let stand
  await sichern(pool,speicher,async (name,bytes)=>{if (name.endsWith('stand.json.gz')) stand=JSON.parse(gunzipSync(bytes))})
  const freigabe=stand.tag
  assert.deepEqual(await bildbestand(pool,speicher,stand),{geprueft:1,abweichend:1,ersetzt:0,uebersprungen:0})
  await assert.rejects(bildbestand(pool,speicher,stand,{freigabe:'falscher Tag'}),/Freigabe/)
  await assert.rejects(bildbestand(pool,speicher,{...stand,pruefsummen:{}},{freigabe}),/stimmt nicht/)
  assert.equal(dateien.get(pfad),datei)
  assert.equal((await bildbestand(pool,speicher,stand,{freigabe})).ersetzt,1)
  assert.equal(dateien.has(pfad),false)
  const neu=(await pool.query('SELECT pfad FROM mitte.bild')).rows[0].pfad
  const meta=await sharp(dateien.get(neu)).metadata()
  assert.deepEqual([meta.width,meta.height,meta.exif],[15,12,undefined])
  await assert.rejects(bildbestand(pool,speicher,stand,{freigabe}),/nicht gesichert/)
  assert.deepEqual([...dateien.keys()],[neu])
})
