import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {pruefumgebung} from './pruefumgebung.mjs'
import {devinNachbau} from './devin-nachbau.mjs'
import {beiAnmeldung,fassung} from '../apps/staging/teilnahme.mjs'
import {botregister,botsAnlegen} from '../apps/staging/bots.mjs'
import {botdienst} from '../apps/staging/botdienst.mjs'
import {karmadienst} from '../apps/staging/karma.mjs'
import {GithubFehler} from '../apps/api/github.mjs'
import loeschungen from '../apps/web/geloescht.js'
import {kontoloeschung} from '../apps/staging/kontoloeschung.mjs'
import {laden,speichern} from '../apps/staging/daten.mjs'
import {sichern,wiederherstellen} from '../apps/staging/sicherung.mjs'

const passwort=randomUUID()
const pr='https://github.com/beispiel/kalender/pull/7'

async function umgebung(t,{nachbau,env,optionen}={}) {
  const devin=await devinNachbau(t,nachbau)
  // Der Takt läuft nur von Hand. So bleibt jede Reihenfolge nachvollziehbar.
  const u=await pruefumgebung(t,0,false,false,'127.0.0.1',undefined,undefined,false,false,false,undefined,undefined,undefined,
    pool=>botdienst(pool,botregister(env??devin.env),{takt:3600000,abstand:()=>0,schonfrist:0,...optionen}))
  // Das Anstoßen beim Speichern soll keinen unbeobachteten Durchlauf starten.
  u.bots.anstossen=()=>{}
  async function person(name,verwaltung=false) {
    const uid=randomUUID(),mail=name.toLowerCase()+'@example.org',kennung=randomUUID()
    const {rows:[{id}]}=await u.pool.query('INSERT INTO mitte.konto(uid,mail,name,verwaltung,teilnahme) VALUES($1,$2,$3,$4,$5) RETURNING id',
      [uid,mail,name,verwaltung,beiAnmeldung({meinungen:fassung})])
    u.konten.set(uid,passwort)
    u.faktoren.add(uid)
    await u.pool.query("INSERT INTO mitte.sitzung(kennung,konto,bis) VALUES($1,$2,now()+interval '1 hour')",[kennung,id])
    const b=u.browser()
    await b('/anmelden',{mail,passwort})
    await b('/zweiter-faktor',{code:'123456'})
    return {id,name,mail,b,profil:{id,name,mail,kennung,generation:0,verwaltung}}
  }
  const kim=await person('Kim',true),max=await person('Max'),lea=await person('Lea')
  await botsAnlegen(u.pool)
  const {rows:[bot]}=await u.pool.query("SELECT id,name,mail FROM mitte.konto WHERE bot='devin'")
  async function schreiben(p,an,inhalt,mehr={}) {
    const id=randomUUID()
    await speichern(u.pool,{...p.profil,...mehr},{aenderungen:[{bereich:'nachrichten',fassung:0,wert:{id,von:p.name,an,inhalt,zeit:Date.now(),gelesen:[]}}],bilder:[]},u.speicher,u.versand)
    return id
  }
  const nachrichten=async p=>(await laden(u.pool,p.profil,null,u.versand)).daten.nachrichten
  const antworten=async p=>(await nachrichten(p)).filter(m=>m.von===bot.name).map(m=>m.inhalt)
  const vorgaenge=async()=>(await u.pool.query('SELECT * FROM mitte.bot_sitzung ORDER BY angelegt')).rows
  const faellig=()=>u.pool.query("UPDATE mitte.bot_sitzung SET naechste=now() WHERE naechste IS NOT NULL")
  const runden=async n=>{ for (let i=0;i<n;i++) await u.bots.pruefen() }
  const frage=async(p,id)=>{
    const stand=await laden(u.pool,p.profil,null,u.versand)
    return {f:stand.daten.fragen.find(f=>f.id===id),fassung:stand.fassungen['fragen/'+id],profil:stand.profil}
  }
  const fragen=(p,wert,fassung,mehr={})=>speichern(u.pool,{...p.profil,...mehr},{aenderungen:[{bereich:'fragen',fassung,wert}],bilder:[]},u.speicher,u.versand)
  async function diskutieren(p,titel,grund='',mehr={}) {
    const id=randomUUID()
    await fragen(p,{id,titel,grund,projekt:'',entwurf:'',person:p.name,zeit:Date.now(),beitraege:[],verlauf:[],...mehr},0)
    return id
  }
  async function kommentieren(p,id,inhalt,mehr={}) {
    const {f,fassung}=await frage(p,id)
    const zeit=f.zeit=Date.now()
    f.beitraege.push({person:p.name,inhalt,zeit,anzahl:0,zustimmung:[],...mehr})
    return fragen(p,f,fassung)
  }
  const botbeitraege=async(p,id)=>(await frage(p,id)).f.beitraege.filter(b=>b.person===bot.name).map(b=>b.inhalt)
  return {...u,devin,kim,max,lea,bot,person,frage,fragen,diskutieren,kommentieren,botbeitraege,schreiben,nachrichten,antworten,vorgaenge,faellig,runden}
}

for (const [name,nachbau] of [['v3',{}],['v1',{schluessel:'apk_test'}]]) {
  test(`${name}: Erwähnung in der Gruppe, Antwort, Rückfrage und Weiterarbeit`,async t=>{
    const u=await umgebung(t,{nachbau}),{kim,max,lea,bot,devin}=u,noa=await u.person('Noa')
    await u.schreiben(kim,['Lea','Max'],'Der Kalender zeigt den falschen Tag. ![Bild](bild:0123456789abcdef)')
    await u.schreiben(max,['Kim','Lea'],'Bei mir auch.')
    await u.schreiben(kim,'Lea','Geheim zwischen Kim und Lea')
    await u.schreiben(kim,['Lea','Max','Noa'],'Geheim in der größeren Gruppe')
    assert.equal(await u.bots.pruefen(),0,'Ohne Erwähnung geschieht nichts')
    await u.schreiben(kim,['Lea','Max'],`[@mitgebaut](/os/mitglieder/${bot.id}) bitte beheben`)
    await u.runden(1)
    const [prompt]=devin.gesendet()
    for (const teil of ['Auftrag von Kim','Kim:\nDer Kalender','Max:\nBei mir auch','https://mitte.de/api/bilder/0123456789abcdef',"Beteiligte: Kim, Max."]) assert.ok(prompt.includes(teil),teil)
    assert.ok(!/Geheim|example\.org/.test(JSON.stringify(devin.anfragen)))
    let [s]=await u.vorgaenge()
    assert.deepEqual([s.status,s.devin_session_id,s.session_url,s.kreis],['arbeitet',devin.letzte().id,devin.letzte().url,[kim.id,max.id,lea.id]])

    devin.antworten('Welcher Browser?',name==='v3'?{detail:'waiting_for_user'}:{status:'blocked'})
    await u.runden(4)
    ;[s]=await u.vorgaenge()
    assert.equal(s.status,'rueckfrage')
    assert.equal(s.naechste,null,'Die Abfragen ruhen')
    assert.equal(s.last_event_id,devin.letzte().nachrichten.at(-1).event_id)
    const vorher=devin.anfragen.length
    await u.runden(3)
    assert.equal(devin.anfragen.length,vorher)
    for (const p of [kim,max,lea]) {
      const liste=(await u.nachrichten(p)).filter(m=>m.bot)
      assert.deepEqual(liste.map(m=>[m.von,m.an,m.bot]),liste.map(()=>['mitgebaut',['Kim','Max','Lea'],'gast']))
      assert.equal((await u.antworten(p)).at(-1),'Welcher Browser?')
    }
    assert.deepEqual(await u.antworten(noa),[])

    // Die Antwort braucht keine erneute Erwähnung. Eigene Texte erhält Devin nie zurück.
    devin.letzte().detail='working'
    if (name==='v1') devin.letzte().status='working'
    await u.schreiben(max,['Kim','Lea'],'Chrome')
    await u.runden(1)
    assert.match(devin.gesendet().at(-1),/Max:\nChrome/)
    assert.ok(!devin.gesendet().at(-1).includes('Welcher Browser'))
    devin.antworten('Erledigt: https://github.com/beispiel/projekt/pull/7',{pr:'https://github.com/beispiel/projekt/pull/7',...name==='v3'?{detail:'finished'}:{status:'finished'}})
    await u.runden(5)
    ;[s]=await u.vorgaenge()
    assert.deepEqual([s.status,s.links,s.naechste,devin.sitzungen.size],['fertig',['https://github.com/beispiel/projekt/pull/7'],null,1])
    const texte=await u.antworten(max)
    assert.equal(texte.length,3)
    assert.equal(new Set(texte).size,3)
    // Bots lösen keine Hinweise und keine E-Mails aus.
    assert.equal((await u.pool.query("SELECT 1 FROM mitte.hinweis WHERE konto=$1 OR kontext->>'autor'=$1::text",[bot.id])).rowCount,0)
    const stand=(await laden(u.pool,max.profil,null,u.versand)).profil.botsitzungen
    assert.deepEqual(stand.map(x=>[x.status,x.adresse,x.links.length]),[['fertig',devin.letzte().url,1]])
    assert.deepEqual((await laden(u.pool,noa.profil,null,u.versand)).profil.botsitzungen,[])
  })
}

test('Mehrere Dienste und ein Absturz erzeugen keine doppelte Antwort',async t=>{
  const u=await umgebung(t),{kim,devin}=u
  await u.schreiben(kim,['Lea','Max'],'@mitgebaut Hallo')
  await u.runden(1)
  devin.antworten('Einmal',{id:'ereignis-1'})
  const zweiter=botdienst(u.pool,botregister(devin.env),{abstand:()=>0,schonfrist:0})
  await Promise.all([u.bots.pruefen(),zweiter.pruefen()])
  // Der Stand vor dem Speichern des Lesezeichens. Devin liefert alles noch einmal.
  await u.pool.query('UPDATE mitte.bot_sitzung SET lesezeichen=NULL,last_event_id=NULL,naechste=now()')
  await Promise.all([u.bots.pruefen(),zweiter.pruefen()])
  assert.equal((await u.antworten(kim)).filter(x=>x==='Einmal').length,1)
  assert.equal(devin.sitzungen.size,1)
})

test('Auch als Mitglied einer Gruppe antwortet der Bot erst nach einer Erwähnung',async t=>{
  const u=await umgebung(t),{kim,max,devin}=u
  await u.schreiben(kim,['Max','mitgebaut'],'Nur zur Info')
  await u.runden(1)
  assert.equal(devin.sitzungen.size,0)
  await u.schreiben(max,['Kim','mitgebaut'],'@mitgebaut hilf uns')
  await u.runden(1)
  assert.match(devin.gesendet()[0],/Nur zur Info/)
  const m=(await u.nachrichten(kim)).at(-1)
  assert.deepEqual([m.von,m.an,m.bot],['mitgebaut',['Kim','Max'],'mitglied'])
})

test('In Direktnachrichten arbeitet kein Bot',async t=>{
  const u=await umgebung(t),{kim,max,bot,devin}=u
  // Zwischen zwei Mitgliedern bleibt die Erwähnung gewöhnlicher Text, auch „stopp“ löst keine Antwort aus.
  await u.schreiben(kim,'Max',`[@mitgebaut](/os/mitglieder/${bot.id}) bitte beheben`)
  await u.schreiben(max,'Kim','@mitgebaut stopp')
  assert.deepEqual((await u.nachrichten(kim)).map(m=>m.von),['Kim','Max'])
  // Allein mit dem Bot nimmt der Dienst nichts an, auch nicht als Liste oder von einer alten Oberfläche.
  for (const an of ['mitgebaut',['mitgebaut']]) await assert.rejects(u.schreiben(kim,an,'Hallo'),e=>e.status===403 || e.name==='ZodError')
  assert.equal((await u.vorgaenge()).length,0)
  // Die Datenbank sichert die Grenze zusätzlich ab.
  await assert.rejects(u.pool.query(`INSERT INTO mitte.bot_sitzung(id,bot,kreis,ausgeloest,ausloeser)
    VALUES($1,$2,$3,$4,'x')`,[randomUUID(),bot.id,[kim.id,max.id],kim.id]),/bot_sitzung_kreis_check/)
  await u.runden(1)
  assert.equal(devin.anfragen.length,0)
  // Dieselben Personen können den Bot in einer Gruppe beauftragen. Die Direktnachrichten gehören nicht dazu.
  await u.schreiben(kim,['Max','mitgebaut'],'@mitgebaut in der Gruppe')
  await u.runden(1)
  assert.equal(devin.sitzungen.size,1)
  assert.doesNotMatch(devin.gesendet()[0],/bitte beheben/)
})

test('Störungen verzögern nur den Bot. Dauerhafte Fehler nennt er im Gespräch',async t=>{
  const u=await umgebung(t),{kim,devin}=u
  // Devin hat die Sitzung angelegt, die Antwort ging verloren.
  devin.stoerungen.push({method:'POST'})
  await u.schreiben(kim,['Lea','Max'],'@mitgebaut los')
  await u.runden(1)
  let [s]=await u.vorgaenge()
  assert.equal(s.versuche,1)
  assert.ok(s.naechste>Date.now())
  assert.deepEqual(await u.antworten(kim),[])
  await u.schreiben(kim,['Lea','Max'],'Das Gespräch geht weiter')
  await u.runden(1)
  assert.equal(devin.sitzungen.size,1)
  assert.match(devin.gesendet().at(-1),/Kim:\nDas Gespräch geht weiter/)
  devin.stoerungen.push({method:'GET',vorher:true,status:429,kopf:{'Retry-After':'120'}})
  await u.runden(1)
  ;[s]=await u.vorgaenge()
  assert.ok(s.naechste-Date.now()>100000,'Retry-After gilt')
  await u.faellig()
  devin.stoerungen.push(...Array.from({length:10},()=>({method:'GET',vorher:true,status:503})))
  for (let i=0;i<12;i++) { await u.runden(1); await u.faellig() }
  ;[s]=await u.vorgaenge()
  assert.deepEqual([s.status,s.aktiv],['fehler',false])
  assert.match((await u.antworten(kim)).at(-1),/nicht erreichbar/)
  devin.stoerungen.length=0
  devin.stoerungen.push({method:'POST',vorher:true,status:403})
  await u.schreiben(kim,['Lea','Max'],'@mitgebaut noch einmal')
  await u.runden(1)
  assert.match((await u.antworten(kim)).at(-1),/Zugang abgelehnt/)
})

test('Eine beendete Sitzung wird beim nächsten Auftrag mit dem ganzen Verlauf ersetzt',async t=>{
  const u=await umgebung(t),{kim,devin}=u
  await u.schreiben(kim,['Lea','Max'],'@mitgebaut Erstens')
  await u.runden(1)
  devin.antworten('Pause',{detail:'finished'})
  await u.runden(4)
  devin.letzte().status='exit'
  await u.schreiben(kim,['Lea','Max'],'Zweitens')
  await u.runden(3)
  assert.equal(devin.sitzungen.size,2)
  assert.match(devin.letzte().prompt,/Erstens[^]*mitgebaut \(Bot\):\nPause[^]*Zweitens/)
  assert.deepEqual((await u.vorgaenge()).map(s=>s.aktiv),[false,true])
  devin.antworten('Letzte Worte',{status:'error'})
  await u.runden(2)
  const texte=await u.antworten(kim)
  assert.equal(texte.at(-2),'Letzte Worte')
  assert.match(texte.at(-1),/mit einem Fehler beendet/)
  await u.schreiben(kim,['Lea','Max'],'Ohne Erwähnung bleibt es ruhig')
  await u.runden(1)
  assert.equal(devin.sitzungen.size,2)
})

test('Lange Verläufe kommen vollständig und in Reihenfolge an',async t=>{
  const u=await umgebung(t,{optionen:{grenze:12000}}),{kim,max,devin}=u
  for (let i=0;i<6;i++) await u.schreiben(i%2?kim:max,i%2?['Lea','Max']:['Kim','Lea'],'Teil'+i+' '+String(i).repeat(5000))
  await u.schreiben(kim,['Lea','Max'],'@mitgebaut fass zusammen')
  await u.runden(1)
  const texte=devin.gesendet()
  assert.ok(texte.length>1 && texte.every(x=>x.length<=12000))
  assert.match(texte[0],/Auftrag von Kim:\n@mitgebaut fass zusammen/)
  const alles=texte.join('')
  // Ein Text kann auf zwei Pakete verteilt sein. Zusammengesetzt fehlt nichts.
  const verlauf=alles.replaceAll('Neue Nachrichten aus dem Gespräch:\n\n','')
  for (let i=0;i<6;i++) assert.ok(verlauf.includes('Teil'+i+' '+String(i).repeat(5000)),'Teil '+i)
  assert.equal(devin.sitzungen.size,1)
})

test('stopp beendet das Mitlesen und hält die Sitzung bei Devin an',async t=>{
  const u=await umgebung(t),{kim,max,bot,devin}=u
  await u.schreiben(kim,['Lea','Max'],'@mitgebaut los')
  await u.runden(1)
  await u.schreiben(max,['Kim','Lea'],`[@mitgebaut](/os/mitglieder/${bot.id}) stopp`)
  await u.runden(2)
  assert.ok(devin.letzte().archiviert)
  const anzahl=devin.gesendet().length
  await u.schreiben(kim,['Lea','Max'],'Das bleibt unter uns')
  await u.runden(2)
  assert.equal(devin.gesendet().length,anzahl)
  assert.match((await u.antworten(kim)).at(-1),/lese hier nicht mehr mit/)
})

test('Ohne Schlüssel bleibt der Bot ausgeschaltet und sagt es',async t=>{
  const u=await umgebung(t,{env:{}}),{kim,devin}=u
  await u.schreiben(kim,['Lea','Max'],'@mitgebaut los')
  await u.runden(1)
  assert.equal(devin.anfragen.length,0)
  const texte=await u.antworten(kim)
  assert.equal(texte.length,1)
  assert.match(texte[0],/noch nicht eingerichtet.*nichts an Devin/)
  assert.deepEqual((await (await kim.b('/api/stand')).json()).profil.botsBereit,[])
})

test('Nur Beteiligte beauftragen den Bot. Gefälschte Antworten bleiben außen vor',async t=>{
  const u=await umgebung(t),{kim,max,lea,devin}=u
  const verboten=(p,wert)=>assert.rejects(speichern(u.pool,p.profil,{aenderungen:[{bereich:'nachrichten',fassung:0,wert}],bilder:[]},u.speicher,u.versand),{status:403})
  const m=mehr=>({id:randomUUID(),von:'Lea',an:'Max',inhalt:'@mitgebaut los',zeit:Date.now(),gelesen:[],...mehr})
  await verboten(lea,m({von:'Kim'}))
  await verboten(lea,m({von:'mitgebaut'}))
  await verboten(lea,m({bot:'gast'}))
  assert.equal((await u.vorgaenge()).length,0)

  // Bots übernehmen keine Teams oder Aufgaben und stehen in keinem Hinweis.
  await assert.rejects(speichern(u.pool,kim.profil,{aenderungen:[{bereich:'teams',fassung:0,wert:{id:randomUUID(),name:'Runde',mitglieder:['Kim','mitgebaut']}}],bilder:[]},u.speicher,u.versand),{status:400})
  // Wird eine beteiligte Person gesperrt, endet auch das Mitlesen.
  await u.schreiben(kim,['Lea','Max'],'@mitgebaut los')
  await u.runden(1)
  await u.pool.query('UPDATE mitte.konto SET aktiv=false WHERE id=$1',[max.id])
  devin.antworten('Zu spät')
  await u.runden(2)
  assert.ok(!(await u.antworten(kim)).includes('Zu spät'))
  assert.equal((await u.vorgaenge())[0].aktiv,false)
  assert.ok(devin.letzte().archiviert)
})

test('Zu viele neue Aufträge begrenzt der Bot, ohne die Nachricht zu verlieren',async t=>{
  const u=await umgebung(t),{kim}=u
  await u.pool.query(`INSERT INTO mitte.bot_sitzung(id,bot,kreis,ausgeloest,ausloeser,aktiv,naechste)
    SELECT gen_random_uuid(),$1,ARRAY[$2::int,$3,$1],$2,gen_random_uuid(),false,NULL FROM generate_series(1,10)`,[u.bot.id,kim.id,u.max.id])
  await u.schreiben(kim,['Lea','Max'],'@mitgebaut los')
  assert.match((await u.antworten(kim))[0],/später noch einmal/)
  assert.equal((await u.vorgaenge()).length,10)
  assert.equal((await u.nachrichten(kim)).length,2)
})

test('Bots können sich auf keinem Weg anmelden',async t=>{
  const u=await umgebung(t),{bot}=u,b=u.browser()
  assert.ok(!bot.mail.includes('@'))
  for (const [weg,felder] of [['/anmelden',{mail:bot.mail,passwort}],['/passwort',{mail:bot.mail}],['/einladung',{mail:bot.mail}]]) {
    const r=await b(weg,felder)
    assert.equal(r.status,400,weg)
    assert.equal(r.headers.getSetCookie().length,0)
  }
  // Selbst ein Fehler im Dienst könnte keine Sitzung, keinen Code und keinen Passkey anlegen.
  await assert.rejects(u.pool.query("INSERT INTO mitte.sitzung(kennung,konto,bis) VALUES('x',$1,now()+interval '1 hour')",[bot.id]),/Bots können sich nicht anmelden/)
  await assert.rejects(u.pool.query("UPDATE mitte.sitzung SET konto=$1",[bot.id]),/Bots können sich nicht anmelden/)
  await assert.rejects(u.pool.query("INSERT INTO mitte.einmal(konto,zweck,wert,bis) VALUES($1,'passwort','x',now())",[bot.id]),/Bots können sich nicht anmelden/)
  await assert.rejects(u.pool.query("UPDATE mitte.konto SET mail='bot@example.org' WHERE id=$1",[bot.id]),/konto_bot/)
  await assert.rejects(u.pool.query('UPDATE mitte.konto SET verwaltung=true WHERE id=$1',[bot.id]),/konto_bot/)
})

test('Nur die Verwaltung legt Bots an, sperrt sie und gibt sie frei',async t=>{
  const u=await umgebung(t),{kim,max,bot,devin}=u
  const neu={aktion:'bot-anlegen',name:'baumeister',adapter:'devin',beitrag:'Baut mit'}
  assert.equal((await max.b('/verwaltung',neu)).status,403)
  assert.equal((await max.b('/verwaltung',{aktion:'bot-sperren',id:bot.id})).status,403)
  assert.equal((await kim.b('/verwaltung',neu)).status,303)
  assert.equal((await kim.b('/verwaltung',neu)).status,409)
  assert.equal((await kim.b('/verwaltung',{...neu,name:'Max'})).status,409)
  assert.equal((await kim.b('/verwaltung',{...neu,name:'anderer',adapter:'constructor'})).status,400)
  assert.equal((await kim.b('/verwaltung',{aktion:'bot-sperren',id:max.id})).status,404)
  assert.equal((await kim.b('/verwaltung',{aktion:'sperren',id:bot.id})).status,404)
  const seite=await (await kim.b('/verwaltung')).text()
  assert.match(seite,/baumeister · Bot mit Devin · eingerichtet/)
  const konten=(await laden(u.pool,max.profil,null,u.versand)).daten.konten
  assert.deepEqual(konten.filter(k=>k.bot).map(k=>[k.name,k.bot]),[['mitgebaut','devin'],['baumeister','devin']])
  assert.ok(konten.filter(k=>!k.bot).every(k=>!('bot' in k)))

  await u.schreiben(kim,['Lea','Max'],'@mitgebaut los')
  await u.runden(1)
  assert.equal((await kim.b('/verwaltung',{aktion:'bot-sperren',id:bot.id})).status,303)
  await u.runden(1)
  assert.ok(devin.letzte().archiviert)
  await u.schreiben(kim,['Lea','Max'],'@mitgebaut noch da?')
  await assert.rejects(u.schreiben(kim,['Max','mitgebaut'],'Hallo'),{status:403})
  assert.equal((await u.vorgaenge()).length,1)
  // Der nächste Start legt keinen zweiten Bot an und hebt die Sperre nicht auf.
  await botsAnlegen(u.pool)
  assert.equal((await u.pool.query("SELECT 1 FROM mitte.konto WHERE bot='devin'")).rowCount,2)
  assert.equal((await kim.b('/verwaltung',{aktion:'bot-aktivieren',id:bot.id})).status,303)
  await u.schreiben(kim,['Max','mitgebaut'],'@mitgebaut Hallo')
  assert.equal((await u.vorgaenge()).length,2)
})

test('Kontolöschung entfernt die Zuordnung, die Sicherung stellt Bots ruhend wieder her',async t=>{
  const u=await umgebung(t),ziel=await pruefumgebung(t),{kim,max,lea}=u,noa=await u.person('Noa')
  await u.schreiben(kim,['Lea','Max'],'@mitgebaut los')
  await u.schreiben(kim,['Lea','Noa'],'@mitgebaut auch hier')
  await u.runden(1)
  await kontoloeschung(u.pool,u.anbieter,u.speicher).loeschen(max.profil)
  assert.deepEqual((await u.vorgaenge()).map(s=>s.kreis),[[kim.id,lea.id,noa.id]])
  assert.equal((await u.pool.query('SELECT 1 FROM mitte.bot_ereignis')).rowCount,1)
  assert.deepEqual((await u.nachrichten(kim)).find(m=>m.bot && m.an.length===3 && !m.an.includes('Noa')).an,['Kim','Ehemaliges Mitglied '+max.id,'Lea'])
  const archiv=new Map()
  assert.equal(await sichern(u.pool,u.speicher,async(name,puffer)=>archiv.set(name.split('/').slice(3).join('/'),puffer)),true)
  await wiederherstellen(ziel.pool,name=>archiv.get(name),ziel.speicher)
  const {rows:[s]}=await ziel.pool.query('SELECT aktiv,naechste,status,devin_session_id FROM mitte.bot_sitzung')
  assert.deepEqual([s.aktiv,s.naechste],[false,null])
  assert.ok(s.devin_session_id)
  assert.equal((await ziel.pool.query("SELECT 1 FROM mitte.konto WHERE bot='devin'")).rowCount,1)
})

test('Vor der Erweiterung 013 arbeitet der Dienst ohne Bots weiter',async t=>{
  const u=await pruefumgebung(t)
  await u.pool.query('DROP TABLE mitte.bot_pr,mitte.bot_ereignis,mitte.bot_sitzung; DROP FUNCTION mitte.bot_ohne_anmeldung() CASCADE; ALTER TABLE mitte.konto DROP COLUMN bot')
  const profile=[]
  for (const name of ['Kim','Max']) {
    const kennung=randomUUID()
    const {rows:[{id}]}=await u.pool.query('INSERT INTO mitte.konto(uid,mail,name,teilnahme) VALUES($1,$2,$3,$4) RETURNING id',[randomUUID(),name+'@example.org',name,beiAnmeldung({meinungen:fassung})])
    await u.pool.query("INSERT INTO mitte.sitzung(kennung,konto,bis) VALUES($1,$2,now()+interval '1 hour')",[kennung,id])
    profile.push({id,name,mail:name+'@example.org',kennung,generation:0,verwaltung:false})
  }
  await botsAnlegen(u.pool)
  const id=randomUUID()
  await speichern(u.pool,profile[0],{aenderungen:[{bereich:'nachrichten',fassung:0,wert:{id,von:'Kim',an:'Max',inhalt:'@mitgebaut',zeit:Date.now(),gelesen:[]}}],bilder:[]},u.speicher,u.versand)
  assert.equal((await laden(u.pool,profile[1],null,u.versand)).daten.nachrichten.length,1)
  assert.equal(await sichern(u.pool,u.speicher,async()=>{}),true)
  assert.equal(await botdienst(u.pool,botregister({})).pruefen(),0)
  await kontoloeschung(u.pool,u.anbieter,u.speicher).loeschen(profile[1])
})

test('Der Dienst mit eingeschränkten Datenbankrechten kann Bots vollständig bedienen',async t=>{
  const u=await umgebung(t),{kim,devin}=u
  const rechte=(await readFile(new URL('../apps/staging/zugriffsrechte.sql',import.meta.url),'utf8')).replaceAll('mitte_staging','bot_rechteprobe')
  const db=await u.pool.connect()
  try {
    await db.query('BEGIN')
    await db.query(rechte)
    await db.query('SET LOCAL ROLE bot_rechteprobe')
    // Ein Durchlauf in einer einzigen Verbindung, damit die Rolle erhalten bleibt und nichts zurückbleibt.
    const pool={query:(...w)=>db.query(...w),connect:async()=>({query:(sql,...w)=>/^(BEGIN|COMMIT)$/.test(sql)?null:db.query(sql,...w),release() {}})}
    await speichern(pool,kim.profil,{aenderungen:[{bereich:'nachrichten',fassung:0,wert:{id:randomUUID(),von:'Kim',an:['Lea','Max'],inhalt:'@mitgebaut los',zeit:Date.now(),gelesen:[]}}],bilder:[]},u.speicher,u.versand)
    const d=botdienst(pool,botregister(devin.env),{abstand:()=>0,schonfrist:0})
    assert.equal(await d.pruefen(),1)
    devin.antworten('Mit wenigen Rechten')
    await d.pruefen()
    assert.equal((await db.query("SELECT 1 FROM mitte.eintrag WHERE inhalt->>'inhalt'='Mit wenigen Rechten'")).rowCount,1)
    // Auch Merken und Gutschreiben kommen mit diesen Rechten aus.
    devin.antworten('Fertig',{pr})
    await d.pruefen()
    await karmadienst(pool,async()=>'gemergt').pruefen()
    assert.equal((await db.query('SELECT punkte FROM mitte.bot_pr')).rows[0].punkte,10)
    await db.query('DELETE FROM mitte.bot_sitzung')
  } finally {
    await db.query('ROLLBACK')
    db.release()
  }
})

test('Diskussion: Erwähnung, ganzer Verlauf, Antwort, Folgebeitrag und stopp',async t=>{
  const u=await umgebung(t),{kim,max,lea,bot,devin}=u
  const andere=await u.diskutieren(lea,'Fremdes Thema','Gehört nicht dazu')
  await u.schreiben(kim,['Lea','Max'],'Privat zwischen Kim und Max')
  const id=await u.diskutieren(kim,'Wochentag im Kalender','Er beginnt am Sonntag. ![Bild](bild:0123456789abcdef)',
    {umfrage:{optionen:['Montag','Sonntag'],mehrfach:false,ohneNamen:false,frist:null}})
  await u.kommentieren(max,id,'Bei mir auch.')
  await u.kommentieren(lea,id,'Bitte nicht weitergeben')
  await u.kommentieren(lea,id,'Verdeckter Beitrag')
  const loeschen=await u.frage(lea,id)
  loeschen.f.beitraege[1]=loeschungen.leeren(loeschen.f.beitraege[1])
  await u.fragen(lea,loeschen.f,loeschen.fassung)
  await u.pool.query(`INSERT INTO mitte.meldung(id,bereich,eintrag,nr,grund,stand,verdeckt,abdruck,original)
    VALUES($1,'fragen',$2,3,'Test','offen',true,'x','{}')`,[randomUUID(),id])
  assert.equal(await u.bots.pruefen(),0,'Ohne Erwähnung geschieht nichts')
  await u.kommentieren(max,id,`[@mitgebaut](/os/mitglieder/${bot.id}) bitte beheben`,{antwortAuf:1})
  await u.runden(1)
  const [text]=devin.gesendet()
  assert.match(text,/in einer Diskussion.*alle Mitglieder lesen/)
  assert.match(text,/Auftrag von Max:/)
  assert.match(text,/Kim:\nTitel: Wochentag im Kalender\n\nEr beginnt am Sonntag\. !\[Bild\]\(https:\/\/mitte\.de\/api\/bilder\/0123456789abcdef\)\nUmfrage mit den Antworten: Montag · Sonntag/)
  assert.match(text,/\[\d{4}-\d\d-\d\dT[^\]]+\] Max:\nBei mir auch\./)
  assert.doesNotMatch(text,/Fremdes|Gehört nicht|Privat|nicht weitergeben|Verdeckter|@example\.org/)
  const [s]=await u.vorgaenge()
  assert.deepEqual([s.diskussion,s.kreis,s.ausloeser,s.status],[id,null,'4','arbeitet'])
  assert.match((await u.botbeitraege(kim,id))[0],/neuen Beiträge in dieser Diskussion.*stopp/)

  // Alle Mitglieder sehen Stand und Link. Die andere Diskussion und private Gespräche bleiben unberührt.
  assert.deepEqual((await u.frage(lea,id)).profil.botsitzungen.map(b=>[b.diskussion,b.adresse,b.aktiv]),[[id,devin.letzte().url,true]])
  devin.antworten('Behoben: https://github.com/beispiel/kalender/pull/7',{id:'e1',detail:'waiting_for_user',pr:'https://github.com/beispiel/kalender/pull/7'})
  await u.faellig()
  await u.runden(3)
  assert.equal((await u.botbeitraege(kim,id)).filter(b=>b.startsWith('Behoben')).length,1)
  assert.deepEqual((await u.vorgaenge())[0].links,['https://github.com/beispiel/kalender/pull/7'])
  assert.equal((await u.frage(kim,andere)).f.beitraege.length,0)
  assert.equal((await u.nachrichten(kim)).length,1)

  // Jeder weitere Beitrag geht in dieselbe Sitzung, ohne die eigenen Antworten des Bots.
  await u.kommentieren(lea,id,'Gilt das auch für den Export?')
  await u.kommentieren(lea,andere,'Hier liest niemand mit')
  await u.runden(1)
  assert.equal(devin.sitzungen.size,1)
  assert.match(devin.gesendet().at(-1),/^Neue Beiträge aus der Diskussion:\n\n\[[^\]]+\] Lea:\nGilt das auch für den Export\?$/)

  // Eine Stimme und eine Korrektur beauftragen niemanden.
  const vorher=devin.gesendet().length
  const {f,fassung}=await u.frage(max,id)
  Object.assign(f.beitraege[0],{inhalt:'Bei mir auch, seit gestern.',bearbeitet:true})
  await u.fragen(max,f,fassung)
  await u.faellig()
  await u.runden(1)
  assert.equal(devin.gesendet().length,vorher)

  // Die Antwort auf „stopp“ entsteht in derselben Transaktion und bringt keine Fassung durcheinander.
  const r=await u.kommentieren(max,id,'@mitgebaut stopp')
  const danach=await u.frage(max,id)
  assert.equal(danach.fassung,r.fassungen['fragen/'+id]+1)
  assert.match(danach.f.beitraege.at(-1).inhalt,/lese hier nicht mehr mit/)
  await u.runden(1)
  assert.ok(devin.letzte().archiviert)
  await u.kommentieren(kim,id,'Unter uns weiter')
  await u.runden(1)
  assert.equal(devin.gesendet().length,vorher)
  // Eine neue Erwähnung beginnt neu und bringt den ganzen Verlauf mit.
  await u.kommentieren(kim,id,'@mitgebaut noch einmal')
  await u.runden(1)
  assert.equal(devin.sitzungen.size,2)
  assert.match(devin.gesendet().at(-1),/mitgebaut \(Bot\):\nBehoben[^]*Unter uns weiter/)
})

test('Diskussion: Schon der Startbeitrag beauftragt den Bot, der Abschluss beendet ihn',async t=>{
  const u=await umgebung(t),{kim,max,devin}=u
  const id=await u.diskutieren(kim,'@mitgebaut Suche verbessern')
  await u.runden(1)
  assert.match(devin.gesendet()[0],/Auftrag von Kim:\nTitel: @mitgebaut Suche verbessern/)
  // Nach dem Abschluss erscheint auch eine schon fertige Antwort nicht mehr.
  devin.antworten('Zu spät')
  const {f,fassung}=await u.frage(kim,id),anzahl=f.beitraege.length
  f.verlauf.push({person:'Kim',zeit:Date.now(),abgeschlossen:true})
  await u.fragen(kim,f,fassung)
  await u.faellig()
  await u.runden(2)
  assert.equal((await u.frage(kim,id)).f.beitraege.length,anzahl)
  assert.deepEqual((await u.vorgaenge()).map(s=>[s.aktiv,s.status]),[[false,'beendet']])
  assert.ok(devin.letzte().archiviert)
  // Mehrere Diskussionen haben eigene Sitzungen.
  const a=await u.diskutieren(max,'Eins','@mitgebaut a'),b=await u.diskutieren(max,'Zwei','@mitgebaut b')
  await u.runden(1)
  assert.equal(devin.sitzungen.size,3)
  assert.notEqual((await u.vorgaenge()).find(s=>s.diskussion===a).devin_session_id,(await u.vorgaenge()).find(s=>s.diskussion===b).devin_session_id)
})

test('Diskussion: Antworten des Bots erhalten Stimmen, Namen und fremde Beiträge',async t=>{
  const u=await umgebung(t),{kim,max,lea,devin}=u
  const id=await u.diskutieren(kim,'Kalender')
  await u.kommentieren(max,id,'@mitgebaut los')
  {
    const {f,fassung}=await u.frage(lea,id)
    f.zustimmung=['Lea']
    f.beitraege[0].ablehnung=['Lea']
    await u.fragen(lea,f,fassung)
  }
  await u.pool.query("UPDATE mitte.konto SET name='Maxime' WHERE id=$1",[max.id])
  await u.runden(1)
  assert.match(devin.gesendet()[0],/Auftrag von Maxime:/)
  const {f}=await u.frage(kim,id)
  assert.deepEqual([f.zustimmung,f.beitraege[0].person,f.beitraege[0].ablehnung,f.beitraege[1].person],[['Lea'],'Maxime',['Lea'],'mitgebaut'])
  // Wer noch den Stand vor der Antwort hat, überschreibt sie nicht.
  const alt=await u.frage(kim,id)
  devin.antworten('Neu',{id:'neu'})
  await u.faellig()
  await u.runden(1)
  alt.f.beitraege.push({person:'Kim',inhalt:'Gleichzeitig',zeit:Date.now(),anzahl:0,zustimmung:[]})
  await assert.rejects(u.fragen(kim,alt.f,alt.fassung),{status:409})
  assert.ok((await u.botbeitraege(kim,id)).includes('Neu'))
  // Niemand schreibt im Namen des Bots.
  await assert.rejects(u.kommentieren({...kim,name:'mitgebaut'},id,'Gefälscht'),{status:403})
  // Ein gesperrter Bot schreibt nichts mehr, seine Beiträge bleiben erkennbar.
  await u.pool.query("UPDATE mitte.konto SET aktiv=false WHERE bot='devin'")
  devin.antworten('Zu spät')
  await u.faellig()
  await u.runden(2)
  const danach=await u.frage(kim,id)
  assert.ok(!danach.f.beitraege.some(b=>b.inhalt==='Zu spät'))
  assert.deepEqual(danach.profil.botnamen,['mitgebaut'])
  assert.ok(devin.letzte().archiviert)
})

test('Diskussion: Kontolöschung beendet eigene Aufträge, die Sicherung enthält die Zuordnung',async t=>{
  const u=await umgebung(t),ziel=await pruefumgebung(t),{kim,max,devin}=u
  const a=await u.diskutieren(kim,'Von Kim','@mitgebaut los'),b=await u.diskutieren(max,'Von Max','@mitgebaut los')
  await u.runden(1)
  await kontoloeschung(u.pool,u.anbieter,u.speicher).loeschen(max.profil)
  assert.deepEqual((await u.vorgaenge()).map(s=>[s.diskussion,s.aktiv]).sort(),[[a,true],[b,false]].sort())
  await u.runden(1)
  assert.equal([...devin.sitzungen.values()].filter(s=>s.archiviert).length,1)
  const archiv=new Map()
  assert.equal(await sichern(u.pool,u.speicher,async(name,puffer)=>archiv.set(name.split('/').slice(3).join('/'),puffer)),true)
  await wiederherstellen(ziel.pool,name=>archiv.get(name),ziel.speicher)
  const {rows}=await ziel.pool.query('SELECT diskussion,aktiv,kreis FROM mitte.bot_sitzung')
  assert.deepEqual(rows.map(s=>s.diskussion).sort(),[a,b].sort())
  assert.ok(rows.every(s=>!s.aktiv && s.kreis===null))
})

// GitHub ist hier eine Liste. Jede Runde fragt alle offenen Pull Requests erneut ab.
function karmaumgebung(u) {
  const stand=new Map(),abfragen=[]
  const dienst=()=>karmadienst(u.pool,async adresse=>{
    abfragen.push(adresse)
    const wert=stand.get(adresse)??'offen'
    if (wert instanceof Error) throw wert
    return wert
  })
  const k=dienst()
  return {stand,abfragen,dienst,
    async runde(d=k) {
      await u.pool.query('UPDATE mitte.bot_pr SET naechste=now() WHERE naechste IS NOT NULL')
      return d.pruefen()
    },
    prs:async()=>(await u.pool.query('SELECT p.*,k.name FROM mitte.bot_pr p JOIN mitte.konto k ON k.id=p.konto ORDER BY adresse')).rows,
    karma:async p=>Object.fromEntries((await laden(u.pool,p.profil,null,u.versand)).daten.konten.filter(k=>k.prKarma).map(k=>[k.name,k.prKarma]))}
}

test('Karma: Ein Merge aus einer Diskussion belohnt genau einmal, wer sie begonnen hat',async t=>{
  const u=await umgebung(t),{kim,max,lea,bot,devin}=u,g=karmaumgebung(u)
  const id=await u.diskutieren(max,'Wochentag im Kalender')
  for (const p of [max,kim,lea]) {
    const {f,fassung}=await u.frage(p,id)
    f.zustimmung=[...f.zustimmung??[],p.name]
    await u.fragen(p,f,fassung)
  }
  // Kim beauftragt den Bot, die Diskussion gehört Max.
  await u.kommentieren(kim,id,'@mitgebaut bitte beheben')
  await u.runden(1)
  devin.antworten('Fertig',{detail:'finished',pr:pr+'/files'})
  await u.runden(3)
  assert.deepEqual((await g.prs()).map(p=>[p.adresse,p.name,p.stand]),[[pr,'Max','offen']])
  assert.equal(await g.runde(),1)
  assert.deepEqual(await g.karma(kim),{},'Ein offener Pull Request bringt nichts')

  g.stand.set(pr,'gemergt')
  const {version}=await laden(u.pool,kim.profil,null,u.versand)
  await u.pool.query('UPDATE mitte.bot_pr SET naechste=now()')
  await Promise.all([g.dienst().pruefen(),g.dienst().pruefen(),g.dienst().pruefen()])
  // Zwei fremde Stimmen dafür. Die eigene zählt nicht mit.
  assert.deepEqual(await g.karma(lea),{Max:{punkte:14,anzahl:1}})
  assert.ok((await laden(u.pool,kim.profil,null,u.versand)).version>version,'Geöffnete Fenster erfahren davon')
  const meldungen=async()=>(await u.botbeitraege(kim,id)).filter(b=>b.startsWith('PR gemergt'))
  assert.deepEqual(await meldungen(),[`PR gemergt: [beispiel/kalender#7](${pr})\n\n**+14 Karma** für [@Max](/os/mitglieder/${max.id}): 10 für den Merge und 4 für 2 Stimmen zur Diskussion.`])

  // Weder ein weiterer Lauf noch eine zweite Sitzung mit demselben Link schreibt noch einmal gut.
  const vorher=g.abfragen.length
  assert.equal(await g.runde(),0)
  const zweite=await u.diskutieren(lea,'Noch einmal','@mitgebaut los')
  await u.faellig()
  await u.runden(1)
  devin.antworten('Schon erledigt',{detail:'finished',pr:'https://github.com/Beispiel/Kalender/pull/7'})
  await u.runden(3)
  assert.equal(await g.runde(),0)
  assert.equal(g.abfragen.length,vorher)
  assert.deepEqual(await g.karma(lea),{Max:{punkte:14,anzahl:1}})
  assert.equal((await meldungen()).length,1)
  assert.ok(!(await u.botbeitraege(kim,zweite)).some(b=>b.startsWith('PR gemergt')))
  assert.equal((await u.pool.query("SELECT 1 FROM mitte.hinweis WHERE kontext->>'autor'=$1::text",[bot.id])).rowCount,0)
  // Mehrere Pull Requests zählen einzeln.
  devin.letzte().prs.push('https://github.com/beispiel/kalender/pull/8')
  await u.kommentieren(kim,zweite,'Bitte auch den Export')
  await u.runden(3)
  g.stand.set('https://github.com/beispiel/kalender/pull/8','gemergt')
  await g.runde()
  assert.deepEqual(await g.karma(kim),{Max:{punkte:14,anzahl:1},Lea:{punkte:10,anzahl:1}})
})

test('Karma: Viele Stimmen erhöhen den Bonus bis zum Höchstwert, auch nach dem Abschluss',async t=>{
  const u=await umgebung(t),{kim,max,devin}=u,g=karmaumgebung(u)
  const id=await u.diskutieren(max,'Beliebt','@mitgebaut los')
  await u.runden(1)
  devin.antworten('Fertig',{detail:'finished',pr})
  await u.runden(3)
  await u.pool.query("UPDATE mitte.eintrag SET inhalt=jsonb_set(inhalt,'{zustimmung}',(SELECT jsonb_agg('Person '||n) FROM generate_series(1,12) n)) WHERE id=$1",[id])
  const {f,fassung}=await u.frage(max,id),anzahl=f.beitraege.length
  f.verlauf.push({person:'Max',zeit:Date.now(),abgeschlossen:true})
  await u.fragen(max,f,fassung)
  await u.runden(1)
  g.stand.set(pr,'gemergt')
  await g.runde()
  assert.deepEqual(await g.karma(kim),{Max:{punkte:30,anzahl:1}})
  assert.equal((await g.prs())[0].stimmen,12)
  assert.equal((await u.frage(kim,id)).f.beitraege.length,anzahl,'Eine abgeschlossene Diskussion bleibt unverändert')
})

test('Karma: Im Gespräch zählt der erste Auftrag, auch nach einer abgelaufenen Sitzung',async t=>{
  const u=await umgebung(t),{kim,max,lea,devin}=u,noa=await u.person('Noa'),g=karmaumgebung(u)
  await u.schreiben(lea,['Kim','Max'],'Der Kalender ist falsch')
  await u.schreiben(max,['Kim','Lea'],'@mitgebaut bitte beheben')
  await u.runden(1)
  devin.antworten('Welcher Tag?',{detail:'finished'})
  await u.runden(3)
  devin.letzte().status='exit'
  await u.schreiben(kim,['Lea','Max'],'@mitgebaut Montag')
  await u.runden(3)
  assert.equal(devin.sitzungen.size,2)
  const [,s]=await u.vorgaenge()
  assert.deepEqual([s.ausgeloest,s.auftraggeber],[kim.id,max.id])
  devin.antworten('Fertig',{pr})
  await u.faellig()
  await u.runden(1)
  // Der Merge kommt erst nach „stopp“.
  await u.schreiben(kim,['Lea','Max'],'@mitgebaut stopp')
  await u.runden(1)
  g.stand.set(pr,'gemergt')
  await g.runde()
  assert.equal((await u.antworten(lea)).at(-1),`PR gemergt: [beispiel/kalender#7](${pr})\n\n**+10 Karma** für [@Max](/os/mitglieder/${max.id}).`)
  // Alle sehen die Summe, aber nur Beteiligte den Pull Request aus dem privaten Gespräch.
  assert.deepEqual(await g.karma(noa),{Max:{punkte:10,anzahl:1}})
  assert.ok(!JSON.stringify(await laden(u.pool,noa.profil,null,u.versand)).includes(pr))
})

test('Karma: Ohne Merge, für Bots und für gesperrte Konten gibt es nichts',async t=>{
  const u=await umgebung(t),{kim,max,lea,bot,devin}=u,g=karmaumgebung(u)
  const a=await u.diskutieren(max,'Eins','@mitgebaut los')
  await u.runden(1)
  devin.antworten('Fertig',{detail:'finished',pr})
  await u.runden(3)
  g.stand.set(pr,'geschlossen')
  await g.runde()
  assert.deepEqual((await g.prs()).map(p=>[p.stand,p.punkte]),[['geschlossen',0]])
  assert.ok((await g.prs())[0].naechste>Date.now(),'Er kann wieder geöffnet werden')
  // Ein Fehler gilt nie als Merge und verdrängt den letzten Stand nicht.
  g.stand.set(pr,new GithubFehler(404))
  await g.runde()
  assert.deepEqual((await g.prs()).map(p=>[p.stand,p.punkte]),[['geschlossen',0]])
  assert.ok((await g.prs())[0].naechste-Date.now()>50*60000)
  assert.deepEqual(await g.karma(kim),{})
  // Bei erschöpftem Kontingent ruhen alle Abfragen.
  g.stand.set(pr,new GithubFehler(429,600))
  await g.runde()
  const vorher=g.abfragen.length
  assert.equal(await g.runde(),0)
  assert.equal(g.abfragen.length,vorher)
  await u.pool.query('UPDATE mitte.konto SET aktiv=false WHERE id=$1',[max.id])
  g.stand.set(pr,'gemergt')
  await g.runde(g.dienst())
  assert.deepEqual((await g.prs()).map(p=>[p.stand,p.punkte,p.naechste]),[['gemergt',0,null]])
  assert.ok(!(await u.botbeitraege(kim,a)).some(b=>b.startsWith('PR gemergt')))

  // Selbst wenn eine Diskussion einem Bot gehört, erhält er kein Karma.
  const b=await u.diskutieren(lea,'Zwei','@mitgebaut los')
  await u.pool.query('UPDATE mitte.eintrag SET autor=$2 WHERE id=$1',[b,bot.id])
  await u.runden(1)
  devin.antworten('Fertig',{pr:'https://github.com/beispiel/kalender/pull/8'})
  await u.runden(2)
  assert.equal((await g.prs()).length,1)
  // Nach 90 Tagen ohne Merge endet die Suche.
  await u.pool.query("UPDATE mitte.bot_pr SET stand='offen',punkte=0,gemergt_am=NULL,naechste=now(),angelegt=now()-interval '91 days'")
  g.stand.set(pr,'offen')
  await g.runde(g.dienst())
  assert.equal((await g.prs())[0].naechste,null)
})

test('Karma: Kontolöschung und Sicherung',async t=>{
  const u=await umgebung(t),ziel=await pruefumgebung(t),{kim,max,lea,devin}=u,g=karmaumgebung(u)
  const nr=n=>'https://github.com/beispiel/kalender/pull/'+n
  for (const [p,n] of [[max,1],[lea,2],[max,3],[lea,4]]) {
    if (n<3) await u.diskutieren(p,'Thema '+n,'@mitgebaut los')
    else await u.schreiben(p,n===3?['Kim','Lea']:['Kim','Max',(await u.person('Noa')).name],'@mitgebaut los')
    await u.runden(1)
    devin.antworten('Fertig',{pr:nr(n)})
    await u.runden(2)
  }
  g.stand.set(nr(1),'gemergt')
  await g.runde()
  assert.deepEqual((await g.prs()).map(p=>[p.name,p.stand]),[['Max','gemergt'],['Lea','offen'],['Max','offen'],['Lea','offen']])
  await kontoloeschung(u.pool,u.anbieter,u.speicher).loeschen(max.profil)
  assert.deepEqual((await g.prs()).map(p=>[p.adresse,p.stand]),[[nr(1),'gemergt'],[nr(2),'offen']])
  assert.deepEqual(await g.karma(kim),{})
  assert.doesNotMatch(JSON.stringify((await laden(u.pool,kim.profil,null,u.versand)).daten.fragen),/@Max/)
  g.stand.set(nr(2),'gemergt')
  await g.runde()
  const archiv=new Map()
  assert.equal(await sichern(u.pool,u.speicher,async(name,puffer)=>archiv.set(name.split('/').slice(3).join('/'),puffer)),true)
  await wiederherstellen(ziel.pool,name=>archiv.get(name),ziel.speicher)
  const {rows}=await ziel.pool.query('SELECT adresse,punkte,naechste FROM mitte.bot_pr ORDER BY adresse')
  assert.deepEqual(rows,[{adresse:nr(1),punkte:10,naechste:null},{adresse:nr(2),punkte:10,naechste:null}])
})

test('Mit Erweiterung 013, aber ohne 014 arbeiten Bots ohne Karma weiter',async t=>{
  const u=await umgebung(t),{kim,max,devin}=u
  await u.pool.query('DROP TABLE mitte.bot_pr; ALTER TABLE mitte.bot_sitzung DROP COLUMN auftraggeber')
  await u.schreiben(max,['Kim','Lea'],'@mitgebaut los')
  await u.runden(1)
  devin.antworten('Fertig',{detail:'finished',pr})
  await u.runden(3)
  devin.letzte().status='exit'
  await u.schreiben(max,['Kim','Lea'],'Weiter')
  await u.runden(2)
  assert.equal(devin.sitzungen.size,2)
  assert.ok((await u.antworten(kim)).includes('Fertig'))
  assert.equal(await karmadienst(u.pool,()=>assert.fail('Keine Abfrage')).pruefen(),0)
  assert.equal(await sichern(u.pool,u.speicher,async()=>{}),true)
  await kontoloeschung(u.pool,u.anbieter,u.speicher).loeschen(max.profil)
})
