import sharp from 'sharp'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { pruefumgebung } from './pruefumgebung.mjs'
import { speichern } from '../apps/staging/daten.mjs'
import { rueckblickPlanen } from '../apps/staging/rueckblick.mjs'
import { postausgang } from '../apps/staging/postausgang.mjs'

const montag=new Date('2026-03-30T06:00:00Z') // 08 Uhr am Morgen nach der Zeitumstellung.
const sonntag='2026-03-29T10:00:00Z'
const alt='2025-12-01T10:00:00Z'

async function umgebung(t) {
  const {pool,post,versand,ausgang,ursprung}=await pruefumgebung(t,0,true)
  const konto=async(name,wahl,beitritt,aktiv=true)=>{
    const {rows:[k]}=await pool.query(`INSERT INTO mitte.konto(mail,name,uid,aktiv,persoenlich,beigetreten)
      VALUES($1,$2,gen_random_uuid(),$3,$4,$5) RETURNING id`,
      [name+'@example.org',name,aktiv,wahl?{mail:wahl}:null,beitritt])
    return k.id
  }
  const eintrag=(bereich,titel,datum,rest={},empfang=null)=>pool.query(`INSERT INTO mitte.eintrag
    (bereich,id,fassung,autor,empfang,inhalt,angelegt) VALUES($1,gen_random_uuid(),1,1,$2,$3,$4)`,
    [bereich,empfang,{titel,...rest},datum])
  const planen=(zeit=montag)=>rueckblickPlanen(pool,versand,zeit,new Date(0))
  return {pool,post,versand,ausgang,ursprung,konto,eintrag,planen}
}

test('Keine nachträglichen Rückblicke beim Start von v0.2 oder im ersten Wochenbrief',async t=>{
  const {pool,post,versand,ausgang,konto,eintrag}=await umgebung(t)
  versand.produktiv=()=>true
  await konto('kim')
  await konto('ida',{tag:false})
  await eintrag('projekte','Vor dem Start','2026-12-22T22:59:59Z')
  await eintrag('projekte','Erster Tag','2026-12-22T23:00:00Z')
  const planen=datum=>rueckblickPlanen(pool,versand,new Date(datum))
  assert.equal(await planen('2026-12-23T15:00:00Z'),0)
  assert.equal(await planen('2026-12-24T06:59:59Z'),0)
  assert.equal(await planen('2026-12-24T07:00:00Z'),1)
  assert.equal(await planen('2026-12-28T07:00:00Z'),2)
  await ausgang()
  assert.equal(post.length,3)
  for (const brief of post) {
    assert.match(brief.text,/Erster Tag/)
    assert.doesNotMatch(brief.text,/Vor dem Start/)
  }
})

test('Berliner Montag, beide Rückblicke als Standard, vollständige Woche und parallele Starts',async t=>{
  const {pool,post,versand,ausgang,ursprung,konto,eintrag,planen}=await umgebung(t)
  await konto('kim')
  const ida=await konto('ida',{tag:false})
  await konto('jonas',{tag:false,woche:false},sonntag)
  await konto('inaktiv',{tag:true,woche:true},sonntag,false)
  await konto('falsch',{tag:'true',woche:1})
  const zeit=Date.parse(sonntag)
  await eintrag('nachrichten','Geheime Nachricht',sonntag,{inhalt:'Nur für Ida'},ida)
  await eintrag('fragen','Frage <b>mit HTML</b>','2026-03-28T23:00:00Z',{grund:'Private Notiz'})
  await eintrag('fragen','Nur wöchentlich','2026-03-28T22:59:59Z')
  await eintrag('fragen','Erst morgen','2026-03-29T22:00:00Z')
  await eintrag('fragen','Wieder aktiv',alt,{beitraege:[{zeit,inhalt:'Antworttext'},{zeit:zeit+1}]})
  await eintrag('fragen','Alter Beitrag',alt,{zeit,beitraege:[{zeit:Date.parse(alt),bearbeitet:true}]})
  await eintrag('fragen','Geschlossen',alt,{verlauf:[{zeit,ergebnis:'Erst mobil testen'}]})
  await eintrag('projekte','Neues Projekt',sonntag)
  await eintrag('aufgaben','Übersetzung gesucht',alt,{hilfe:{zeit},status:'offen'})
  await eintrag('aufgaben','Schon erledigt',sonntag,{hilfe:{zeit},status:'fertig'})
  assert.equal(await planen(),0)
  versand.produktiv=()=>true
  assert.equal(await planen(new Date(+montag-1)),0)
  const anzahl=await Promise.all([planen(),planen()])
  assert.equal(anzahl[0]+anzahl[1],3)
  await Promise.all([ausgang(),postausgang(pool,versand,ursprung)()])
  assert.equal(await planen(),0)
  assert.equal(post.length,3)
  const tag=post.find(b=>b.titel==='Gestern bei MITTE')
  assert.equal(tag.mail,'kim@example.org')
  assert.match(tag.html,/Frage &lt;b&gt;mit HTML&lt;\/b&gt;/)
  assert.equal(tag.text.match(/Wieder aktiv/g)?.length,1)
  assert.match(tag.text,/Erst mobil testen/)
  assert.match(tag.text,/Neues Projekt/)
  assert.doesNotMatch(tag.text,/Nur wöchentlich|Übersetzung gesucht|Neu dabei/)
  const woche=post.filter(b=>b.titel==='Diese Woche bei MITTE')
  assert.equal(woche.length,2)
  for (const brief of woche) {
    assert.match(brief.text,/Erst mobil testen/)
    assert.match(brief.text,/Wieder aktiv/)
    assert.match(brief.text,/Nur wöchentlich/)
    assert.match(brief.text,/Übersetzung gesucht/)
    assert.match(brief.html,/jonas/)
    assert.match(brief.text,/\/os\/neuigkeiten/)
  }
  for (const brief of post) {
    assert.doesNotMatch(brief.html+brief.text,/Geheime Nachricht|Nur für Ida|Private Notiz|Alter Beitrag|Antworttext|Schon erledigt|inaktiv|Erst morgen/)
    assert.match(brief.html,/\/os\/konto\/benachrichtigungen/)
    assert.ok(brief.optionen.hinweis)
  }
  assert.equal((await pool.query("SELECT 1 FROM mitte.hinweis WHERE status<>'versandt' OR kontext IS NOT NULL")).rowCount,0)
})

test('Nur fehlende Einstellungen erben den Standard, ungültige Werte sperren die Zustellung',async t=>{
  const {pool,post,versand,ausgang,konto,eintrag,planen}=await umgebung(t)
  versand.produktiv=()=>true
  await konto('kim',{woche:false})
  const ida=await konto('ida')
  await pool.query('UPDATE mitte.konto SET persoenlich=$1 WHERE id=$2',[{stand:1},ida])
  await konto('leer',{})
  for (const [i,wert] of [null,[],true,{mail:null},{mail:'true'},{mail:[]},{mail:{tag:null,woche:0}}].entries()) {
    const id=await konto('fehler'+i)
    await pool.query('UPDATE mitte.konto SET persoenlich=$1 WHERE id=$2',[JSON.stringify(wert),id])
  }
  await eintrag('fragen','Frage',sonntag)
  await eintrag('aufgaben','Gesucht',sonntag,{hilfe:{zeit:Date.parse(sonntag)},status:'offen'})
  assert.equal(await planen(),5)
  await ausgang()
  assert.deepEqual(post.map(b=>b.mail).sort(),['ida','ida','kim','leer','leer'].map(n=>n+'@example.org'))
  assert.equal(post.find(b=>b.mail==='kim@example.org').titel,'Gestern bei MITTE')
})

test('Keine leeren Briefe und keine Zustellung nach Abbestellung, auch bei erneutem Versandversuch',async t=>{
  const {pool,post,versand,ausgang,konto,eintrag,planen}=await umgebung(t)
  versand.produktiv=()=>true
  await konto('kim',{tag:true,woche:false})
  await konto('ida',{tag:false,woche:true})
  await eintrag('nachrichten','Direktnachricht',sonntag,{},2)
  assert.equal(await planen(),0)
  await eintrag('fragen','Nachtrag',sonntag)
  assert.equal(await planen(),2)
  await pool.query('UPDATE mitte.konto SET persoenlich=$1 WHERE id=1',[{mail:{tag:false}}])
  const senden=versand.senden
  versand.senden=async()=>{throw new Error('Zustellung fehlgeschlagen')}
  await ausgang()
  versand.senden=senden
  assert.equal((await pool.query("SELECT 1 FROM mitte.hinweis WHERE status='offen'")).rowCount,1)
  await pool.query('UPDATE mitte.konto SET persoenlich=$1',[{mail:{woche:false}}])
  await pool.query('UPDATE mitte.hinweis SET ab=now()')
  await ausgang()
  assert.equal(post.length,0)
  assert.equal((await pool.query("SELECT 1 FROM mitte.hinweis WHERE status='gesperrt'")).rowCount,2)
})

test('Vor dem Versand gelten die aktuelle Freigabe und die aktuelle Einstellung',async t=>{
  const {pool,post,versand,ausgang,konto,eintrag,planen}=await umgebung(t)
  versand.produktiv=()=>true
  await konto('kim',{woche:false})
  await eintrag('projekte','Projekt',sonntag)
  assert.equal(await planen(),1)
  await pool.query('UPDATE mitte.konto SET persoenlich=$1',[{mail:{tag:'true'}}])
  await ausgang()
  await pool.query('UPDATE mitte.konto SET persoenlich=NULL')
  await eintrag('projekte','Weiteres Projekt',montag)
  assert.equal(await planen(new Date('2026-03-31T06:00:00Z')),1)
  versand.produktiv=()=>false
  await ausgang()
  assert.equal(post.length,0)
  assert.equal((await pool.query("SELECT 1 FROM mitte.hinweis WHERE status='gesperrt'")).rowCount,2)
})

test('Auch eine bereits vorgemerkte Sofortmail berücksichtigt die aktuelle Auswahl',async t=>{
  const {pool,post,ausgang,konto}=await umgebung(t)
  const empfang=await konto('kim',{antwort:true})
  const autor=await konto('ida')
  await pool.query(`INSERT INTO mitte.hinweis(konto,art,ziel,status,kontext)
    VALUES ($1,'antwort','fragen','offen',$2)`,[empfang,{autor,typ:'antwort',objekt:'Diskussion',titel:'Beispiel'}])
  await pool.query('UPDATE mitte.konto SET persoenlich=$1 WHERE id=$2',[{mail:{antwort:false}},empfang])
  await ausgang()
  assert.equal(post.length,0)
  assert.equal((await pool.query('SELECT status FROM mitte.hinweis')).rows[0].status,'gesperrt')
})

test('Der lange Sonntag zählt mit beiden Randstunden, werktags entfällt der Wochenbrief',async t=>{
  const {post,versand,ausgang,konto,eintrag,planen}=await umgebung(t)
  versand.produktiv=()=>true
  await konto('kim',{tag:true,woche:false})
  await konto('ida',{tag:false,woche:true})
  await eintrag('projekte','Erste Stunde','2026-10-24T22:10:00Z')
  await eintrag('projekte','Letzte Stunde','2026-10-25T22:50:00Z')
  await eintrag('projekte','Montag','2026-10-25T23:10:00Z')
  assert.equal(await planen(new Date('2026-10-26T07:00:00Z')),2)
  assert.equal(await planen(new Date('2026-10-27T07:00:00Z')),1)
  await ausgang()
  assert.equal(post.length,3)
  assert.match(post[0].text,/Erste Stunde/)
  assert.match(post[0].text,/Letzte Stunde/)
  assert.doesNotMatch(post[0].text,/Montag/)
  assert.match(post[2].text,/Montag/)
})

test('Nur ein echter Abschluss erscheint im Rückblick, eine erneute Öffnung hebt ihn auf',async t=>{
  const {pool,post,versand,ausgang,konto,planen}=await umgebung(t)
  versand.produktiv=()=>true
  const id=await konto('kim',{tag:true,woche:false})
  const profil={id,name:'kim',generation:0,verwaltung:false,kennung:'pruefsitzung'}
  await pool.query("INSERT INTO mitte.sitzung(kennung,konto,bis) VALUES($1,$2,now()+interval '1 hour')",[profil.kennung,id])
  const a={id:randomUUID(),titel:'Handbuch',nummer:1,inhalt:'',erstelltVon:'kim',kommentare:[],
    person:'',prioritaet:'normal',projekt:''}
  const status=async(fassung,fertig)=>{
    const wert={...a,fertig,status:fertig?'fertig':'offen'}
    await speichern(pool,profil,{aenderungen:[{bereich:'aufgaben',fassung,wert}],bilder:[]},null,versand)
    return (await pool.query('SELECT erledigt_am FROM mitte.eintrag WHERE id=$1',[a.id])).rows[0].erledigt_am
  }
  assert.equal(await status(0,false),null)
  assert.ok(await status(1,true) instanceof Date)
  await pool.query('UPDATE mitte.eintrag SET erledigt_am=$1',[sonntag])
  a.kommentare.push({zeit:Date.now(),person:'kim',inhalt:'Danke!'})
  assert.equal(+(await status(2,true)),Date.parse(sonntag))
  assert.equal(await planen(),1)
  await ausgang()
  assert.match(post[0].text,/Das haben wir geschafft\nHandbuch/)
  assert.equal(await status(3,false),null)
  assert.ok(await status(4,true) instanceof Date)
  await pool.query('UPDATE mitte.eintrag SET erledigt_am=NULL')
  assert.equal(await status(5,true),null)
})
test('Der freiwillige Morgenüberblick bündelt vier Rubriken und ersetzt die Tagesmail auch bei paralleler Planung',async t=>{
  const {pool,post,versand,ausgang,konto,eintrag,planen}=await umgebung(t)
  versand.produktiv=()=>true
  const tag='2026-12-24T11:00:00Z',morgen=new Date('2026-12-25T07:00:00Z')
  const id=await konto('kim',{morgen:true})
  await konto('kai',{tag:false,woche:false},tag)
  await konto('inaktiv',{tag:false},tag,false)
  await eintrag('fragen','Hallo, ich bin Kai',tag)
  await pool.query("UPDATE mitte.eintrag SET zusatz=$1 WHERE bereich='fragen'",[{vorstellung:true}])
  await eintrag('fragen','Mithelfen?',tag)
  await eintrag('nachrichten','Nicht zeigen',tag,{},id)
  assert.equal(await planen(new Date(+morgen-1)),0)
  assert.deepEqual((await Promise.all([planen(morgen),planen(morgen)])).sort(),[0,1])
  await ausgang()
  assert.equal(post.length,1)
  const brief=post[0]
  assert.match(brief.text,/Neue Mitglieder\nkai/)
  assert.match(brief.text,/Neue Vorstellungen\nHallo, ich bin Kai/)
  assert.match(brief.text,/Neue Diskussionen\nMithelfen\?/)
  assert.match(brief.text,/Neue Funktionen\n.*Passkeys/)
  assert.doesNotMatch(brief.text,/inaktiv|Nicht zeigen|Aktuelle Diskussionen/)
  assert.equal(brief.text.match(/Hallo, ich bin Kai/g).length,1)
  assert.match(brief.html,/\/os\/neuigkeiten/)
})

test('Mitglieder nur einmal melden, widerrufene Erweiterung und leere Tage überspringen',async t=>{
  const {pool,post,versand,ausgang,konto,planen}=await umgebung(t)
  versand.produktiv=()=>true
  await konto('kim',{morgen:true,woche:false})
  await konto('kai',{tag:false,woche:false},sonntag)
  assert.equal(await planen(),1)
  assert.equal(await planen(new Date(+montag+86400000)),0)
  await pool.query("UPDATE mitte.konto SET persoenlich=$1 WHERE name='kim'",[{mail:{morgen:false}}])
  await ausgang()
  assert.equal(post.length,0)
})

test('Der Wochenbrief verlinkt Vorstellungen vor Profilen und bindet Fotos nur beim Versand ein',async t=>{
  const {pool,post,versand,ursprung,konto,eintrag,planen}=await umgebung(t)
  versand.produktiv=()=>true
  await konto('kim',{tag:false},alt)
  await konto('ida',{morgen:true},alt)
  const still={tag:false,woche:false}
  const kai=await konto('kai',still,sonntag)
  const lea=await konto('lea',still,alt)
  const max=await konto('max',still,sonntag)
  const eva=await konto('eva',still,sonntag)
  const tom=await konto('tom',still,sonntag,false)
  const vorstellung=async(autor,datum,antwort=false)=>{
    const id=randomUUID()
    await pool.query(`INSERT INTO mitte.eintrag(bereich,id,fassung,autor,inhalt,angelegt,zusatz)
      VALUES('fragen',$1,1,$2,$3,$4,'{"vorstellung":true}')`,[id,autor,
      {titel:'Persönlicher Titel',grund:'Persönliche Angaben',beitraege:antwort?[{zeit:Date.parse(sonntag)}]:[]},datum])
    return id
  }
  const doppelt=await vorstellung(kai,'2026-03-26T14:00:00Z')
  const ohne=await vorstellung(kai,'2026-03-27T14:00:00Z')
  const mit=await vorstellung(lea,sonntag,true)
  await vorstellung(tom,sonntag)
  await vorstellung(eva,sonntag)
  const profil=randomUUID()
  await pool.query(`INSERT INTO mitte.eintrag(bereich,id,fassung,autor,inhalt)
    VALUES('profil',$1,1,$2,'{"foto":"bild"}')`,[profil,kai])
  await pool.query(`INSERT INTO mitte.bild VALUES('bild','profil',$1,'image/jpeg','privater-pfad')`,[profil])
  for (let i=0;i<6;i++) await eintrag('fragen','Frage '+i,sonntag)
  await eintrag('fragen','Beteiligung',alt,{beitraege:[{zeit:Date.parse(sonntag)-1}]})
  await planen()
  const {rows:[auftrag]}=await pool.query("SELECT kontext FROM mitte.hinweis WHERE art='wochenrueckblick'")
  assert.doesNotMatch(JSON.stringify(auftrag),/privater-pfad|Persönlich|kai/)
  await pool.query('UPDATE mitte.konto SET aktiv=false WHERE id=$1',[eva])
  await pool.query('UPDATE mitte.konto SET name=$1 WHERE id=$2',['Kai & Co',kai])
  let abrufe=0
  const speicher={lesen:async pfad=>{
    assert.equal(pfad,'privater-pfad')
    abrufe++
    return sharp({create:{width:160,height:120,channels:3,background:'red'}}).png().toBuffer()
  }}
  await postausgang(pool,versand,ursprung,speicher)()
  assert.equal(abrufe,1)
  const woche=post.filter(p=>p.titel==='Diese Woche bei MITTE')
  assert.equal(woche.length,2)
  for (const {html,text,optionen} of woche) {
    assert.match(html,/Kai &amp; Co/)
    assert.match(html,/cid:profil-1@mitte.de/)
    assert.equal(optionen.fotos.length,1)
    assert.equal((await sharp(optionen.fotos[0]).metadata()).width,88)
    assert.match(text,/Neu dabei · Noch ohne Antwort/)
    assert.match(text,/lea · Vorstellung lesen/)
    assert.ok(text.indexOf('Kai & Co')<text.indexOf('lea'))
    assert.match(text,/Beteiligung/)
    assert.ok(text.includes('/os/mitglieder/'+max))
    assert.ok(!text.includes('/os/mitglieder/'+kai))
    for (const teil of [text,html]) {
      assert.ok(teil.includes('/os/frage/'+ohne+'/vorstellungen'))
      assert.ok(teil.includes('/os/frage/'+mit+'/vorstellungen'))
      assert.ok(!teil.includes(doppelt))
      assert.doesNotMatch(teil,/privater-pfad|Persönlich|tom|eva/)
    }
  }
})

test('Eine Vorschau bleibt beim Verwaltungskonto und lässt den Montag frei',async t=>{
  const {pool,post,versand,ausgang,konto,eintrag}=await umgebung(t)
  versand.produktiv=()=>true
  const admin=await konto('kim',{tag:false},alt)
  const anderes=await konto('ida',{tag:false},alt)
  await pool.query('UPDATE mitte.konto SET verwaltung=true WHERE id=$1',[admin])
  await eintrag('projekte','Vor der Woche','2026-12-22T11:00:00Z')
  await eintrag('projekte','Schon da','2026-12-24T11:00:00Z')
  await eintrag('projekte','Später','2026-12-27T11:00:00Z')
  const anfordern=()=>pool.query(`INSERT INTO mitte.hinweis(konto,art,ziel,zeit,status,kontext)
    SELECT id,'wochenrueckblick','','2026-12-25T12:00:00Z','offen','{"wochenvorschau":true}'
    FROM mitte.konto WHERE id=ANY($1::int[]) ON CONFLICT DO NOTHING`,[[admin,anderes]])
  await Promise.all([anfordern(),anfordern()])
  await ausgang()
  assert.equal(post.length,1)
  assert.equal(post[0].mail,'kim@example.org')
  assert.equal(post[0].titel,'[Vorschau] Diese Woche bei MITTE')
  assert.match(post[0].text,/Schon da/)
  assert.doesNotMatch(post[0].text,/Vor der Woche|Später/)
  assert.equal(await rueckblickPlanen(pool,versand,new Date('2026-12-28T07:00:00Z')),2)
  await ausgang()
  assert.equal(post.length,3)
  for (const b of post.slice(1)) assert.match(b.text,/Später/)
  for (const brief of post) {
    for (const fassung of [brief.html,brief.text]) {
      assert.match(fassung,/Neu in MITTE OS/)
      assert.match(fassung,/Gruppenchats mit mehreren Mitgliedern starten/)
      if (brief===post[0]) assert.doesNotMatch(fassung,/Passkey|Mac und Windows/)
      else assert.match(fassung,/Mac und Windows/)
      assert.equal(fassung.split('/os/neuigkeiten').length,2)
    }
  }
})

test('Der Wochenbrief erklärt die Auswahl und trennt Aufgaben von veröffentlichten Funktionen',async t=>{
  const {pool,post,versand,ausgang,konto,eintrag,planen}=await umgebung(t)
  versand.produktiv=()=>true
  await konto('kim',{tag:false},alt)
  const zeit=Date.parse(sonntag)
  await eintrag('fragen','Die meisten Antworten',alt,{beitraege:[{zeit},{zeit:zeit+1}]})
  await eintrag('fragen','Jüngere Antwort',alt,{beitraege:[{zeit:zeit+3}]})
  await eintrag('fragen','Ältere Antwort',alt,{beitraege:[{zeit:zeit+2}]})
  for (let i=0;i<8;i++) await eintrag('fragen','Neue Frage '+i,new Date(zeit+i))
  await eintrag('fragen','Nur alte Antworten',alt,{beitraege:[{zeit:Date.parse(alt)}]})
  await pool.query(`INSERT INTO mitte.eintrag(bereich,id,fassung,autor,inhalt,erledigt_am)
    SELECT 'aufgaben',gen_random_uuid(),1,1,jsonb_build_object('titel','Testauftrag '||i,'status','fertig'),
      $1::timestamptz+i*interval '1 minute' FROM generate_series(1,16) i`,[sonntag])
  assert.equal(await planen(),1)
  await ausgang()
  for (const fassung of [post[0].html,post[0].text]) {
    assert.match(fassung,/11 aktive[n]? Diskussionen/)
    assert.match(fassung,/meisten neuen Antworten/)
    assert.match(fassung,/2 Antworten/)
    assert.match(fassung,/1 Antwort\b/)
    assert.ok(fassung.indexOf('Die meisten Antworten')<fassung.indexOf('Jüngere Antwort'))
    assert.ok(fassung.indexOf('Jüngere Antwort')<fassung.indexOf('Ältere Antwort'))
    assert.match(fassung,/Neue Frage 6/)
    assert.match(fassung,/Erledigte Aufgaben/)
    assert.match(fassung,/16 Aufgaben/)
    assert.match(fassung,/Testauftrag 12/)
    assert.ok(fassung.indexOf('Testauftrag 16')<fassung.indexOf('Testauftrag 12'))
    assert.doesNotMatch(fassung,/Nur alte Antworten|Neue Frage 5|Testauftrag 11|Neu in MITTE OS|\(5 von/)
  }
})

test('Bei unklarem Versandstatus wird die Vorschau nicht erneut verschickt',async t=>{
  const {pool,versand,ausgang,konto,eintrag}=await umgebung(t)
  versand.produktiv=()=>true
  const id=await konto('kim',{tag:false},alt)
  await pool.query('UPDATE mitte.konto SET verwaltung=true WHERE id=$1',[id])
  await eintrag('projekte','Projekt','2026-12-24T11:00:00Z')
  await pool.query(`INSERT INTO mitte.hinweis(konto,art,ziel,zeit,status,kontext)
    VALUES($1,'wochenrueckblick','','2026-12-25T15:00:00Z','offen','{"wochenvorschau":true}')`,[id])
  let versuche=0
  versand.senden=async()=>{versuche++;throw new Error('Verbindung abgebrochen')}
  await ausgang()
  await pool.query('UPDATE mitte.hinweis SET ab=now()')
  await ausgang()
  assert.equal(versuche,1)
  assert.equal((await pool.query('SELECT status FROM mitte.hinweis')).rows[0].status,'fehlgeschlagen')
})
