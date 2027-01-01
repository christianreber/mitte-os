import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { execFileSync } from 'node:child_process'
import { readFile, stat, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { lokalerDienst } from '../apps/api/dienst.mjs'
import { abmelden, anmelden } from '../apps/mcp/anmeldung.mjs'
import { bibliothek } from '../apps/mcp/bibliothek.mjs'
import { gespraeche } from '../apps/mcp/darstellung.mjs'
import { ablage, adresse, laufzeit } from '../apps/mcp/sitzung.mjs'
import { verbindung } from '../apps/mcp/verbindung.mjs'
import { boatProbe, fertig } from './boat-probe.mjs'
import { arbeitsbereich } from './arbeitsbereich.mjs'
import { bildpfad as pfad, mcp, ordner } from './mcpverbindung.mjs'
import { registrierung } from './profil.mjs'

function windowsRechte(datei,pruefung) {
  const powershell=join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
  execFileSync(powershell,['-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop'\n"+pruefung],
    {env:{...process.env,MITTE_TEST_DATEI:datei},windowsHide:true})
}

async function privateDatei(datei) {
  if (process.platform!=='win32') return assert.equal((await stat(datei)).mode&0o777,0o600)
  // Windows zeigt keine Unix-Gruppenrechte an. Die tatsächliche Zugriffsliste prüfen.
  windowsRechte(datei,`
    $acl=[System.IO.File]::GetAccessControl($env:MITTE_TEST_DATEI)
    $regeln=$acl.GetAccessRules($true,$true,[System.Security.Principal.SecurityIdentifier])
    if (!$acl.AreAccessRulesProtected -or $regeln.Count -ne 1 -or
        $regeln[0].IdentityReference -ne [System.Security.Principal.WindowsIdentity]::GetCurrent().User -or
        $regeln[0].AccessControlType -ne 'Allow') { throw 'Sitzungsdatei nicht privat' }
  `)
}

async function starten(t,befuellen=true,boat) {
  const dienst=lokalerDienst(':memory:',process.env.MITTE_WEBSITE,boat)
  dienst.listen(0,'127.0.0.1')
  await once(dienst,'listening')
  t.after(()=>new Promise(resolve=>dienst.close(resolve)))
  const ort='http://127.0.0.1:'+dienst.address().port, konto={mail:'kim@example.invalid',name:'Kim Beispiel',passwort:randomUUID()}
  const antwort=await fetch(ort+'/registrieren',{method:'POST',headers:{origin:ort},body:registrierung(konto),redirect:'manual'})
  assert.equal(antwort.status,303)
  const cookie=antwort.headers.get('set-cookie').split(';')[0]
  const stand=async()=>(await fetch(ort+'/api/stand',{headers:{cookie}})).json()
  const schreiben=async(daten,version,bilder=[])=>fetch(ort+'/api/stand',{method:'PUT',headers:{origin:ort,cookie,'X-Mitte-Profil':'1','Content-Type':'application/json'},body:JSON.stringify({daten,version,bilder})})
  if (befuellen) {
    const {daten}=arbeitsbereich()
    Object.assign(daten.konten.find(k=>k.konto===1),(await stand()).mitglieder[0])
    assert.equal((await schreiben(daten,0)).status,200)
  }
  const konfiguration=await ordner(t), sitzung=ablage(ort,{XDG_CONFIG_HOME:konfiguration})
  const antworten=[konto.mail,konto.passwort]
  return {ort,konto,konfiguration,sitzung,stand,schreiben,anmelden:()=>anmelden(ort,sitzung,async()=>antworten.shift())}
}

test('Die Sitzung geht nur an sichere Adressen und bleibt für andere unlesbar',async t=>{
  assert.equal(adresse(),'https://mitte.de')
  assert.equal(adresse('http://127.0.0.1:4322/os/'),'http://127.0.0.1:4322')
  for (const falsch of ['http://mitte.de','http://127.0.0.1.example.org','ftp://mitte.de','mitte.de']) assert.throws(()=>adresse(falsch),/https/)
  const konfiguration=await ordner(t), a=ablage('https://mitte.de',{XDG_CONFIG_HOME:konfiguration})
  a.schreiben({keks:'x=y',bis:Date.now()+laufzeit})
  await privateDatei(a.datei)
  assert.equal(a.lesen().keks,'x=y')
  // Auch ohne vererbbare Regeln im Testordner dürfen keine weiteren Konten hinzukommen.
  if (process.platform==='win32') windowsRechte(join(konfiguration,'mitte-os'),`
    $konto=[System.Security.Principal.WindowsIdentity]::GetCurrent().User
    $acl=[System.Security.AccessControl.DirectorySecurity]::new()
    $acl.SetAccessRuleProtection($true,$false)
    $acl.AddAccessRule([System.Security.AccessControl.FileSystemAccessRule]::new($konto,'FullControl','Allow'))
    [System.IO.Directory]::SetAccessControl($env:MITTE_TEST_DATEI,$acl)
  `)
  a.schreiben({keks:'x=y',bis:Date.now()-1})
  await privateDatei(a.datei)
  assert.equal(a.lesen(),null)
})

test('Der MCP-Server erkennt An- und Abmeldung ohne Neustart',async t=>{
  const u=await starten(t), {rufen,scheitert,client}=await mcp(t,u.ort,u.konfiguration,{MITTE_SCHREIBEN:'1'})
  assert.match(client.getInstructions(),/Menschen entscheiden/)
  await scheitert('ueberblick',{},/start\.mjs" anmelden http:\/\/127/)
  await assert.rejects(anmelden(u.ort,u.sitzung,async()=>'falsch@example.invalid'))
  assert.equal(u.sitzung.lesen(),null)
  await u.anmelden()
  assert.doesNotMatch(await readFile(u.sitzung.datei,'utf8'),new RegExp(u.konto.passwort))
  const {ich}=await rufen('ueberblick')
  assert.equal(ich.name,'Kim Beispiel')
  assert.equal(await abmelden(u.ort,u.sitzung),true)
  await scheitert('ueberblick',{},/anmelden/)
})

test('Die Nutzung verlängert die Sitzung höchstens einmal pro halbe Stunde',async t=>{
  const u=await starten(t), {rufen}=await mcp(t,u.ort,u.konfiguration,{MITTE_SCHREIBEN:'1'}), minute=60000
  await u.anmelden()
  const {keks,bis}=u.sitzung.lesen()
  assert.ok(Math.abs(bis-Date.now()-laufzeit)<minute)
  await rufen('ueberblick')
  assert.equal(u.sitzung.lesen().bis,bis)
  u.sitzung.schreiben({keks,bis:bis-31*minute})
  await rufen('ueberblick')
  assert.ok(u.sitzung.lesen().bis>=bis)
  assert.equal(u.sitzung.lesen().keks,keks)
})

test('Scheitert das Verlängern, wird der Auftrag trotzdem erledigt',async t=>{
  const stand={daten:{konten:[]},profil:{id:1,name:'Kim'},version:1,fassungen:{}}
  let keks='a=1', geschrieben=0, status=503, waehrend=()=>{}
  const dienst=createServer((anfrage,antwort)=>{
    if (anfrage.method==='PUT') {
      waehrend()
      return antwort.writeHead(status).end()
    }
    antwort.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(stand))
  }).listen(0,'127.0.0.1')
  await once(dienst,'listening')
  t.after(()=>new Promise(resolve=>dienst.close(resolve)))
  const speicher={lesen:()=>keks && {keks,bis:Date.now()+3600000},schreiben:()=>{ geschrieben++ }}, ort='http://127.0.0.1:'+dienst.address().port
  assert.equal((await verbindung(ort,speicher).lesen()).ich,'Kim')
  assert.equal(geschrieben,0)
  // Eine Abmeldung während des Verlängerns bleibt bestehen.
  status=204
  waehrend=()=>{ keks=null }
  await verbindung(ort,speicher).lesen()
  assert.equal(geschrieben,0)
})

test('Nur lesen bietet keine schreibenden Werkzeuge an',async t=>{
  const konfiguration=await ordner(t), {client}=await mcp(t,'http://127.0.0.1:9',konfiguration)
  const {tools}=await client.listTools(), {tools:alle}=await (await mcp(t,'http://127.0.0.1:9',konfiguration,{MITTE_SCHREIBEN:'1'})).client.listTools()
  assert.ok(tools.length>8 && alle.length>tools.length+20)
  assert.ok(tools.every(w=>w.annotations.readOnlyHint))
  assert.ok(!tools.find(w=>w.name==='medium_lesen').inputSchema.properties.ziel)
  for (const env of [{MITTE_SCHREIBEN:'ja'},{MITTE_SCHREIBEN:'1',MITTE_NUR_LESEN:'1'}]) {
    const sicher=await mcp(t,'http://127.0.0.1:9',konfiguration,env)
    assert.deepEqual((await sicher.client.listTools()).tools.map(w=>w.name),tools.map(w=>w.name))
  }
  for (const w of alle) {
    assert.match(w.name,/^[a-z_]{1,64}$/)
    assert.ok(w.title && w.description,w.name)
    assert.equal(typeof w.annotations.readOnlyHint,'boolean',w.name)
  }
})

test('Jedes lokale MCP-Werkzeug hat einen Eintrag in der öffentlichen Anleitung',async t=>{
  const konfiguration=await ordner(t)
  const {client}=await mcp(t,'http://127.0.0.1:9',konfiguration,{
    MITTE_SCHREIBEN:'1',MITTE_RELEASES:'1',MITTE_UMFRAGEN:'1',MITTE_PRIVATE_UMFRAGEN:'1',MITTE_BEWERBUNGEN:'1'
  })
  const text=await readFile(new URL('../apps/mcp/README.md',import.meta.url),'utf8')
  const tabelle=text.split('## Was der lokale Agent kann')[1].split('Du musst dir')[0]
  const namen=[...tabelle.matchAll(/`([a-z_]+)`/g)].map(t=>t[1])
  assert.deepEqual(namen.sort(),(await client.listTools()).tools.map(w=>w.name).sort())
})

test('Lokales MCP nutzt normale Aufgaben und Kommentare für @mitte, mit gesonderter Freigabe',async t=>{
  const probe=boatProbe(),u=await starten(t,true,probe.optionen)
  await u.anmelden()
  const alt=await mcp(t,u.ort,u.konfiguration,{MITTE_SCHREIBEN:'1'})
  const befehl={bereich:'aufgaben',id:'MIT-1',inhalt:'@ mitte codex Prüfe die Tastatur.'}
  await alt.scheitert('kommentieren',befehl,/Freigabe/)
  const {rufen,client}=await mcp(t,u.ort,u.konfiguration,{MITTE_SCHREIBEN:'1',MITTE_AGENTEN:'1'})
  assert.deepEqual((await client.listTools()).tools.map(w=>w.name),(await alt.client.listTools()).tools.map(w=>w.name))
  const {auftrag}=await rufen('kommentieren',befehl)
  const ziel={bereich:'aufgaben',id:'MIT-1'}
  assert.equal(auftrag.agent,'codex')
  const ergebnis=await fertig(async()=>(await rufen('lesen',{...ziel,auftrag:auftrag.kennung})).auftraege[0])
  assert.equal(ergebnis.patch,probe.patch)
  assert.equal(ergebnis.antwort,probe.antwort)
  assert.equal((await alt.rufen('lesen',ziel)).auftraege,undefined)
  const a=await rufen('aufgabe_erstellen',{titel:'Notizen',inhalt:'@mitte claude Fasse diese Aufgabe zusammen.'})
  assert.equal(a.auftrag.agent,'claude')
  await fertig(async()=>(await rufen('lesen',{...ziel,id:a.id})).auftraege[0])
  await rufen('aufgabe_bearbeiten',{id:a.id,status:'fertig'})
  await rufen('kommentieren',{...ziel,id:a.id,inhalt:'Verstanden.'})
  assert.equal(probe.starts().length,2)
  assert.deepEqual(probe.aufgaben().map(a=>a.provider),['codex','claude'])
  assert.ok(!JSON.stringify(await u.stand()).includes(probe.antwort))
  assert.deepEqual(probe.fehlerliste,[])
})

test('Alle Bereiche lassen sich finden, filtern und lesen',async t=>{
  const u=await starten(t)
  await u.anmelden()
  const {rufen,scheitert}=await mcp(t,u.ort,u.konfiguration,{MITTE_SCHREIBEN:'1'})
  for (const bereich of ['aufgaben','projekte','diskussionen','artikel','teams','mitglieder']) {
    const {gesamt,eintraege}=await rufen('auflisten',{bereich,anzahl:2})
    assert.ok(gesamt>0,bereich)
    const e=await rufen('lesen',{bereich,id:eintraege[0].id??eintraege[0].name})
    assert.ok(e.link.startsWith(u.ort+'/os/'),bereich)
  }
  const {eintraege}=await rufen('auflisten',{bereich:'aufgaben',person:'Sara König',status:'fertig'})
  assert.ok(eintraege.length && eintraege.every(a=>a.person==='Sara König' && a.status==='fertig'))
  assert.equal((await rufen('lesen',{bereich:'aufgaben',id:'MIT-1'})).titel,'Beispielquellen auswählen')
  assert.ok((await rufen('suchen',{suche:'FINANZIEREN jahr'})).eintraege.some(e=>e.id==='kosten'))
  await scheitert('auflisten',{bereich:'teams',status:'offen'},/filtern/)
  await scheitert('auflisten',{bereich:'aufgaben',status:'erledigt'},/offen, arbeit, fertig/)
  await scheitert('lesen',{bereich:'aufgaben',id:'gibt es nicht'},/gibt es nicht|nicht gefunden/i)
  // Private Nachrichten anderer liefert der lokale Dienst mit. Sie dürfen nicht beim Agenten landen.
  assert.equal((await rufen('suchen',{suche:'Welche Quellen nehmen wir für den ersten Vergleich'})).gesamt,0)
})

test('Release über MCP lesen, zuordnen und filtern, abgelehnte Aufgaben ausblenden und wieder öffnen',async t=>{
  const u=await starten(t)
  const {daten,version}=await u.stand()
  const projekt=daten.projekte[0]
  projekt.releases=[{id:randomUUID(),version:'v0.4',titel:'Planung',status:'entwicklung',ziel:'',datum:''}]
  assert.equal((await u.schreiben(daten,version)).status,200)
  await u.anmelden()
  const {rufen,scheitert}=await mcp(t,u.ort,u.konfiguration,{MITTE_SCHREIBEN:'1'})
  const lesen=()=>rufen('lesen',{bereich:'projekte',id:projekt.id})
  assert.equal((await lesen()).releases[0].gesamt,0)
  const auftrag={projekt:projekt.id,titel:'Version testen',release:'v0.4'}
  await scheitert('aufgabe_erstellen',{...auftrag,projekt:daten.projekte[1].id},/Release/)
  const {id}=await rufen('aufgabe_erstellen',auftrag)
  const filtern=filter=>rufen('auflisten',{bereich:'aufgaben',release:'v0.4',...filter})
  assert.equal((await filtern()).eintraege[0].id,id)
  await rufen('aufgabe_bearbeiten',{id,status:'fertig'})
  assert.equal((await lesen()).releases[0].erledigt,1)
  await rufen('aufgabe_bearbeiten',{id,status:'abgelehnt'})
  assert.equal((await filtern()).gesamt,0)
  assert.equal((await filtern({status:'abgelehnt'})).gesamt,1)
  assert.equal((await lesen()).releases[0].gesamt,0)
  await rufen('aufgabe_bearbeiten',{id,status:'offen',projekt:daten.projekte[1].id})
  assert.equal((await rufen('lesen',{bereich:'aufgaben',id})).release,undefined)
  await rufen('aufgabe_bearbeiten',{id,projekt:projekt.id,release:'v0.4'})
  assert.equal((await filtern()).gesamt,1)
  await rufen('aufgabe_bearbeiten',{id,release:''})
  assert.equal((await filtern()).gesamt,0)
})

test('Ein ganzer Arbeitsablauf bleibt gespeichert',async t=>{
  const u=await starten(t)
  await u.anmelden()
  const {rufen,roh,scheitert}=await mcp(t,u.ort,u.konfiguration,{MITTE_SCHREIBEN:'1'})
  const team=await rufen('team_erstellen',{name:'Prüfteam',mitglieder:['ich','Sara König']})
  await scheitert('team_erstellen',{name:'prüfteam',mitglieder:['ich']},/schon/)
  await scheitert('projekt_erstellen',{titel:'Ohne Team',ziel:'x',phase:'In Arbeit'},/Team/)
  const projekt=await rufen('projekt_erstellen',{titel:'Prüfprojekt',ziel:'Prüfen',phase:'In Arbeit',team:'Prüfteam',person:'ich'})
  const aufgabe=await rufen('aufgabe_erstellen',{titel:'Mit Bild',inhalt:'Vorher ![Zeichen](datei:1) nachher',projekt:'Prüfprojekt',person:'ich',dateien:[pfad]})
  assert.match(aufgabe.code,/^MIT-\d+$/)
  const gelesen=await rufen('lesen',{bereich:'aufgaben',id:aufgabe.code})
  const id=/!\[Zeichen\]\(bild:([a-f0-9]{16})\)/.exec(JSON.stringify(gelesen))[1]
  const ansicht=(await roh('medium_lesen',{id})).content[0]
  assert.deepEqual([ansicht.type,ansicht.mimeType],['image','image/jpeg'])
  const ziel=join(u.konfiguration,'original.png')
  await rufen('medium_lesen',{id:'bild:'+id,ziel})
  assert.deepEqual(await readFile(ziel),await readFile(pfad))
  await scheitert('medium_lesen',{id,ziel},/schon/)
  // Angehängte Markdown-Dateien kommen als Text, lange Dateien in Abschnitten.
  const vorAnhang=await u.stand()
  const lang='# Plan\n'+'ü'.repeat(40000)
  vorAnhang.daten.aufgaben.find(a=>a.id===aufgabe.id).kommentare.push({person:'Kim Beispiel',zeit:Date.now(),inhalt:'![Plan.md](md:aabbccddeeff0011)'})
  assert.equal((await u.schreiben(vorAnhang.daten,vorAnhang.version,[{id:'aabbccddeeff0011',format:'text/markdown',inhalt:Buffer.from(lang).toString('base64')}])).status,200)
  const erster=await rufen('medium_lesen',{id:'md:aabbccddeeff0011'})
  assert.equal(erster.weiter_ab,40000)
  assert.equal(erster.inhalt+(await rufen('medium_lesen',{id:'md:aabbccddeeff0011',zeichen_ab:erster.weiter_ab})).inhalt,lang)

  await scheitert('aufgabe_bearbeiten',{id:aufgabe.id,inhalt:'Neu'},/stand/)
  await rufen('aufgabe_bearbeiten',{id:aufgabe.id,inhalt:'Neu',stand:gelesen.stand,status:'fertig'})
  await scheitert('aufgabe_bearbeiten',{id:aufgabe.id,inhalt:'Noch neuer',stand:gelesen.stand},/inzwischen/)
  await rufen('kommentieren',{bereich:'aufgaben',id:aufgabe.code,inhalt:'Geschafft'})

  const frage=await rufen('diskussion_starten',{titel:'Prüfen wir genug?',hintergrund:'Weil',projekt:projekt.id})
  await rufen('beitrag_schreiben',{id:frage.id,inhalt:'Ja'})
  await rufen('stimme_setzen',{id:frage.id,beitrag:1,stimme:'dafuer'})
  await rufen('stimme_setzen',{id:frage.id,beitrag:0,stimme:'dafuer'})
  assert.deepEqual((await rufen('lesen',{bereich:'diskussionen',id:frage.id})).zustimmung,['Kim Beispiel'])
  await rufen('stimme_setzen',{id:frage.id,beitrag:0,stimme:'zuruecknehmen'})
  assert.equal((await rufen('lesen',{bereich:'diskussionen',id:frage.id})).zustimmung,undefined)
  await scheitert('projekt_erstellen',{titel:'Zu früh',ziel:'x',aus_entscheidung:frage.id},/keine Entscheidung/)
  await rufen('entscheidung_festhalten',{id:frage.id,ergebnis:'Ja',begruendung:'Alle sind dafür'})
  await scheitert('beitrag_schreiben',{id:frage.id,inhalt:'Doch nicht'},/abgeschlossen/)
  assert.deepEqual((await rufen('auflisten',{bereich:'diskussionen',status:'entschieden',projekt:'Prüfprojekt'})).eintraege.map(f=>f.id),[frage.id])
  await rufen('entscheidung_aufheben',{id:frage.id})
  await rufen('diskussion_umschalten',{id:frage.id,abgeschlossen:true})

  const artikel=await rufen('artikel_erstellen',{titel:'Anleitung',inhalt:'Eins zwei drei zwei'})
  const {stand}=await rufen('lesen',{bereich:'artikel',id:artikel.id})
  await scheitert('artikel_bearbeiten',{id:artikel.id,stand,ersetzungen:[{alt:'zwei',neu:'2'}]},/2-mal/)
  await rufen('artikel_bearbeiten',{id:artikel.id,stand,ersetzungen:[{alt:'Eins',neu:'$& und 1'}]})
  await rufen('feedback_erstellen',{art:'wunsch',titel:'Mehr Prüfungen',inhalt:'Bitte'})
  await rufen('feedback_abschliessen',{id:'Mehr Prüfungen',erledigt:true})
  await rufen('nachricht_senden',{an:'Sara König',inhalt:'Hallo'})
  assert.equal((await rufen('lesen',{bereich:'gespraeche',id:'Sara König'})).nachrichten.eintraege.at(-1).inhalt,'Hallo')
  assert.equal((await rufen('profil_bearbeiten',{ort:'Halle',beitrag:'Prüfen'})).ort,'Halle')
  await rufen('profil_bearbeiten',{github:'@kim',telefon:'+49 30 1234567'})
  await scheitert('profil_bearbeiten',{telefon:'12'},/5 bis 15 Ziffern/)
  assert.deepEqual((await rufen('profil_bearbeiten',{telefon:''})).kontakt,{github:'https://github.com/kim'})
  assert.deepEqual((await rufen('profil_ansehen')).kontakt,{github:'https://github.com/kim'})
  assert.deepEqual((await rufen('lesen',{bereich:'mitglieder',id:u.konto.name})).kontakt,{github:'https://github.com/kim'})

  const {daten}=await u.stand()
  assert.equal(daten.aufgaben.find(a=>a.id===aufgabe.id).inhalt,'Neu')
  assert.equal(daten.dokumente.find(d=>d.id===artikel.id).fassungen.at(-1).inhalt,'$& und 1 zwei drei zwei')
  assert.equal(daten.fragen.find(f=>f.id===frage.id).verlauf.length,3)
  assert.deepEqual(daten.teams.find(x=>x.id===team.id).mitglieder,['Kim Beispiel','Sara König'])
  assert.equal(daten.feedback.at(-1).erledigt,true)
  for (const name of ['einladungslink_abrufen','zugaenge_auflisten']) await scheitert(name,{},/lokale Prototyp/)
})

test('Gruppengespräche bleiben von Direktnachrichten getrennt',async t=>{
  const u=await starten(t)
  await u.anmelden()
  const {rufen,scheitert}=await mcp(t,u.ort,u.konfiguration,{MITTE_SCHREIBEN:'1'}), {daten,version}=await u.stand()
  const andere=daten.konten.filter(k=>k.status==='aktiv' && k.name!==u.konto.name).slice(0,2).map(k=>k.name)
  daten.nachrichten.push({id:randomUUID(),an:andere,von:u.konto.name,zeit:Date.now(),inhalt:'Nur in der Runde',gelesen:[]})
  assert.equal((await u.schreiben(daten,version)).status,200)
  const texte=async id=>(await rufen('lesen',{bereich:'gespraeche',id})).nachrichten.eintraege.map(n=>n.inhalt)
  assert.deepEqual(await texte(andere.join(', ')),['Nur in der Runde'])
  for (const name of andere) assert.ok(!(await texte(name)).includes('Nur in der Runde'))
  assert.deepEqual((await rufen('suchen',{suche:'Nur in der Runde'})).eintraege.map(e=>e.mit),[[...andere].sort()])
  await scheitert('lesen',{bereich:'gespraeche',id:'Unbekannt, '+andere[0]},/Unbekannt/)
  // Reihenfolge und eigener Name ändern nichts daran, wer zur Gruppe gehört.
  const antwort=await rufen('nachricht_senden',{an:['ich',...[...andere].reverse()].join(', '),inhalt:'Zweite in der Runde'})
  assert.deepEqual(antwort.an,[...andere].sort())
  assert.equal(antwort.link,(await rufen('lesen',{bereich:'gespraeche',id:andere.join(', ')})).link)
  assert.deepEqual(await texte(andere.join(', ')),['Nur in der Runde','Zweite in der Runde'])
  assert.deepEqual(await rufen('nachrichten_gelesen',{von:andere.join(', ')}),{markiert:0,weiterhin_ungelesen:0})
  await scheitert('nachricht_senden',{an:'ich',inhalt:'Hallo'},/nicht selbst/)
  const gruppe=(id,von,an)=>({id,von,an,zeit:1,inhalt:'x',gelesen:[]})
  const alles={ich:'A',profil:{persoenlich:{gruppen:{eins:1}}},daten:{nachrichten:[
    gruppe('eins','B',['A','C']),gruppe('zwei','C',['B','A']),gruppe('drei','A',['C','B']),gruppe('vier','B',['C','D']),gruppe('fünf','B','A')]}}
  assert.deepEqual(gespraeche(alles,'').map(({mit,nachrichten,ungelesen,link})=>({mit,nachrichten,ungelesen,link})),[
    {mit:['B','C'],nachrichten:3,ungelesen:1,link:'/os/nachrichten/gruppe-eins'},
    {mit:'B',nachrichten:1,ungelesen:1,link:'/os/nachrichten/mitglied-B'}])
})

test('Eigene Beiträge lassen sich gezielt schreiben und korrigieren',async t=>{
  const u=await starten(t)
  await u.anmelden()
  const {rufen,scheitert}=await mcp(t,u.ort,u.konfiguration,{MITTE_SCHREIBEN:'1'})
  const {id}=await rufen('diskussion_starten',{titel:'Welcher Weg?'})
  await rufen('beitrag_schreiben',{id,inhalt:'Erster'})
  await rufen('beitrag_schreiben',{id,inhalt:'Zweiter',antwort_auf:1})
  await scheitert('beitrag_schreiben',{id,inhalt:'Ins Leere',antwort_auf:3},/Beitrag 3 gibt es nicht/)
  const lesen=async(bereich,id)=>{
    const e=await rufen('lesen',{bereich,id})
    return (e.beitraege.eintraege??e.kommentare.eintraege)
  }
  const [erster,zweiter]=await lesen('diskussionen',id), vorher=(await u.stand()).daten.fragen.find(f=>f.id===id)
  assert.deepEqual([erster.antwort_auf,zweiter.antwort_auf],[undefined,1])
  const korrektur={bereich:'diskussionen',id,beitrag:2,stand:zweiter.stand}
  await scheitert('beitrag_korrigieren',{...korrektur,inhalt:'Zweiter'},/bereits diesen Inhalt/)
  await scheitert('beitrag_korrigieren',{...korrektur,inhalt:' '},/leer/)
  await scheitert('beitrag_korrigieren',{...korrektur,beitrag:1,inhalt:'Verwechselt'},/inzwischen geändert/)
  await rufen('beitrag_korrigieren',{...korrektur,inhalt:'Zweiter, genauer'})
  await scheitert('beitrag_korrigieren',{...korrektur,inhalt:'Mit altem Stand'},/inzwischen geändert/)
  const nachher=(await u.stand()).daten.fragen.find(f=>f.id===id)
  assert.deepEqual(nachher,{...vorher,beitraege:[vorher.beitraege[0],{...vorher.beitraege[1],inhalt:'Zweiter, genauer',bearbeitet:true}]})
  await rufen('diskussion_umschalten',{id,abgeschlossen:true})
  await scheitert('beitrag_korrigieren',{...korrektur,stand:(await lesen('diskussionen',id))[1].stand,inhalt:'Zu spät'},/abgeschlossen/)

  const {daten}=await u.stand(), fremde=daten.fragen.find(f=>!f.verlauf.length && f.beitraege.some(b=>b.person!==u.konto.name))
  const nummer=fremde.beitraege.findIndex(b=>b.person!==u.konto.name)+1, beitrag=(await lesen('diskussionen',fremde.id))[nummer-1]
  assert.equal(beitrag.stand,undefined)
  await scheitert('beitrag_korrigieren',{bereich:'diskussionen',id:fremde.id,beitrag:nummer,stand:'x',inhalt:'Untergeschoben'},/nur eigene/)

  const artikel=(await rufen('artikel_erstellen',{titel:'Mit Kommentar',inhalt:'Text'})).id, aufgabe=(await rufen('aufgabe_erstellen',{titel:'Mit Kommentar'})).id
  const feedback=(await rufen('feedback_erstellen',{art:'wunsch',titel:'Mit Kommentar',inhalt:'Text'})).id
  for (const [bereich,id] of Object.entries({artikel,aufgaben:aufgabe,feedback})) {
    await rufen('kommentieren',{bereich,id,inhalt:'Alt'})
    const e=(await rufen('lesen',{bereich,id})).kommentare.eintraege.at(-1)
    await rufen('beitrag_korrigieren',{bereich,id,beitrag:e.nummer,stand:e.stand,inhalt:'Neu'})
    const danach=(await rufen('lesen',{bereich,id})).kommentare.eintraege.at(-1)
    assert.deepEqual([danach.inhalt,danach.bearbeitet,danach.zeit],['Neu',true,e.zeit],bereich)
  }
})

test('KI-Apps können weiterhin antworten und Beiträge bewerten, ohne Umfragestimmen zu erhalten oder zu ändern',async t=>{
  const u=await starten(t)
  const {daten,version}=await u.stand()
  const id=randomUUID(),umfrage={optionen:['Vormittags','Nachmittags'],mehrfach:false,ohneNamen:true,frist:null}
  daten.fragen.unshift({id,umfrage,titel:'Wann treffen wir uns?',person:u.konto.name,grund:'',zeit:Date.now(),projekt:'',entwurf:'',verlauf:[],beitraege:[]})
  assert.equal((await u.schreiben(daten,version)).status,200)
  await u.anmelden()
  const {rufen}=await mcp(t,u.ort,u.konfiguration,{MITTE_SCHREIBEN:'1'})
  await rufen('beitrag_schreiben',{id,inhalt:'Ich kann an beiden Terminen.'})
  await rufen('stimme_setzen',{id,beitrag:0,stimme:'dafuer'})
  const f=await rufen('lesen',{bereich:'diskussionen',id})
  assert.equal(f.eigene_stimme,'dafuer')
  assert.equal(f.umfrage,undefined)
  assert.deepEqual((await u.stand()).daten.fragen.find(f=>f.id===id).umfrage,umfrage)
})

test('Diskussionen lassen sich merken und abonnieren',async t=>{
  const u=await starten(t)
  await u.anmelden()
  const {rufen,scheitert}=await mcp(t,u.ort,u.konfiguration,{MITTE_SCHREIBEN:'1'}), {daten}=await u.stand()
  const {id}=daten.fragen.find(f=>f.person!==u.konto.name && f.beitraege.every(b=>b.person!==u.konto.name))
  const zustand=async()=>{
    const {gemerkt,abonniert}=await rufen('lesen',{bereich:'diskussionen',id})
    return {gemerkt,abonniert}
  }
  const gespeicherte=async()=>(await rufen('auflisten',{bereich:'diskussionen',gemerkt:true})).eintraege.map(f=>f.id)
  assert.deepEqual(await zustand(),{gemerkt:false,abonniert:false})
  assert.deepEqual(await gespeicherte(),[])
  await scheitert('diskussion_verfolgen',{id},/mindestens ein Feld/)
  const {gemerkt,abonniert,link}=await rufen('diskussion_verfolgen',{id,gemerkt:true,abonniert:true})
  assert.deepEqual({gemerkt,abonniert},{gemerkt:true,abonniert:true})
  assert.ok(link.endsWith('/'+id))
  assert.deepEqual(await zustand(),{gemerkt:true,abonniert:true})
  assert.deepEqual(await gespeicherte(),[id])
  await rufen('diskussion_verfolgen',{id,gemerkt:false})
  assert.deepEqual(await zustand(),{gemerkt:false,abonniert:true})
  assert.deepEqual(await gespeicherte(),[])
  // Eigene Diskussionen sind abonniert, bis die Person das beendet.
  const eigene=await rufen('diskussion_starten',{titel:'Meine Frage'})
  assert.equal((await rufen('lesen',{bereich:'diskussionen',id:eigene.id})).abonniert,true)
  assert.equal((await rufen('diskussion_verfolgen',{id:eigene.id,abonniert:false})).abonniert,false)
  await scheitert('auflisten',{bereich:'aufgaben',gemerkt:true},/filtern/)
})

test('Gleichzeitige Änderungen gehen nicht verloren',async t=>{
  const u=await starten(t)
  await u.anmelden()
  const {rufen}=await mcp(t,u.ort,u.konfiguration,{MITTE_SCHREIBEN:'1'})
  await rufen('ueberblick')
  // Jemand anderes speichert, nachdem der Agent gelesen hat.
  const {daten,version}=await u.stand()
  daten.projekte[0].titel='Fremde Änderung'
  assert.equal((await u.schreiben(daten,version)).status,200)
  await Promise.all([1,2,3].map(n=>rufen('aufgabe_erstellen',{titel:'Gleichzeitig '+n})))
  const danach=(await u.stand()).daten
  assert.equal(danach.projekte[0].titel,'Fremde Änderung')
  const neue=danach.aufgaben.filter(a=>a.titel.startsWith('Gleichzeitig'))
  assert.equal(new Set(neue.map(a=>a.nummer)).size,3)
})

test('Nur echte Bilder werden hochgeladen',async t=>{
  const u=await starten(t)
  await u.anmelden()
  const {scheitert}=await mcp(t,u.ort,u.konfiguration,{MITTE_SCHREIBEN:'1'}), geheim=join(u.konfiguration,'schluessel.png')
  await writeFile(geheim,'kein Bild, sondern ein Schlüssel')
  const vorher=(await u.stand()).version
  await scheitert('aufgabe_erstellen',{titel:'x',dateien:[geheim]},/kein passendes Format/)
  await scheitert('aufgabe_erstellen',{titel:'x',dateien:['favicon.png']},/vollständigen Pfad/)
  await scheitert('aufgabe_erstellen',{titel:'x',inhalt:'![a](datei:2)',dateien:[pfad]},/datei:2/)
  assert.equal((await u.stand()).version,vorher)
})

test('Die Bibliothek funktioniert online und mit der mitgelieferten Fassung',async()=>{
  const eintrag={titel:'Studie A',quelle:'Institut',sprache:'de',format:'Studie',themen:['ki'],einordnung:'Über Arbeit',datum:'2026-12-01',url:'https://example.org/a/'}
  const online=bibliothek(async url=>new Response(url.endsWith('.csv')?'datum_utc,startseite,gesamt\n2026-12-21,3,5\n2026-12-22,4,6\n':JSON.stringify([eintrag])))
  assert.equal((await online.suchen({suche:'arbeit',thema:'KI'})).eintraege[0].titel,'Studie A')
  assert.ok((await online.suchen({thema:'quatsch'})).moeglich.themen.includes('ki'))
  assert.deepEqual(await online.vorschlagen({url:'http://www.example.org/a',was:'x'}),{bereits_vorhanden:'Studie A'})
  const {link}=await online.vorschlagen({url:'https://example.org/b?x=1&y=2',was:'Etwas'})
  assert.match(new URL(link).searchParams.get('body'),/x=1&y=2/)
  assert.deepEqual((await online.besuche(1)).tage,[{datum_utc:'2026-12-22',startseite:4,gesamt:6}])
  const offline=bibliothek(async()=>{ throw new Error('kein Netz') })
  const {gesamt,hinweis}=await offline.suchen({})
  assert.ok(gesamt>50)
  assert.match(hinweis,/Offline/)
  await assert.rejects(offline.besuche(),/nicht erreichbar/)
})

test('Roadmap mit offenen Aufgaben, stabiler Zuordnung und Schutz vor veralteten Änderungen',async t=>{
  const u=await starten(t)
  await u.anmelden()
  const {rufen,scheitert}=await mcp(t,u.ort,u.konfiguration,{MITTE_SCHREIBEN:'1',MITTE_RELEASES:'1'})
  const projekt='Plattform',auftrag={projekt,version:'v0.4',titel:'Besser zusammenarbeiten'}
  const {release}=await rufen('release_erstellen',auftrag)
  assert.equal(release.status,'geplant')
  await scheitert('release_erstellen',auftrag,/bereits/)
  await scheitert('release_erstellen',{...auftrag,version:'v0.5',datum:'2027-02-29'},/./)
  const {id}=await rufen('aufgabe_erstellen',{projekt,titel:'Termin finden',release:release.version})
  const lesen=()=>rufen('roadmap',{projekt})
  const plan=await lesen()
  assert.equal(plan.releases[0].offene_aufgaben[0].link,u.ort+'/os/aufgabe/'+id)
  assert.equal(plan.link,u.ort+'/os/aufgaben/roadmap/werkstatt')
  assert.equal(plan.releases[0].gesamt,1)
  const aendern={projekt,id:release.id,stand:release.stand,status:'entwicklung',datum:'2027-03-01',version:'v0.4.1'}
  await rufen('release_bearbeiten',aendern)
  await scheitert('release_bearbeiten',{...aendern,status:'pausiert'},/geändert/)
  assert.equal((await rufen('lesen',{bereich:'aufgaben',id})).release,'v0.4.1')
  await rufen('aufgabe_bearbeiten',{id,status:'fertig'})
  const nachher=(await lesen()).releases[0]
  assert.equal(nachher.erledigt,1)
  assert.equal(nachher.offen,0)
  assert.equal(nachher.datum,aendern.datum)
  await rufen('aufgabe_bearbeiten',{id,status:'abgelehnt'})
  assert.equal((await lesen()).releases[0].gesamt,0)
  const alt=await mcp(t,u.ort,u.konfiguration,{MITTE_SCHREIBEN:'1'})
  assert.equal((await alt.rufen('roadmap',{projekt})).releases.length,1)
  await assert.rejects(alt.roh('release_erstellen',auftrag),/not found/)
})

test('Umfragen über den lokalen MCP in allen sechs Bereichen und mit getrennten Freigaben',async t=>{
  const u=await starten(t)
  await u.anmelden()
  const {rufen,scheitert,client}=await mcp(t,u.ort,u.konfiguration,{MITTE_SCHREIBEN:'1',MITTE_UMFRAGEN:'1',MITTE_PRIVATE_UMFRAGEN:'1'})
  const optionen=['Berlin','Hamburg'],frist=new Date(Date.now()+3600000).toISOString()
  const umfrage={optionen,titel:'Wo treffen wir uns?',mehrfach:true}
  const {id}=await rufen('diskussion_starten',{titel:'Erster Termin?',umfrage:{optionen,frist}})
  await rufen('beitrag_schreiben',{id,umfrage})
  const a=await rufen('aufgabe_erstellen',{titel:'Orte vergleichen',umfrage})
  await rufen('kommentieren',{bereich:'aufgaben',id:a.id,umfrage:{...umfrage,ohne_namen:true}})
  for (const an of ['Lea Wagner','Lea Wagner, Jonas Weber']) await rufen('nachricht_senden',{an,umfrage})
  assert.equal((await rufen('umfragen_auflisten',{frist_bis:frist})).gesamt,1)
  const liste=await rufen('umfragen_auflisten')
  assert.equal(liste.gesamt,4)
  assert.equal(liste.eintraege[0].id,id)
  const chats=await rufen('umfragen_auflisten',{bereich:'gespraeche'})
  assert.equal(chats.gesamt,2)
  assert.ok(chats.eintraege.every(e=>e.link.startsWith(u.ort+'/os/nachrichten/')))
  for (const e of [...liste.eintraege,...chats.eintraege]) {
    const ergebnis=await rufen('umfrage_lesen',{id:e.id})
    assert.equal(ergebnis.teilnahmen,0)
    assert.deepEqual(ergebnis.optionen.map(w=>w.text),optionen)
    assert.equal('personen' in ergebnis.optionen[0],!e.ohne_namen)
  }
  assert.ok(!(await client.listTools()).tools.some(w=>w.name==='umfrage_abstimmen'))
  await scheitert('umfrage_lesen',{id,auswahl:[0]},/./)
  await scheitert('umfrage_lesen',{id:'../morgen'},/gefunden/)
  await scheitert('aufgabe_bearbeiten',{id:a.id,umfrage},/bereits/)
  await scheitert('kommentieren',{bereich:'artikel',id:a.id,umfrage},/Aufgabenkommentare/)
  await scheitert('beitrag_schreiben',{id,umfrage:{...umfrage,frist:'2020-01-01T10:00:00Z'}},/Zukunft/)
  await scheitert('beitrag_schreiben',{id,umfrage:{...umfrage,optionen:['Ja',' ja ']}},/./)
  await rufen('diskussion_umschalten',{id,abgeschlossen:true})
  assert.equal((await rufen('umfragen_auflisten')).gesamt,2)
  assert.equal((await rufen('umfragen_auflisten',{status:'beendet'})).gesamt,2)
  const nurGemeinsam=await mcp(t,u.ort,u.konfiguration,{MITTE_UMFRAGEN:'1',MITTE_SCHREIBEN:'1'})
  await nurGemeinsam.scheitert('umfrage_lesen',{id:chats.eintraege[0].id},/gefunden/)
  await nurGemeinsam.scheitert('nachricht_senden',{an:'Lea Wagner',umfrage},/./)
  const nachricht=async app=>(await app('lesen',{bereich:'gespraeche',id:'Lea Wagner'})).nachrichten.eintraege.at(-1)
  assert.equal((await nachricht(nurGemeinsam.rufen)).umfrage,undefined)
  assert.ok((await nachricht(rufen)).umfrage.id.startsWith('nachrichten/'))
  const alt=await mcp(t,u.ort,u.konfiguration,{MITTE_SCHREIBEN:'1'})
  await assert.rejects(alt.roh('umfragen_auflisten'),/not found/)
  await alt.scheitert('nachricht_senden',{an:'Lea Wagner',inhalt:'Keine Nachricht',umfrage},/./)
  assert.ok(!(await alt.rufen('automationen')).vorschlaege.some(v=>v.auftrag.includes('umfragen_auflisten')))
  assert.ok((await rufen('automationen')).vorschlaege.some(v=>v.auftrag.includes('umfragen_auflisten')))
})
