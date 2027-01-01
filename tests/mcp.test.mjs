import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { execFileSync } from 'node:child_process'
import { readFile, stat, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { localService } from '../apps/api/service.mjs'
import { signOut, signIn } from '../apps/mcp/sign-in.mjs'
import { library } from '../apps/mcp/library.mjs'
import { conversations } from '../apps/mcp/presentation.mjs'
import { store, address, runtime } from '../apps/mcp/session.mjs'
import { connection } from '../apps/mcp/connection.mjs'
import { workspace } from './workspace.mjs'
import { imagePath as path, mcp, folder } from './mcp-connection.mjs'
import { registration } from './profile.mjs'

function windowsPermissions(file,check) {
  const powershell=join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
  execFileSync(powershell,['-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop'\n"+check],
    {env:{...process.env,MITTE_TEST_DATEI:file},windowsHide:true})
}

async function privateFile(file) {
  if (process.platform!=='win32') return assert.equal((await stat(file)).mode&0o777,0o600)
  // Windows does not show Unix group permissions. Check the actual access list.
  windowsPermissions(file,`
    $acl=[System.IO.File]::GetAccessControl($env:MITTE_TEST_DATEI)
    $regeln=$acl.GetAccessRules($true,$true,[System.Security.Principal.SecurityIdentifier])
    if (!$acl.AreAccessRulesProtected -or $regeln.Count -ne 1 -or
        $regeln[0].IdentityReference -ne [System.Security.Principal.WindowsIdentity]::GetCurrent().User -or
        $regeln[0].AccessControlType -ne 'Allow') { throw 'Sitzungsdatei nicht privat' }
  `)
}

async function launch(t,fill=true) {
  const service=localService(':memory:',process.env.MITTE_WEBSITE)
  service.listen(0,'127.0.0.1')
  await once(service,'listening')
  t.after(()=>new Promise(resolve=>service.close(resolve)))
  const place='http://127.0.0.1:'+service.address().port, account={mail:'kim@example.invalid',name:'Kim Beispiel',passwort:randomUUID()}
  const reply=await fetch(place+'/registrieren',{method:'POST',headers:{origin:place},body:registration(account),redirect:'manual'})
  assert.equal(reply.status,303)
  const cookie=reply.headers.get('set-cookie').split(';')[0]
  const state=async()=>(await fetch(place+'/api/stand',{headers:{cookie}})).json()
  const write=async(data,version,images=[])=>fetch(place+'/api/stand',{method:'PUT',headers:{origin:place,cookie,'X-Mitte-Profil':'1','Content-Type':'application/json'},body:JSON.stringify({daten: data,version,bilder: images})})
  if (fill) {
    const {daten: data}=workspace()
    Object.assign(data.konten.find(k=>k.konto===1),(await state()).mitglieder[0])
    assert.equal((await write(data,0)).status,200)
  }
  const configuration=await folder(t), session=store(place,{XDG_CONFIG_HOME:configuration})
  const replies=[account.mail,account.passwort]
  return {ort: place,konto: account,konfiguration: configuration,sitzung: session,stand: state,schreiben: write,anmelden:()=>signIn(place,session,async()=>replies.shift())}
}

test('The session is only sent to secure addresses and stays unreadable to others',async t=>{
  assert.equal(address(),'https://mitte.de')
  assert.equal(address('http://127.0.0.1:4322/os/'),'http://127.0.0.1:4322')
  for (const wrong of ['http://mitte.de','http://127.0.0.1.example.org','ftp://mitte.de','mitte.de']) assert.throws(()=>address(wrong),/https/)
  const configuration=await folder(t), a=store('https://mitte.de',{XDG_CONFIG_HOME:configuration})
  a.schreiben({keks:'x=y',bis:Date.now()+runtime})
  await privateFile(a.datei)
  assert.equal(a.lesen().keks,'x=y')
  // Even without inheritable rules in the test folder, no additional accounts may be
  // added.
  if (process.platform==='win32') windowsPermissions(join(configuration,'mitte-os'),`
    $konto=[System.Security.Principal.WindowsIdentity]::GetCurrent().User
    $acl=[System.Security.AccessControl.DirectorySecurity]::new()
    $acl.SetAccessRuleProtection($true,$false)
    $acl.AddAccessRule([System.Security.AccessControl.FileSystemAccessRule]::new($konto,'FullControl','Allow'))
    [System.IO.Directory]::SetAccessControl($env:MITTE_TEST_DATEI,$acl)
  `)
  a.schreiben({keks:'x=y',bis:Date.now()-1})
  await privateFile(a.datei)
  assert.equal(a.lesen(),null)
})

test('The MCP server detects sign-in and sign-out without a restart',async t=>{
  const u=await launch(t), {call,fails,client}=await mcp(t,u.ort,u.konfiguration,{MITTE_SCHREIBEN:'1'})
  assert.match(client.getInstructions(),/Menschen entscheiden/)
  await fails('ueberblick',{},/start\.mjs" anmelden http:\/\/127/)
  await assert.rejects(signIn(u.ort,u.sitzung,async()=>'falsch@example.invalid'))
  assert.equal(u.sitzung.lesen(),null)
  await u.anmelden()
  assert.doesNotMatch(await readFile(u.sitzung.datei,'utf8'),new RegExp(u.konto.passwort))
  const {ich: me}=await call('ueberblick')
  assert.equal(me.name,'Kim Beispiel')
  assert.equal(await signOut(u.ort,u.sitzung),true)
  await fails('ueberblick',{},/anmelden/)
})

test('Usage extends the session at most once every half hour',async t=>{
  const u=await launch(t), {call}=await mcp(t,u.ort,u.konfiguration,{MITTE_SCHREIBEN:'1'}), minute=60000
  await u.anmelden()
  const {keks: cookie,bis: until}=u.sitzung.lesen()
  assert.ok(Math.abs(until-Date.now()-runtime)<minute)
  await call('ueberblick')
  assert.equal(u.sitzung.lesen().bis,until)
  u.sitzung.schreiben({keks: cookie,bis:until-31*minute})
  await call('ueberblick')
  assert.ok(u.sitzung.lesen().bis>=until)
  assert.equal(u.sitzung.lesen().keks,cookie)
})

test('If renewal fails, the request is still completed',async t=>{
  const state={daten:{konten:[]},profil:{id:1,name:'Kim'},version:1,fassungen:{}}
  let cookie='a=1', written=0, status=503, during=()=>{}
  const service=createServer((request,reply)=>{
    if (request.method==='PUT') {
      during()
      return reply.writeHead(status).end()
    }
    reply.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(state))
  }).listen(0,'127.0.0.1')
  await once(service,'listening')
  t.after(()=>new Promise(resolve=>service.close(resolve)))
  const storage={lesen:()=>cookie && {keks: cookie,bis:Date.now()+3600000},schreiben:()=>{ written++ }}, place='http://127.0.0.1:'+service.address().port
  assert.equal((await connection(place,storage).lesen()).ich,'Kim')
  assert.equal(written,0)
  // A sign-out during renewal stays in effect.
  status=204
  during=()=>{ cookie=null }
  await connection(place,storage).lesen()
  assert.equal(written,0)
})

test('Read-only offers no write tools',async t=>{
  const configuration=await folder(t), {client}=await mcp(t,'http://127.0.0.1:9',configuration)
  const {tools}=await client.listTools(), {tools:all}=await (await mcp(t,'http://127.0.0.1:9',configuration,{MITTE_SCHREIBEN:'1'})).client.listTools()
  assert.ok(tools.length>8 && all.length>tools.length+20)
  assert.ok(tools.every(w=>w.annotations.readOnlyHint))
  assert.ok(!tools.find(w=>w.name==='medium_lesen').inputSchema.properties.ziel)
  for (const env of [{MITTE_SCHREIBEN:'ja'},{MITTE_SCHREIBEN:'1',MITTE_NUR_LESEN:'1'}]) {
    const secure=await mcp(t,'http://127.0.0.1:9',configuration,env)
    assert.deepEqual((await secure.client.listTools()).tools.map(w=>w.name),tools.map(w=>w.name))
  }
  for (const w of all) {
    assert.match(w.name,/^[a-z_]{1,64}$/)
    assert.ok(w.title && w.description,w.name)
    assert.equal(typeof w.annotations.readOnlyHint,'boolean',w.name)
  }
})

test('Every local MCP tool has an entry in the public guide',async t=>{
  const configuration=await folder(t)
  const {client}=await mcp(t,'http://127.0.0.1:9',configuration,{
    MITTE_SCHREIBEN:'1',MITTE_RELEASES:'1',MITTE_UMFRAGEN:'1',MITTE_PRIVATE_UMFRAGEN:'1',MITTE_BEWERBUNGEN:'1'
  })
  const text=await readFile(new URL('../apps/mcp/README.md',import.meta.url),'utf8')
  const table=text.split(/^## Local tools\r?$/m)[1]?.split(/^## /m)[0]
  assert.ok(table,'The guide needs a local tool table')
  const names=[...table.matchAll(/`([a-z_]+)`/g)].map(t=>t[1])
  assert.deepEqual(names.sort(),(await client.listTools()).tools.map(w=>w.name).sort())
})

test('All areas can be found, filtered and read',async t=>{
  const u=await launch(t)
  await u.anmelden()
  const {call,fails}=await mcp(t,u.ort,u.konfiguration,{MITTE_SCHREIBEN:'1'})
  for (const area of ['aufgaben','projekte','diskussionen','artikel','teams','mitglieder']) {
    const {gesamt: total,eintraege: entries}=await call('auflisten',{bereich: area,anzahl:2})
    assert.ok(total>0,area)
    const e=await call('lesen',{bereich: area,id:entries[0].id??entries[0].name})
    assert.ok(e.link.startsWith(u.ort+'/os/'),area)
  }
  const {eintraege: entries}=await call('auflisten',{bereich:'aufgaben',person:'Sara König',status:'fertig'})
  assert.ok(entries.length && entries.every(a=>a.person==='Sara König' && a.status==='fertig'))
  assert.equal((await call('lesen',{bereich:'aufgaben',id:'MIT-1'})).titel,'Beispielquellen auswählen')
  assert.ok((await call('suchen',{suche:'FINANZIEREN jahr'})).eintraege.some(e=>e.id==='kosten'))
  await fails('auflisten',{bereich:'teams',status:'offen'},/filtern/)
  await fails('auflisten',{bereich:'aufgaben',status:'erledigt'},/offen, arbeit, fertig/)
  await fails('lesen',{bereich:'aufgaben',id:'gibt es nicht'},/gibt es nicht|nicht gefunden/i)
  // The local service also returns other people's private messages. They must not reach the agent.
  assert.equal((await call('suchen',{suche:'Welche Quellen nehmen wir für den ersten Vergleich'})).gesamt,0)
})

test('Read, assign and filter releases via MCP, hide rejected tasks and reopen them',async t=>{
  const u=await launch(t)
  const {daten: data,version}=await u.stand()
  const project=data.projekte[0]
  project.releases=[{id:randomUUID(),version:'v0.4',titel:'Planung',status:'entwicklung',ziel:'',datum:''}]
  assert.equal((await u.schreiben(data,version)).status,200)
  await u.anmelden()
  const {call,fails}=await mcp(t,u.ort,u.konfiguration,{MITTE_SCHREIBEN:'1'})
  const read=()=>call('lesen',{bereich:'projekte',id:project.id})
  assert.equal((await read()).releases[0].gesamt,0)
  const job={projekt:project.id,titel:'Version testen',release:'v0.4'}
  await fails('aufgabe_erstellen',{...job,projekt:data.projekte[1].id},/Release/)
  const {id}=await call('aufgabe_erstellen',job)
  const filter=filter=>call('auflisten',{bereich:'aufgaben',release:'v0.4',...filter})
  assert.equal((await filter()).eintraege[0].id,id)
  await call('aufgabe_bearbeiten',{id,status:'fertig'})
  assert.equal((await read()).releases[0].erledigt,1)
  await call('aufgabe_bearbeiten',{id,status:'abgelehnt'})
  assert.equal((await filter()).gesamt,0)
  assert.equal((await filter({status:'abgelehnt'})).gesamt,1)
  assert.equal((await read()).releases[0].gesamt,0)
  await call('aufgabe_bearbeiten',{id,status:'offen',projekt:data.projekte[1].id})
  assert.equal((await call('lesen',{bereich:'aufgaben',id})).release,undefined)
  await call('aufgabe_bearbeiten',{id,projekt:project.id,release:'v0.4'})
  assert.equal((await filter()).gesamt,1)
  await call('aufgabe_bearbeiten',{id,release:''})
  assert.equal((await filter()).gesamt,0)
})

test('A complete workflow stays saved',async t=>{
  const u=await launch(t)
  await u.anmelden()
  const {call,roh: raw,fails}=await mcp(t,u.ort,u.konfiguration,{MITTE_SCHREIBEN:'1'})
  const team=await call('team_erstellen',{name:'Prüfteam',mitglieder:['ich','Sara König']})
  await fails('team_erstellen',{name:'prüfteam',mitglieder:['ich']},/schon/)
  await fails('projekt_erstellen',{titel:'Ohne Team',ziel:'x',phase:'In Arbeit'},/Team/)
  const project=await call('projekt_erstellen',{titel:'Prüfprojekt',ziel:'Prüfen',phase:'In Arbeit',team:'Prüfteam',person:'ich'})
  const task=await call('aufgabe_erstellen',{titel:'Mit Bild',inhalt:'Vorher ![Zeichen](datei:1) nachher',projekt:'Prüfprojekt',person:'ich',dateien:[path]})
  assert.match(task.code,/^MIT-\d+$/)
  const read=await call('lesen',{bereich:'aufgaben',id:task.code})
  const id=/!\[Zeichen\]\(bild:([a-f0-9]{16})\)/.exec(JSON.stringify(read))[1]
  const view=(await raw('medium_lesen',{id})).content[0]
  assert.deepEqual([view.type,view.mimeType],['image','image/jpeg'])
  const target=join(u.konfiguration,'original.png')
  await call('medium_lesen',{id:'bild:'+id,ziel: target})
  assert.deepEqual(await readFile(target),await readFile(path))
  await fails('medium_lesen',{id,ziel: target},/schon/)
  // Attached Markdown files arrive as text, long files in sections.
  const beforeAttachment=await u.stand()
  const long='# Plan\n'+'ü'.repeat(40000)
  beforeAttachment.daten.aufgaben.find(a=>a.id===task.id).kommentare.push({person:'Kim Beispiel',zeit:Date.now(),inhalt:'![Plan.md](md:aabbccddeeff0011)'})
  assert.equal((await u.schreiben(beforeAttachment.daten,beforeAttachment.version,[{id:'aabbccddeeff0011',format:'text/markdown',inhalt:Buffer.from(long).toString('base64')}])).status,200)
  const first=await call('medium_lesen',{id:'md:aabbccddeeff0011'})
  assert.equal(first.weiter_ab,40000)
  assert.equal(first.inhalt+(await call('medium_lesen',{id:'md:aabbccddeeff0011',zeichen_ab:first.weiter_ab})).inhalt,long)

  await fails('aufgabe_bearbeiten',{id:task.id,inhalt:'Neu'},/stand/)
  await call('aufgabe_bearbeiten',{id:task.id,inhalt:'Neu',stand:read.stand,status:'fertig'})
  await fails('aufgabe_bearbeiten',{id:task.id,inhalt:'Noch neuer',stand:read.stand},/inzwischen/)
  await call('kommentieren',{bereich:'aufgaben',id:task.code,inhalt:'Geschafft'})

  const question=await call('diskussion_starten',{titel:'Prüfen wir genug?',hintergrund:'Weil',projekt:project.id})
  await call('beitrag_schreiben',{id:question.id,inhalt:'Ja'})
  await call('stimme_setzen',{id:question.id,beitrag:1,stimme:'dafuer'})
  await call('stimme_setzen',{id:question.id,beitrag:0,stimme:'dafuer'})
  assert.deepEqual((await call('lesen',{bereich:'diskussionen',id:question.id})).zustimmung,['Kim Beispiel'])
  await call('stimme_setzen',{id:question.id,beitrag:0,stimme:'zuruecknehmen'})
  assert.equal((await call('lesen',{bereich:'diskussionen',id:question.id})).zustimmung,undefined)
  await fails('projekt_erstellen',{titel:'Zu früh',ziel:'x',aus_entscheidung:question.id},/keine Entscheidung/)
  await call('entscheidung_festhalten',{id:question.id,ergebnis:'Ja',begruendung:'Alle sind dafür'})
  await fails('beitrag_schreiben',{id:question.id,inhalt:'Doch nicht'},/abgeschlossen/)
  assert.deepEqual((await call('auflisten',{bereich:'diskussionen',status:'entschieden',projekt:'Prüfprojekt'})).eintraege.map(f=>f.id),[question.id])
  await call('entscheidung_aufheben',{id:question.id})
  await call('diskussion_umschalten',{id:question.id,abgeschlossen:true})

  const article=await call('artikel_erstellen',{titel:'Anleitung',inhalt:'Eins zwei drei zwei'})
  const {stand: state}=await call('lesen',{bereich:'artikel',id:article.id})
  await fails('artikel_bearbeiten',{id:article.id,stand: state,ersetzungen:[{alt:'zwei',neu:'2'}]},/2-mal/)
  await call('artikel_bearbeiten',{id:article.id,stand: state,ersetzungen:[{alt:'Eins',neu:'$& und 1'}]})
  await call('feedback_erstellen',{art:'wunsch',titel:'Mehr Prüfungen',inhalt:'Bitte'})
  await call('feedback_abschliessen',{id:'Mehr Prüfungen',erledigt:true})
  await call('nachricht_senden',{an:'Sara König',inhalt:'Hallo'})
  assert.equal((await call('lesen',{bereich:'gespraeche',id:'Sara König'})).nachrichten.eintraege.at(-1).inhalt,'Hallo')
  assert.equal((await call('profil_bearbeiten',{ort:'Halle',beitrag:'Prüfen'})).ort,'Halle')
  await call('profil_bearbeiten',{github:'@kim',telefon:'+49 30 1234567'})
  await fails('profil_bearbeiten',{telefon:'12'},/5 bis 15 Ziffern/)
  assert.deepEqual((await call('profil_bearbeiten',{telefon:''})).kontakt,{github:'https://github.com/kim'})
  assert.deepEqual((await call('profil_ansehen')).kontakt,{github:'https://github.com/kim'})
  assert.deepEqual((await call('lesen',{bereich:'mitglieder',id:u.konto.name})).kontakt,{github:'https://github.com/kim'})

  const {daten: data}=await u.stand()
  assert.equal(data.aufgaben.find(a=>a.id===task.id).inhalt,'Neu')
  assert.equal(data.dokumente.find(d=>d.id===article.id).fassungen.at(-1).inhalt,'$& und 1 zwei drei zwei')
  assert.equal(data.fragen.find(f=>f.id===question.id).verlauf.length,3)
  assert.deepEqual(data.teams.find(x=>x.id===team.id).mitglieder,['Kim Beispiel','Sara König'])
  assert.equal(data.feedback.at(-1).erledigt,true)
  for (const name of ['einladungslink_abrufen','zugaenge_auflisten']) await fails(name,{},/lokale Prototyp/)
})

test('Group conversations stay separate from direct messages',async t=>{
  const u=await launch(t)
  await u.anmelden()
  const {call,fails}=await mcp(t,u.ort,u.konfiguration,{MITTE_SCHREIBEN:'1'}), {daten: data,version}=await u.stand()
  const other=data.konten.filter(k=>k.status==='aktiv' && k.name!==u.konto.name).slice(0,2).map(k=>k.name)
  data.nachrichten.push({id:randomUUID(),an:other,von:u.konto.name,zeit:Date.now(),inhalt:'Nur in der Runde',gelesen:[]})
  assert.equal((await u.schreiben(data,version)).status,200)
  const texts=async id=>(await call('lesen',{bereich:'gespraeche',id})).nachrichten.eintraege.map(n=>n.inhalt)
  assert.deepEqual(await texts(other.join(', ')),['Nur in der Runde'])
  for (const name of other) assert.ok(!(await texts(name)).includes('Nur in der Runde'))
  assert.deepEqual((await call('suchen',{suche:'Nur in der Runde'})).eintraege.map(e=>e.mit),[[...other].sort()])
  await fails('lesen',{bereich:'gespraeche',id:'Unbekannt, '+other[0]},/Unbekannt/)
  // Order and your own name do not change who belongs to the group.
  const reply=await call('nachricht_senden',{an:['ich',...[...other].reverse()].join(', '),inhalt:'Zweite in der Runde'})
  assert.deepEqual(reply.an,[...other].sort())
  assert.equal(reply.link,(await call('lesen',{bereich:'gespraeche',id:other.join(', ')})).link)
  assert.deepEqual(await texts(other.join(', ')),['Nur in der Runde','Zweite in der Runde'])
  assert.deepEqual(await call('nachrichten_gelesen',{von:other.join(', ')}),{markiert:0,weiterhin_ungelesen:0})
  await fails('nachricht_senden',{an:'ich',inhalt:'Hallo'},/nicht selbst/)
  const group=(id,from,to)=>({id,von: from,an: to,zeit:1,inhalt:'x',gelesen:[]})
  const everything={ich:'A',profil:{persoenlich:{gruppen:{eins:1}}},daten:{nachrichten:[
    group('eins','B',['A','C']),group('zwei','C',['B','A']),group('drei','A',['C','B']),group('vier','B',['C','D']),group('fünf','B','A')]}}
  assert.deepEqual(conversations(everything,'').map(({mit: withParts,nachrichten: messages,ungelesen: unread,link})=>({mit: withParts,nachrichten: messages,ungelesen: unread,link})),[
    {mit:['B','C'],nachrichten:3,ungelesen:1,link:'/os/nachrichten/gruppe-eins'},
    {mit:'B',nachrichten:1,ungelesen:1,link:'/os/nachrichten/mitglied-B'}])
})

test('Your own posts can be written and corrected selectively',async t=>{
  const u=await launch(t)
  await u.anmelden()
  const {call,fails}=await mcp(t,u.ort,u.konfiguration,{MITTE_SCHREIBEN:'1'})
  const {id}=await call('diskussion_starten',{titel:'Welcher Weg?'})
  await call('beitrag_schreiben',{id,inhalt:'Erster'})
  await call('beitrag_schreiben',{id,inhalt:'Zweiter',antwort_auf:1})
  await fails('beitrag_schreiben',{id,inhalt:'Ins Leere',antwort_auf:3},/Beitrag 3 gibt es nicht/)
  const read=async(area,id)=>{
    const e=await call('lesen',{bereich: area,id})
    return (e.beitraege.eintraege??e.kommentare.eintraege)
  }
  const [first,second]=await read('diskussionen',id), before=(await u.stand()).daten.fragen.find(f=>f.id===id)
  assert.deepEqual([first.antwort_auf,second.antwort_auf],[undefined,1])
  const correction={bereich:'diskussionen',id,beitrag:2,stand:second.stand}
  await fails('beitrag_korrigieren',{...correction,inhalt:'Zweiter'},/bereits diesen Inhalt/)
  await fails('beitrag_korrigieren',{...correction,inhalt:' '},/leer/)
  await fails('beitrag_korrigieren',{...correction,beitrag:1,inhalt:'Verwechselt'},/inzwischen geändert/)
  await call('beitrag_korrigieren',{...correction,inhalt:'Zweiter, genauer'})
  await fails('beitrag_korrigieren',{...correction,inhalt:'Mit altem Stand'},/inzwischen geändert/)
  const afterwards=(await u.stand()).daten.fragen.find(f=>f.id===id)
  assert.deepEqual(afterwards,{...before,beitraege:[before.beitraege[0],{...before.beitraege[1],inhalt:'Zweiter, genauer',bearbeitet:true}]})
  await call('diskussion_umschalten',{id,abgeschlossen:true})
  await fails('beitrag_korrigieren',{...correction,stand:(await read('diskussionen',id))[1].stand,inhalt:'Zu spät'},/abgeschlossen/)

  const {daten: data}=await u.stand(), foreign=data.fragen.find(f=>!f.verlauf.length && f.beitraege.some(b=>b.person!==u.konto.name))
  const number=foreign.beitraege.findIndex(b=>b.person!==u.konto.name)+1, post=(await read('diskussionen',foreign.id))[number-1]
  assert.equal(post.stand,undefined)
  await fails('beitrag_korrigieren',{bereich:'diskussionen',id:foreign.id,beitrag:number,stand:'x',inhalt:'Untergeschoben'},/nur eigene/)

  const article=(await call('artikel_erstellen',{titel:'Mit Kommentar',inhalt:'Text'})).id, task=(await call('aufgabe_erstellen',{titel:'Mit Kommentar'})).id
  const feedback=(await call('feedback_erstellen',{art:'wunsch',titel:'Mit Kommentar',inhalt:'Text'})).id
  for (const [area,id] of Object.entries({artikel: article,aufgaben:task,feedback})) {
    await call('kommentieren',{bereich: area,id,inhalt:'Alt'})
    const e=(await call('lesen',{bereich: area,id})).kommentare.eintraege.at(-1)
    await call('beitrag_korrigieren',{bereich: area,id,beitrag:e.nummer,stand:e.stand,inhalt:'Neu'})
    const after=(await call('lesen',{bereich: area,id})).kommentare.eintraege.at(-1)
    assert.deepEqual([after.inhalt,after.bearbeitet,after.zeit],['Neu',true,e.zeit],area)
  }
})

test('AI apps can still reply and rate posts without receiving or changing poll votes',async t=>{
  const u=await launch(t)
  const {daten: data,version}=await u.stand()
  const id=randomUUID(),poll={optionen:['Vormittags','Nachmittags'],mehrfach:false,ohneNamen:true,frist:null}
  data.fragen.unshift({id,umfrage: poll,titel:'Wann treffen wir uns?',person:u.konto.name,grund:'',zeit:Date.now(),projekt:'',entwurf:'',verlauf:[],beitraege:[]})
  assert.equal((await u.schreiben(data,version)).status,200)
  await u.anmelden()
  const {call}=await mcp(t,u.ort,u.konfiguration,{MITTE_SCHREIBEN:'1'})
  await call('beitrag_schreiben',{id,inhalt:'Ich kann an beiden Terminen.'})
  await call('stimme_setzen',{id,beitrag:0,stimme:'dafuer'})
  const f=await call('lesen',{bereich:'diskussionen',id})
  assert.equal(f.eigene_stimme,'dafuer')
  assert.equal(f.umfrage,undefined)
  assert.deepEqual((await u.stand()).daten.fragen.find(f=>f.id===id).umfrage,poll)
})

test('Discussions can be bookmarked and subscribed to',async t=>{
  const u=await launch(t)
  await u.anmelden()
  const {call,fails}=await mcp(t,u.ort,u.konfiguration,{MITTE_SCHREIBEN:'1'}), {daten: data}=await u.stand()
  const {id}=data.fragen.find(f=>f.person!==u.konto.name && f.beitraege.every(b=>b.person!==u.konto.name))
  const status=async()=>{
    const {gemerkt: remembered,abonniert: subscribed}=await call('lesen',{bereich:'diskussionen',id})
    return {gemerkt: remembered,abonniert: subscribed}
  }
  const saved=async()=>(await call('auflisten',{bereich:'diskussionen',gemerkt:true})).eintraege.map(f=>f.id)
  assert.deepEqual(await status(),{gemerkt:false,abonniert:false})
  assert.deepEqual(await saved(),[])
  await fails('diskussion_verfolgen',{id},/mindestens ein Feld/)
  const {gemerkt: remembered,abonniert: subscribed,link}=await call('diskussion_verfolgen',{id,gemerkt:true,abonniert:true})
  assert.deepEqual({gemerkt: remembered,abonniert: subscribed},{gemerkt:true,abonniert:true})
  assert.ok(link.endsWith('/'+id))
  assert.deepEqual(await status(),{gemerkt:true,abonniert:true})
  assert.deepEqual(await saved(),[id])
  await call('diskussion_verfolgen',{id,gemerkt:false})
  assert.deepEqual(await status(),{gemerkt:false,abonniert:true})
  assert.deepEqual(await saved(),[])
  // A person's own discussions stay subscribed until they end that.
  const own=await call('diskussion_starten',{titel:'Meine Frage'})
  assert.equal((await call('lesen',{bereich:'diskussionen',id:own.id})).abonniert,true)
  assert.equal((await call('diskussion_verfolgen',{id:own.id,abonniert:false})).abonniert,false)
  await fails('auflisten',{bereich:'aufgaben',gemerkt:true},/filtern/)
})

test('Concurrent changes are not lost',async t=>{
  const u=await launch(t)
  await u.anmelden()
  const {call}=await mcp(t,u.ort,u.konfiguration,{MITTE_SCHREIBEN:'1'})
  await call('ueberblick')
  // Someone else saves after the agent has read.
  const {daten: data,version}=await u.stand()
  data.projekte[0].titel='Fremde Änderung'
  assert.equal((await u.schreiben(data,version)).status,200)
  await Promise.all([1,2,3].map(n=>call('aufgabe_erstellen',{titel:'Gleichzeitig '+n})))
  const after=(await u.stand()).daten
  assert.equal(after.projekte[0].titel,'Fremde Änderung')
  const fresh=after.aufgaben.filter(a=>a.titel.startsWith('Gleichzeitig'))
  assert.equal(new Set(fresh.map(a=>a.nummer)).size,3)
})

test('Only real images are uploaded',async t=>{
  const u=await launch(t)
  await u.anmelden()
  const {fails}=await mcp(t,u.ort,u.konfiguration,{MITTE_SCHREIBEN:'1'}), secret=join(u.konfiguration,'schluessel.png')
  await writeFile(secret,'kein Bild, sondern ein Schlüssel')
  const before=(await u.stand()).version
  await fails('aufgabe_erstellen',{titel:'x',dateien:[secret]},/kein passendes Format/)
  await fails('aufgabe_erstellen',{titel:'x',dateien:['favicon.png']},/vollständigen Pfad/)
  await fails('aufgabe_erstellen',{titel:'x',inhalt:'![a](datei:2)',dateien:[path]},/datei:2/)
  assert.equal((await u.stand()).version,before)
})

test('The library works online and with the bundled revision',async()=>{
  const entry={titel:'Studie A',quelle:'Institut',sprache:'de',format:'Studie',themen:['ki'],einordnung:'Über Arbeit',datum:'2026-12-01',url:'https://example.org/a/'}
  const online=library(async url=>new Response(url.endsWith('.csv')?'datum_utc,startseite,gesamt\n2026-12-21,3,5\n2026-12-22,4,6\n':JSON.stringify([entry])))
  assert.equal((await online.suchen({suche:'arbeit',thema:'KI'})).eintraege[0].titel,'Studie A')
  assert.ok((await online.suchen({thema:'quatsch'})).moeglich.themen.includes('ki'))
  assert.deepEqual(await online.suggest({url:'http://www.example.org/a',was:'x'}),{bereits_vorhanden:'Studie A'})
  const {link}=await online.suggest({url:'https://example.org/b?x=1&y=2',was:'Etwas'})
  assert.match(new URL(link).searchParams.get('body'),/x=1&y=2/)
  assert.deepEqual((await online.visits(1)).tage,[{datum_utc:'2026-12-22',startseite:4,gesamt:6}])
  const offline=library(async()=>{ throw new Error('kein Netz') })
  const {gesamt: total,hinweis: notice}=await offline.suchen({})
  assert.ok(total>50)
  assert.match(notice,/Offline/)
  await assert.rejects(offline.visits(),/nicht erreichbar/)
})

test('Roadmap with open tasks, stable assignment and protection against stale changes',async t=>{
  const u=await launch(t)
  await u.anmelden()
  const {call,fails}=await mcp(t,u.ort,u.konfiguration,{MITTE_SCHREIBEN:'1',MITTE_RELEASES:'1'})
  const project='Plattform',job={projekt: project,version:'v0.4',titel:'Besser zusammenarbeiten'}
  const {release}=await call('release_erstellen',job)
  assert.equal(release.status,'geplant')
  await fails('release_erstellen',job,/bereits/)
  await fails('release_erstellen',{...job,version:'v0.5',datum:'2027-02-29'},/./)
  const {id}=await call('aufgabe_erstellen',{projekt: project,titel:'Termin finden',release:release.version})
  const read=()=>call('roadmap',{projekt: project})
  const plan=await read()
  assert.equal(plan.releases[0].offene_aufgaben[0].link,u.ort+'/os/aufgabe/'+id)
  assert.equal(plan.link,u.ort+'/os/aufgaben/roadmap/werkstatt')
  assert.equal(plan.releases[0].gesamt,1)
  const change={projekt: project,id:release.id,stand:release.stand,status:'entwicklung',datum:'2027-03-01',version:'v0.4.1'}
  await call('release_bearbeiten',change)
  await fails('release_bearbeiten',{...change,status:'pausiert'},/geändert/)
  assert.equal((await call('lesen',{bereich:'aufgaben',id})).release,'v0.4.1')
  await call('aufgabe_bearbeiten',{id,status:'fertig'})
  const afterwards=(await read()).releases[0]
  assert.equal(afterwards.erledigt,1)
  assert.equal(afterwards.offen,0)
  assert.equal(afterwards.datum,change.datum)
  await call('aufgabe_bearbeiten',{id,status:'abgelehnt'})
  assert.equal((await read()).releases[0].gesamt,0)
  const old=await mcp(t,u.ort,u.konfiguration,{MITTE_SCHREIBEN:'1'})
  assert.equal((await old.call('roadmap',{projekt: project})).releases.length,1)
  await assert.rejects(old.roh('release_erstellen',job),/not found/)
})

test('Polls via the local MCP in all six areas and with separate approvals',async t=>{
  const u=await launch(t)
  await u.anmelden()
  const {call,fails,client}=await mcp(t,u.ort,u.konfiguration,{MITTE_SCHREIBEN:'1',MITTE_UMFRAGEN:'1',MITTE_PRIVATE_UMFRAGEN:'1'})
  const options=['Berlin','Hamburg'],deadline=new Date(Date.now()+3600000).toISOString()
  const poll={optionen: options,titel:'Wo treffen wir uns?',mehrfach:true}
  const {id}=await call('diskussion_starten',{titel:'Erster Termin?',umfrage:{optionen: options,frist: deadline}})
  await call('beitrag_schreiben',{id,umfrage: poll})
  const a=await call('aufgabe_erstellen',{titel:'Orte vergleichen',umfrage: poll})
  await call('kommentieren',{bereich:'aufgaben',id:a.id,umfrage:{...poll,ohne_namen:true}})
  for (const to of ['Lea Wagner','Lea Wagner, Jonas Weber']) await call('nachricht_senden',{an: to,umfrage: poll})
  assert.equal((await call('umfragen_auflisten',{frist_bis:deadline})).gesamt,1)
  const list=await call('umfragen_auflisten')
  assert.equal(list.gesamt,4)
  assert.equal(list.eintraege[0].id,id)
  const chats=await call('umfragen_auflisten',{bereich:'gespraeche'})
  assert.equal(chats.gesamt,2)
  assert.ok(chats.eintraege.every(e=>e.link.startsWith(u.ort+'/os/nachrichten/')))
  for (const e of [...list.eintraege,...chats.eintraege]) {
    const result=await call('umfrage_lesen',{id:e.id})
    assert.equal(result.teilnahmen,0)
    assert.deepEqual(result.optionen.map(w=>w.text),options)
    assert.equal('personen' in result.optionen[0],!e.ohne_namen)
  }
  assert.ok(!(await client.listTools()).tools.some(w=>w.name==='umfrage_abstimmen'))
  await fails('umfrage_lesen',{id,auswahl:[0]},/./)
  await fails('umfrage_lesen',{id:'../morgen'},/gefunden/)
  await fails('aufgabe_bearbeiten',{id:a.id,umfrage: poll},/bereits/)
  await fails('kommentieren',{bereich:'artikel',id:a.id,umfrage: poll},/Aufgabenkommentare/)
  await fails('beitrag_schreiben',{id,umfrage:{...poll,frist:'2020-01-01T10:00:00Z'}},/Zukunft/)
  await fails('beitrag_schreiben',{id,umfrage:{...poll,optionen:['Ja',' ja ']}},/./)
  await call('diskussion_umschalten',{id,abgeschlossen:true})
  assert.equal((await call('umfragen_auflisten')).gesamt,2)
  assert.equal((await call('umfragen_auflisten',{status:'beendet'})).gesamt,2)
  const onlyShared=await mcp(t,u.ort,u.konfiguration,{MITTE_UMFRAGEN:'1',MITTE_SCHREIBEN:'1'})
  await onlyShared.fails('umfrage_lesen',{id:chats.eintraege[0].id},/gefunden/)
  await onlyShared.fails('nachricht_senden',{an:'Lea Wagner',umfrage: poll},/./)
  const message=async app=>(await app('lesen',{bereich:'gespraeche',id:'Lea Wagner'})).nachrichten.eintraege.at(-1)
  assert.equal((await message(onlyShared.call)).umfrage,undefined)
  assert.ok((await message(call)).umfrage.id.startsWith('nachrichten/'))
  const old=await mcp(t,u.ort,u.konfiguration,{MITTE_SCHREIBEN:'1'})
  await assert.rejects(old.roh('umfragen_auflisten'),/not found/)
  await old.fails('nachricht_senden',{an:'Lea Wagner',inhalt:'Keine Nachricht',umfrage: poll},/./)
  assert.ok(!(await old.call('automationen')).vorschlaege.some(v=>v.auftrag.includes('umfragen_auflisten')))
  assert.ok((await call('automationen')).vorschlaege.some(v=>v.auftrag.includes('umfragen_auflisten')))
})
