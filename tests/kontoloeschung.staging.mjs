import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {pruefumgebung} from './pruefumgebung.mjs'
import {beiAnmeldung,fassung} from '../apps/staging/teilnahme.mjs'
import {kontoloeschung} from '../apps/staging/kontoloeschung.mjs'
import {laden,speichern,umfrageErgebnis} from '../apps/staging/daten.mjs'
import {sichern} from '../apps/staging/sicherung.mjs'

const passwort=randomUUID(),code='123456',pfad='/api/sicherheit'
const bestaetigt={aktion:'loeschen',geprueft:true,passwort,code}
const video={url:'wss://mitte-test.livekit.cloud',key:'test',secret:randomUUID()}

async function umgebung(t,testbetrieb=false) {
  const u=await pruefumgebung(t,0,false,testbetrieb,'127.0.0.1',undefined,video,!testbetrieb,false,!testbetrieb)
  async function person(name,verwaltung=false) {
    const uid=randomUUID(),mail=name.toLowerCase()+'@example.org'
    const {rows:[{id}]}=await u.pool.query('INSERT INTO mitte.konto(uid,mail,name,verwaltung,ort,teilnahme) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',[uid,mail,name,verwaltung,'Bonn',beiAnmeldung({meinungen:fassung})])
    u.konten.set(uid,passwort)
    u.faktoren.add(uid)
    const kennung=randomUUID()
    await u.pool.query("INSERT INTO mitte.sitzung(kennung,konto,bis) VALUES($1,$2,now()+interval '1 hour')",[kennung,id])
    const b=u.browser()
    async function anmelden(browser=b) {
      const r=await browser('/anmelden',{mail,passwort})
      return r.status===303?browser('/zweiter-faktor',{code}):r
    }
    await anmelden()
    return {id,uid,name,mail,b,anmelden,profil:{id,name,mail,kennung,generation:0,verwaltung}}
  }
  const setzen=(p,bereich,wert,fassung=0)=>speichern(u.pool,p.profil,{aenderungen:[{bereich,fassung,wert:structuredClone(wert)}],bilder:[]},u.speicher,u.versand)
  const stand=async p=>(await laden(u.pool,p.profil,null,u.versand)).daten
  const zeile=async(sql,...werte)=>(await u.pool.query(sql,werte)).rows[0]
  return {...u,setzen,stand,zeile,adam:await person('Adam',true),kim:await person('Kim'),lea:await person('Lea')}
}

test('Nach dem Löschen bleiben Beiträge ohne Namen. Persönliche Angaben und Zugänge sind entfernt',async t=>{
  const u=await umgebung(t),{pool,kim,lea,adam,zeile}=u
  await u.setzen(kim,'teams',{id:randomUUID(),name:'Runde',mitglieder:['Kim','Lea']})
  await u.setzen(kim,'teams',{id:randomUUID(),name:'Allein',mitglieder:['Kim']})
  const zeit=Date.now(),frage={id:randomUUID(),titel:'Was hilft?',grund:'Kim schreibt selbst',projekt:'',person:'Kim',zeit,entwurf:'',verlauf:[],beitraege:[],
    umfrage:{optionen:['Heute','Morgen'],mehrfach:false,ohneNamen:false,frist:null}}
  await u.setzen(kim,'fragen',frage)
  await umfrageErgebnis(pool,kim.profil,frage.id,{vorher:[],auswahl:[1]})
  const antwort={...(await u.stand(lea)).fragen[0]}
  antwort.zeit=zeit+1
  antwort.beitraege=[{person:'Lea',zeit:zeit+1,inhalt:'Danke [@Kim](/os/mitglieder/'+kim.id+') und [@Lea](/os/mitglieder/'+lea.id+')',anzahl:0,zustimmung:[]}]
  await u.setzen(lea,'fragen',antwort,1)
  const stimme=(await u.stand(kim)).fragen[0]
  stimme.beitraege[0].ablehnung=['Kim']
  await u.setzen(kim,'fragen',stimme,2)
  await u.setzen(kim,'nachrichten',{id:randomUUID(),von:'Kim',an:'Lea',zeit,inhalt:'Hallo Lea',gelesen:[]})
  await u.setzen(lea,'aufgaben',{id:randomUUID(),titel:'Plakat',nummer:1,inhalt:'',erstelltVon:'Lea',kommentare:[],status:'offen',fertig:false,person:'Kim',prioritaet:'normal',projekt:'',
    hilfe:{faehigkeiten:'',aufwand:'',kontakt:'Kim',einstieg:false,zeit}})
  const profil=randomUUID()
  await pool.query("INSERT INTO mitte.eintrag(bereich,id,autor,inhalt,fassung) VALUES('profil',$1,$2,$3,1)",[profil,kim.id,{foto:'0123456789abcdef',beitrag:'Recherche',kontakt:{telefon:'123'}}])
  await pool.query("INSERT INTO mitte.bild(id,bereich,eintrag,format,pfad) VALUES('0123456789abcdef','profil',$1,'image/jpeg','foto')",[profil])
  u.dateien.set('foto',Buffer.from('Foto'))
  await pool.query("INSERT INTO mitte.bewerbung(name,mail,inhalt,eingang,zustand,konto) VALUES('Kim','kim@example.org','Bewerbung','2026-01-01','zugesagt',$1)",[kim.id])
  await pool.query("UPDATE mitte.konto SET beitragskonto='kim-git',persoenlich='{\"gemerkt\":[]}' WHERE id=$1",[kim.id])
  assert.equal((await kim.b(pfad,{aktion:'codes',passwort,code},kim.id)).status,200)

  await pool.query("INSERT INTO mitte.agentenauftrag VALUES ($1,$2,false,$3,false,$4,$5)",[randomUUID(),kim.id,randomUUID(),Date.now(),{antwort:'Privat'}])
  // Ohne ausdrückliche Zustimmung oder mit falschem Nachweis passiert nichts.
  for (const falsch of [{geprueft:false},{code:'000000'},{passwort:'falsches-passwort'}]) {
    assert.equal((await kim.b(pfad,{...bestaetigt,...falsch},kim.id)).status,403)
  }
  assert.equal((await zeile('SELECT name FROM mitte.konto WHERE id=$1',kim.id)).name,'Kim')
  u.post.length=0
  const r=await kim.b(pfad,bestaetigt,kim.id)
  assert.deepEqual([r.status,await r.json()],[200,{ziel:'/anmelden?geloescht=1'}])
  assert.match(r.headers.get('set-cookie'),/sitzung=;.*Max-Age=0/)
  assert.match(await (await kim.b('/anmelden?geloescht=1')).text(),/Dein Konto wurde gelöscht/)
  assert.equal((await kim.anmelden()).status,401)
  assert.deepEqual(u.post.map(p=>[p.mail,p.titel]),[['kim@example.org','Dein MITTE-Konto wurde gelöscht']])

  const neu='Ehemaliges Mitglied '+kim.id
  const k=await zeile('SELECT * FROM mitte.konto WHERE id=$1',kim.id)
  assert.deepEqual([k.name,k.mail,k.aktiv,k.ort,k.persoenlich,k.beitragskonto,k.beigetreten],[neu,'geloescht:'+kim.id,false,'',{},null,null])
  assert.notEqual(k.uid,kim.uid)
  assert.ok(!u.konten.has(kim.uid) && !u.dateien.has('foto'))
  for (const tabelle of ['sitzung','passkey','rueckweg','einmal','mcp_verbindung','einladungslink','bewerbung','agentenauftrag']) {
    assert.equal((await pool.query('SELECT 1 FROM mitte.'+tabelle+' WHERE konto=$1',[kim.id])).rowCount,0,tabelle)
  }
  assert.deepEqual((await zeile("SELECT inhalt FROM mitte.eintrag WHERE bereich='profil' AND autor=$1",kim.id)).inhalt,{})

  const d=await u.stand(lea)
  assert.ok(!d.konten.some(p=>p.konto===kim.id))
  assert.deepEqual(d.teams.map(x=>x.mitglieder),[['Lea'],[neu]])
  assert.deepEqual([d.fragen[0].person,d.fragen[0].grund],[neu,'Kim schreibt selbst'])
  assert.deepEqual(d.fragen[0].beitraege[0].ablehnung,[neu])
  assert.equal(d.fragen[0].beitraege[0].inhalt,'Danke [@'+neu+'](/os/mitglieder/'+kim.id+') und [@Lea](/os/mitglieder/'+lea.id+')')
  assert.deepEqual([d.nachrichten[0].von,d.nachrichten[0].inhalt],[neu,'Hallo Lea'])
  assert.deepEqual([d.aufgaben[0].person,d.aufgaben[0].hilfe.kontakt],[neu,neu])
  // Auch in der Datenbank selbst steht der Name nur noch im frei geschriebenen Text.
  const {rows}=await pool.query("SELECT inhalt-'grund' AS inhalt,zusatz,gegenstimmen,bezuege FROM mitte.eintrag")
  assert.ok(!JSON.stringify(rows).includes('Kim'))
  assert.deepEqual((await zeile('SELECT umfrage FROM mitte.eintrag WHERE id=$1',frage.id)).umfrage.stimmen,{[kim.id]:[1]})

  // Andere arbeiten an denselben Einträgen weiter. Die Adresse ist wieder frei, das alte Konto bleibt gelöscht.
  const f=(await u.stand(lea)).fragen[0],fassung=(await zeile('SELECT fassung FROM mitte.eintrag WHERE id=$1',f.id)).fassung
  f.zeit=Date.now()
  f.beitraege.push({person:'Lea',zeit:f.zeit,inhalt:'Weiter',anzahl:0,zustimmung:[]})
  await u.setzen(lea,'fragen',f,fassung)
  assert.equal((await u.stand(lea)).fragen[0].person,neu)
  const seite=await (await adam.b('/verwaltung')).text()
  assert.ok(!seite.includes('geloescht:') && seite.includes('lea@example.org'))
  assert.equal((await adam.b('/verwaltung',{aktion:'aktivieren',id:kim.id})).status,404)
  assert.equal((await adam.b('/verwaltung',{aktion:'einladen',mail:'kim@example.org'})).status,303)
  assert.equal(await sichern(pool,u.speicher,async()=>{}),true)
})

test('In Zitaten verschwinden nur die Namen an eindeutig zugeordneten Quellen',async t=>{
  const u=await umgebung(t),{kim,lea}=u
  const id=randomUUID(),zeit=Date.now()
  await u.setzen(kim,'fragen',{id,titel:'Was hilft?',grund:'Ein Treffen',projekt:'',person:'Kim',zeit,entwurf:'',verlauf:[],beitraege:[]})
  async function antwort(p,inhalt) {
    const f=(await u.stand(p)).fragen[0]
    f.zeit++
    f.beitraege.push({person:p.name,zeit:f.zeit,inhalt,anzahl:0,zustimmung:[]})
    await u.setzen(p,'fragen',f,f.beitraege.length)
  }
  await antwort(lea,'Wann?')
  await antwort(kim,'Am Freitag')
  const link='/os/frage/'+id
  const zitate=name=>`> [${name}](${link})\n> Ein Treffen\n\n> [${name}](${link}?kommentar=2)\n> Am Freitag\n\n`
  const unveraendert=[
    `> [Lea](${link}?kommentar=1)\n> Wann?`,
    `> [Kim](${link}?kommentar=1)\n> Andere Person`,
    `> [Kim](/os/frage/${randomUUID()})\n> Andere Diskussion`,
    `> [Hinweis](${link})\n> Eigener Linktext`,
    `Danke Kim! [Kim](${link})`,
    '```\n'+zitate('Kim')+'```'
  ].join('\n\n')
  await antwort(lea,zitate('Kim')+unveraendert)
  assert.equal((await kim.b(pfad,bestaetigt,kim.id)).status,200)
  const f=(await u.stand(lea)).fragen[0]
  assert.equal(f.beitraege[2].inhalt,zitate('Ehemaliges Mitglied '+kim.id)+unveraendert)
})

test('Eigene laufende Aufnahmen verhindern die Löschung. Die letzte Löschberechtigung braucht eine Bestätigung',async t=>{
  const {pool,kim,lea,adam,zeile}=await umgebung(t)
  // Auch ohne die eigenständige Erweiterung 009 beide Fassungen zusammen prüfen.
  if (!(await zeile("SELECT to_regclass('mitte.aufnahme') AS t")).t) {
    await pool.query('CREATE TABLE mitte.aufnahme(id uuid PRIMARY KEY,termin uuid,raum text,von integer,beteiligte integer[],status text)')
  }
  const termin=randomUUID()
  const plan={vorgang:termin,titel:'Runde',zeiten:[Math.ceil(Date.now()/60000)*60000+3600000],dauer:45,gaeste:[kim.id],ort:{art:'livekit'},fest:true}
  assert.equal((await lea.b('/api/termine',plan,lea.id)).status,200)
  async function aufnahme(beteiligte) {
    const id=randomUUID()
    await pool.query("INSERT INTO mitte.aufnahme(id,termin,raum,von,beteiligte,status) VALUES ($1,$2,'test',$3,$4,'fertig')",[id,termin,kim.id,beteiligte])
    return id
  }
  const allein=await aufnahme([kim.id]),zusammen=await aufnahme([kim.id,lea.id]),fremd=await aufnahme([adam.id])
  const status=async id=>(await zeile('SELECT status FROM mitte.aufnahme WHERE id=$1',id)).status
  const mitAufnahmen={...bestaetigt,aufnahmenLoeschen:true}
  for (const wert of ['startet','laeuft','stoppt']) {
    await pool.query('UPDATE mitte.aufnahme SET status=$2 WHERE id=$1',[allein,wert])
    assert.equal((await kim.b(pfad,mitAufnahmen,kim.id)).status,423)
    assert.equal(await status(allein),wert)
  }
  await pool.query("UPDATE mitte.aufnahme SET status='fertig' WHERE id=$1",[allein])
  // Ist die startende Person gesperrt, hat nur Lea noch ein Löschrecht.
  await pool.query('UPDATE mitte.konto SET aktiv=false WHERE id=$1',[kim.id])
  for (const wert of ['startet','laeuft','stoppt']) {
    await pool.query('UPDATE mitte.aufnahme SET status=$2 WHERE id=$1',[zusammen,wert])
    assert.equal((await lea.b(pfad,mitAufnahmen,lea.id)).status,423)
    assert.equal(await status(zusammen),wert)
  }
  await pool.query("UPDATE mitte.aufnahme SET status='fertig' WHERE id=$1",[zusammen])
  await pool.query('UPDATE mitte.konto SET aktiv=true WHERE id=$1',[kim.id])
  assert.equal((await kim.b(pfad,bestaetigt,kim.id)).status,428)
  assert.equal(await status(allein),'fertig')
  assert.equal((await kim.b(pfad,mitAufnahmen,kim.id)).status,200)
  assert.equal(await status(allein),'geloescht')
  assert.equal(await status(zusammen),'fertig')
  assert.equal(await status(fremd),'fertig')
  assert.equal((await lea.b(pfad,bestaetigt,lea.id)).status,428)
  assert.equal((await lea.b(pfad,mitAufnahmen,lea.id)).status,200)
  assert.equal(await status(zusammen),'geloescht')
})

test('Eigene kommende Termine werden abgesagt, aus anderen scheidet das Mitglied aus',async t=>{
  const u=await umgebung(t),{pool,kim,lea,adam,zeile}=u
  const zeit=Math.ceil(Date.now()/60000)*60000+3600000
  async function termin(von,gaeste,felder) {
    const id=randomUUID()
    const r=await von.b('/api/termine',{vorgang:id,titel:'Runde',zeiten:[zeit],dauer:45,gaeste,ort:{art:'livekit'},...felder},von.id)
    assert.equal(r.status,200)
    return id
  }
  const mitMail=await termin(kim,[lea.id],{fest:true,perMail:true}),still=await termin(kim,[lea.id]),fremd=await termin(lea,[kim.id],{fest:true}),vorbei=await termin(kim,[lea.id],{fest:true})
  await pool.query("UPDATE mitte.termin SET inhalt=inhalt||'{\"zeit\":60000,\"zeiten\":[60000]}' WHERE id=$1",[vorbei])
  await u.ausgang.warten()
  u.post.length=0
  assert.equal((await kim.b(pfad,bestaetigt,kim.id)).status,200)
  await u.ausgang.warten()
  const inhalt=async id=>(await zeile('SELECT inhalt FROM mitte.termin WHERE id=$1',id)).inhalt
  assert.ok((await inhalt(mitMail)).abgesagt && (await inhalt(still)).abgesagt)
  assert.deepEqual((await inhalt(fremd)).kreis,[lea.id])
  assert.equal((await inhalt(vorbei)).abgesagt,undefined)
  const absagen=u.post.filter(p=>p.titel.startsWith('Abgesagt'))
  assert.deepEqual(absagen.map(p=>p.mail),['lea@example.org'])
  assert.match(absagen[0].text,/Ehemaliges Mitglied \d+ hat das Treffen abgesagt/)
  assert.match(String(absagen[0].optionen.kalender),/METHOD:CANCEL/)
})

test('Verwaltung, fremde Profile und Staging können kein Konto löschen',async t=>{
  const u=await umgebung(t),{adam,kim,lea}=u
  assert.equal((await adam.b(pfad,bestaetigt,adam.id)).status,403)
  assert.equal((await kim.b(pfad,bestaetigt,lea.id)).status,401)
  const {loeschen}=kontoloeschung(u.pool,u.anbieter,u.speicher)
  await assert.rejects(loeschen({...kim.profil,freigabe:randomUUID()}),{status:403})
  await assert.rejects(loeschen({...kim.profil,generation:9}),{status:401})
  const s=await umgebung(t,true)
  assert.equal((await s.kim.b(pfad,bestaetigt,s.kim.id)).status,403)
  for (const x of [u,s]) assert.equal((await x.pool.query('SELECT 1 FROM mitte.konto WHERE aktiv')).rowCount,3)
})

test('Fällt der Anmeldedienst aus, ist das Konto trotzdem geschlossen und der Rest wird nachgeholt',async t=>{
  const u=await umgebung(t),{kim,lea,zeile}=u
  const entfernen=u.anbieter.entfernen
  u.anbieter.entfernen=async()=>{throw new Error('Ausfall')}
  assert.equal((await kim.b(pfad,bestaetigt,kim.id)).status,200)
  assert.equal((await kim.anmelden()).status,401)
  assert.deepEqual(await zeile('SELECT mail,uid FROM mitte.konto WHERE id=$1',kim.id),{mail:'loeschung-offen:'+kim.id,uid:kim.uid})
  const {nachholen}=kontoloeschung(u.pool,u.anbieter,u.speicher)
  await nachholen()
  assert.ok(u.konten.has(kim.uid))
  u.anbieter.entfernen=entfernen
  await nachholen()
  assert.equal((await zeile('SELECT mail FROM mitte.konto WHERE id=$1',kim.id)).mail,'geloescht:'+kim.id)
  assert.ok(!u.konten.has(kim.uid) && u.konten.has(lea.uid))
})

test('Die vorhandenen Rechte des Anwendungsdienstes reichen zum Löschen aus',async t=>{
  const u=await umgebung(t),{kim}=u
  await u.setzen(kim,'teams',{id:randomUUID(),name:'Runde',mitglieder:['Kim','Lea']})
  const db=await u.pool.connect()
  await db.query('BEGIN')
  try {
    // Die Rolle gilt für die ganze Instanz und verschwindet mit dem Abbruch wieder.
    await db.query(await readFile(new URL('../apps/staging/zugriffsrechte.sql',import.meta.url),'utf8'))
    await db.query('SET LOCAL ROLE mitte_staging')
    const query=(sql,...rest)=>['BEGIN','COMMIT'].includes(sql)?undefined:db.query(sql,...rest)
    await kontoloeschung({query,connect:async()=>({query,release(){}})},u.anbieter,u.speicher).loeschen(kim.profil)
    assert.equal((await db.query('SELECT mail FROM mitte.konto WHERE id=$1',[kim.id])).rows[0].mail,'geloescht:'+kim.id)
  } finally {
    await db.query('ROLLBACK')
    db.release()
  }
})
