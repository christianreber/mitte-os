import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {BotFehler,devinAdapter,devinUmgebung,standV1,standV3} from '../apps/api/devin.mjs'
import {einleitung,fortsetzung,paket,verlinkt} from '../apps/api/botverlauf.mjs'
import {erwaehnteKonten} from '../apps/api/benachrichtigungen.mjs'
import {abfrageabstand,wiederholung} from '../apps/staging/botdienst.mjs'
import nachrichtenregeln from '../apps/web/lesestand.js'
import {gespraeche} from '../apps/mcp/darstellung.mjs'
import {devinNachbau} from './devin-nachbau.mjs'

const auftrag={kennung:'abc',titel:'Test',text:'Hallo'}

test('v3 verwendet die Organisation aus der Umgebung und liest nur neue Antworten von Devin',async t=>{
  const d=await devinNachbau(t),a=devinAdapter(d.env)
  assert.equal(a.isConfigured(),true)
  const {id,url}=await a.onMention(auftrag)
  assert.match(url,/^https:/)
  d.letzte().seite=2
  for (const text of ['Eins','Zwei','Drei']) d.antworten(text)
  d.letzte().prs.push('https://github.com/beispiel/projekt/pull/1','javascript:alert(1)')
  const r=await a.abfragen({sitzung:id})
  assert.deepEqual(r.antworten.map(m=>m.text),['Eins','Zwei','Drei'])
  assert.deepEqual(r.links,['https://github.com/beispiel/projekt/pull/1'])
  assert.equal(r.status,'arbeitet')
  assert.deepEqual((await a.abfragen({sitzung:id,lesezeichen:r.lesezeichen})).antworten,[])
  await a.onThreadMessage({sitzung:id,text:'Weiter'})
  assert.equal(d.anfragen.at(-1).pfad,'/v3/organizations/org-test/sessions/devin-'+id+'/messages')
  assert.ok(!d.anfragen.some(x=>x.pfad==='/v3/self'))
  await a.archivieren(id)
  assert.ok(d.letzte().archiviert && !d.letzte().beendet)
  await a.beenden(id)
  assert.ok(d.letzte().beendet)
})

test('Ohne DEVIN_ORG_ID nennt /v3/self die Organisation, einmal und nach einer Störung erneut',async t=>{
  const d=await devinNachbau(t),{DEVIN_ORG_ID,...env}=d.env,a=devinAdapter(env)
  d.stoerungen.push({method:'GET',pfad:/self$/,vorher:true,status:503})
  await assert.rejects(a.onMention(auftrag),{art:'nicht erreichbar'})
  await a.onMention(auftrag)
  await a.onMention(auftrag)
  assert.equal(d.anfragen.filter(x=>x.pfad==='/v3/self').length,2)
  const ohne=devinAdapter(env,{abruf:async()=>Response.json({principal_type:'service_user',org_id:null})})
  await assert.rejects(ohne.onMention(auftrag),{art:'Zugang abgelehnt'})
})

test('v1 bleibt für ältere Schlüssel ohne Organisation nutzbar',async t=>{
  const d=await devinNachbau(t,{schluessel:'apk_test'}),a=devinAdapter(d.env)
  const {id}=await a.onMention(auftrag)
  assert.equal(d.anfragen[0].pfad,'/v1/sessions')
  assert.equal(d.anfragen[0].daten.idempotent,true)
  d.antworten('Fertig',{status:'finished',pr:'https://github.com/beispiel/projekt/pull/2'})
  const r=await a.abfragen({sitzung:id})
  assert.deepEqual([r.status,r.ruht,r.antworten.length,r.links.length],['fertig',true,1,1])
  await a.onThreadMessage({sitzung:id,text:'Weiter'})
  assert.equal(d.anfragen.at(-1).pfad,'/v1/sessions/'+id+'/message')
})

test('Nach einer verlorenen Antwort entsteht keine zweite Sitzung',async t=>{
  const d=await devinNachbau(t),a=devinAdapter(d.env)
  d.stoerungen.push({method:'POST'})
  await assert.rejects(a.onMention(auftrag),{art:'nicht erreichbar',status:0})
  const s=await a.wiederfinden(auftrag.kennung)
  assert.equal(d.sitzungen.size,1)
  assert.equal(s.id,d.letzte().id)
  assert.equal(await a.wiederfinden('unbekannt'),null)
})

test('Fehler nennen weder Schlüssel noch Antworttext und unterscheiden die Ursache',async t=>{
  const d=await devinNachbau(t),a=devinAdapter(d.env)
  for (const [status,art] of [[429,'nicht erreichbar'],[500,'nicht erreichbar'],[401,'Zugang abgelehnt'],[403,'Zugang abgelehnt'],[422,'Anfrage abgelehnt']]) {
    d.stoerungen.push({method:'POST',vorher:true,status,kopf:{'Retry-After':'90'}})
    await assert.rejects(a.onMention(auftrag),e=>{
      assert.ok(e instanceof BotFehler)
      assert.deepEqual([e.art,e.status],[art,status])
      assert.equal(e.warten,art==='nicht erreichbar'?90:undefined)
      assert.ok(!JSON.stringify({...e,m:e.message,s:e.stack}).includes(d.env.DEVIN_API_KEY))
      return true
    })
  }
  const langsam=devinAdapter(d.env,{frist:20,abruf:(_,{signal})=>new Promise((_,ab)=>signal.addEventListener('abort',()=>ab(signal.reason)))})
  // Hält den Prozess offen, bis die Frist greift.
  const halten=setTimeout(()=>{},1000)
  await assert.rejects(langsam.onMention(auftrag),{art:'nicht erreichbar'})
  clearTimeout(halten)
})

test('Zugänge kommen aus der Umgebung oder der ignorierten Datei, der Schlüssel nur über https',async t=>{
  const ordner=await mkdtemp(join(tmpdir(),'mitte-devin-'))
  t.after(()=>rm(ordner,{recursive:true}))
  const datei=join(ordner,'.env.local')
  assert.equal(devinAdapter(devinUmgebung({},datei)).grund,'DEVIN_API_KEY fehlt.')
  await writeFile(datei,'DEVIN_API_KEY=cog_datei\nDEVIN_ORG_ID=org-datei\nANDERES=geheim\n')
  assert.deepEqual(devinUmgebung({DEVIN_ORG_ID:'org-umgebung'},datei),{DEVIN_API_KEY:'cog_datei',DEVIN_ORG_ID:'org-umgebung',DEVIN_API_BASE_URL:undefined})
  assert.equal(devinAdapter({DEVIN_API_KEY:'cog_x'}).isConfigured(),true)
  assert.match(devinAdapter({DEVIN_API_KEY:'cog_x',DEVIN_API_BASE_URL:'http://example.org'}).grund,/https/)
})

test('Jeder Zustand von Devin führt zu Weiterfragen, Ruhe oder Ende',()=>{
  const v3=(status,status_detail)=>standV3({status,status_detail})
  for (const s of ['new','claimed','running','resuming']) assert.deepEqual(v3(s),{status:'arbeitet'})
  assert.deepEqual(v3('running','waiting_for_user'),{status:'rueckfrage',ruht:true})
  assert.deepEqual(v3('running','finished'),{status:'fertig',ruht:true})
  assert.deepEqual(v3('suspended','inactivity'),{status:'pausiert',ruht:true})
  assert.equal(v3('suspended','out_of_credits').grund,'kontingent')
  assert.deepEqual(v3('exit'),{status:'beendet',ende:true})
  assert.deepEqual(v3('error'),{status:'fehler',ende:true})
  assert.deepEqual([standV1('working'),standV1('blocked'),standV1('expired')].map(s=>s.status),['arbeitet','rueckfrage','beendet'])
  assert.deepEqual([0,5*60000,60*60000].map(abfrageabstand),[5,15,60])
  assert.deepEqual([1,2,3,20].map(n=>wiederholung(n)),[5,10,20,300])
  assert.equal(wiederholung(1,120),120)
})

test('Der Verlauf nennt Namen, Zeiten und Anhänge und lässt bei langen Texten nichts aus',()=>{
  const ursprung='https://mitte.de',zeit=Date.UTC(2026,0,2,3,4)
  assert.equal(verlinkt('![Plan](bild:0123456789abcdef) [@Kim](/os/mitglieder/1)',ursprung),
    '![Plan](https://mitte.de/api/bilder/0123456789abcdef) [@Kim](https://mitte.de/os/mitglieder/1)')
  const nachrichten=[{erstellt:1,zeit,name:'Kim',inhalt:'Kurz'},{erstellt:2,zeit,name:'Max',inhalt:'😀'.repeat(900)},{erstellt:3,zeit,name:'Kim',inhalt:'@mitgebaut los'}]
  const kopf=einleitung({bot:'mitgebaut',beteiligte:['Kim','Max'],auftrag:nachrichten[2],ursprung})
  assert.match(kopf,/privaten Gespräch/)
  const offen=einleitung({bot:'mitgebaut',beteiligte:['Kim'],auftrag:nachrichten[2],ursprung,diskussion:true})
  assert.match(offen,/Diskussion in MITTE OS.*alle Mitglieder/)
  assert.doesNotMatch(offen,/privat/)
  let teil=0,bis=0,text='',erster=true
  for (let i=0;i<20;i++) {
    const p=paket({kopf:erster?kopf:fortsetzung,nachrichten:nachrichten.filter(m=>m.erstellt>bis),teil,ursprung,grenze:kopf.length+300})
    assert.ok(p.text.length<=kopf.length+300)
    assert.ok(p.text.isWellFormed())
    text+=p.text.slice(erster?0:fortsetzung.length)
    ;[teil,bis,erster]=[p.teil,p.bis||bis,false]
    if (p.fertig) break
  }
  assert.equal(bis,3)
  assert.ok(text.startsWith('Du antwortest als „mitgebaut“'))
  assert.match(text,/Auftrag von Kim:\n@mitgebaut los/)
  assert.match(text,/\[2026-01-02T03:04:00\.000Z\] Kim:\nKurz/)
  assert.equal(text.match(/😀/gu).length,900)
})

test('Nur echte Erwähnungen zählen',()=>{
  const konten=[{konto:1,name:'Kim'},{konto:9,name:'mitgebaut',bot:'devin'}]
  const bot=text=>erwaehnteKonten(text,konten).has(9)
  for (const text of ['@mitgebaut bitte','Hallo [@mitgebaut](/os/mitglieder/9)!','@Mitgebaut, los']) assert.ok(bot(text),text)
  for (const text of ['mitgebaut','post@mitgebaut.de','`@mitgebaut`','> @mitgebaut','@mitgebauter']) assert.ok(!bot(text),text)
})

test('Gastantworten bleiben im Gespräch der Beteiligten und haben dort einen eigenen Lesestand',()=>{
  const m=(id,von,an,mehr)=>({id,von,an,zeit:1,inhalt:'x',gelesen:[],...mehr})
  const nachrichten=[m('a','Kim','Max'),m('b','mitgebaut',['Kim','Max'],{bot:'gast'}),m('c','mitgebaut',['Kim','Max'],{bot:'gast'}),
    m('d','Kim',['Max','Lea']),m('e','mitgebaut',['Kim','Lea','Max'],{bot:'gast'}),m('f','mitgebaut','Kim',{bot:'mitglied'})]
  const konto={id:2,name:'Max',persoenlich:{gruppen:{b:1}}}
  const raeume=nachrichtenregeln.gespraeche(konto,nachrichten,['Kim','Max','Lea','mitgebaut']).filter(g=>g.verlauf.length)
  assert.deepEqual(raeume.map(g=>[g.an.join(),g.verlauf.map(x=>x.id).join(''),g.neu.map(x=>x.id).join('')]),[['Kim','abc','ac'],['Kim,Lea','de','de']])
  const uebersicht=gespraeche({ich:'Max',profil:konto,daten:{nachrichten}},'https://mitte.de')
  assert.deepEqual(uebersicht.map(g=>[[g.mit].flat().join(),g.nachrichten,g.ungelesen]),[['Kim',3,2],['Kim,Lea',2,2]])
})
