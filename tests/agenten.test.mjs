import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { agentendienst, lokaleAuftraege, Auftragsfehler } from '../apps/api/agenten.mjs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { agentenmedien, medienPruefen } from '../apps/api/agentenmedien.mjs'
import { boatProbe, fertig } from './boat-probe.mjs'
import { inBoat, aenderungen, einspielen, fortsetzen, vorbereiten as quellenLaden, loeschungPruefen, zugaengePruefen, kostengrenze } from '../apps/api/boat.mjs'
import { aufnehmen, tor, vorschauStarten } from '../apps/api/boat-vorschau.mjs'
import { boatZugang } from '../apps/api/boat-zugang.mjs'
import auftragswunsch from '../apps/web/auftragswunsch.js'

test('Nur eine neue, direkte Anrede startet einen Auftrag. Der Text ist frei.',()=>{
  const {anrede,marke,aufgabe}=auftragswunsch
  assert.deepEqual(anrede('@ mitte'),{agent:undefined,anweisung:''})
  assert.deepEqual(anrede('  @Mitte Claude Code: Schreibe die Einladung.'),{agent:'claude',anweisung:'Schreibe die Einladung.'})
  assert.deepEqual(anrede('@mitte erstelle einen Prototyp'),{agent:undefined,anweisung:'erstelle einen Prototyp'})
  assert.equal(anrede('@mitte pi\nPrüfe die Suche').agent,'pi')
  assert.equal(auftragswunsch.standard,'claude')
  for (const wert of ['','@mitte.de','hallo@mitte.de','Das Beispiel @mitte','> @mitte','[@mitte](/os/mitglieder/1)','`@mitte`','@mitteilung','@mittest','@mitte-x','    @mitte','\t@mitte',false])
    assert.deepEqual([anrede(wert),marke(wert)],[null,null])
  assert.deepEqual(marke('@mitte codex Teste'),{von:0,bis:6})
  assert.deepEqual(marke('\n @ Mitte: Teste'),{von:2,bis:9})
  assert.equal(aufgabe({titel:'@mitte Ein Test',inhalt:'Neu'},{titel:'@mitte Ein Test',inhalt:'Alt'}),null)
  assert.equal(aufgabe({titel:'Test',inhalt:'@mitte codex'},{titel:'Test',inhalt:'Alt'}).agent,'codex')
})

const durchlauf=async (probe,agent='pi',abbruch=new AbortController(),pruefen=async()=>{})=>{
  const auftrag={agent,kennung:randomUUID(),titel:'Tastatur',inhalt:'Suche öffnen',anweisung:'Teste $(touch /tmp/erfunden)'}
  const staende=[]
  const ergebnis=await inBoat({...probe.optionen,auftrag,token:'pruefung',pruefen,signal:abbruch.signal,melden:async stand=>staende.push(stand)})
  assert.deepEqual(probe.fehlerliste,[])
  return {ergebnis,staende,auftrag}
}
for (const agent of ['pi','claude','codex']) test(agent+' empfängt nur die Aufgabe in einer einzelnen abgeschotteten VM',async()=>{
  const p=boatProbe({loeschung:'pending'})
  const {ergebnis,staende,auftrag}=await durchlauf(p,agent)
  assert.deepEqual(ergebnis,{stand:'pruefen',antwort:p.antwort,patch:p.patch,geaendert:true,loeschung:'geloescht'})
  assert.equal(p.starts().length,1)
  const [vm]=p.starts()
  assert.equal(vm.headers['Idempotency-Key'],auftrag.kennung)
  assert.equal(vm.url.searchParams.get('org'),'personal')
  assert.equal(vm.daten.snapshots,false)
  assert.equal(vm.daten.monitoring,false)
  // noEnv würde auch den Modellzugang zurückhalten. Die Umgebung wird stattdessen vorher geprüft.
  assert.equal(vm.daten.noEnv,undefined)
  assert.equal(vm.daten.environment,'mitte')
  assert.ok(p.aufrufe.findIndex(a=>a.pfad==='/environments')<p.aufrufe.indexOf(vm))
  assert.ok(p.aufrufe.findIndex(a=>a.daten?.command===zugaengePruefen)<p.aufrufe.findIndex(a=>a.pfad==='/prompt'))
  assert.equal(vm.daten.network.inbound,'boat-only')
  assert.equal(vm.daten.type,'small')
  assert.equal(vm.daten.ttlSeconds,900)
  assert.deepEqual(staende,['startet','richtetEin','arbeitet','sichert','entfernt'])
  assert.equal(p.aufgaben().length,1)
  assert.equal(p.aufgaben()[0].provider,agent)
  assert.match(p.aufgaben()[0].prompt,/Tastatur/)
  assert.ok(p.aufgaben()[0].prompt.endsWith('Persönlicher Auftrag\n'+auftrag.anweisung))
  for (const a of p.aufrufe.filter(a=>a.pfad==='/commands')) assert.doesNotMatch(a.daten.command,/touch/)
  assert.ok(p.aufrufe.findIndex(a=>a.pfad==='/network')<p.aufrufe.findIndex(a=>a.pfad==='/prompt'))
  assert.equal(p.aufrufe.find(a=>a.method==='DELETE').headers['X-Ascii-Confirm-Delete'],'bx_23456789')
  assert.match(p.aufrufe.at(-1).pfad,/deletion-operations/)
  assert.throws(()=>aenderungen('$(date)'))
})

test('Ohne Guthaben, freie Starts oder Schutzfunktionen startet keine VM',async()=>{
  for (const fall of [{nextStartDollars:1},{nextStartDollars:null},{canStart:false},{subscriptionRemainingSeconds:null},{subscriptionRemainingSeconds:899},{features:[]},{teamId:'firma'}]) {
    const p=boatProbe({fehler:({pfad})=>pfad==='/limits' && Response.json({canStart:true,nextStartDollars:0,subscriptionRemainingSeconds:5000,
      features:[{key:'networkControls',available:true},{key:'aiProxy',available:true}],...fall})})
    assert.equal((await durchlauf(p)).ergebnis.stand,'fehler')
    assert.equal(p.starts().length,0)
  }
})
test('Nach der Inklusivzeit zahlt das Boat-Guthaben höchstens 5 Cent pro Auftrag',async()=>{
  assert.equal(kostengrenze,0.05)
  const wallet={balanceDollars:20},overagePrices={vmHourDollars:0.036}
  const faelle=[
    // Rest der Inklusivzeit, übrige Angaben, startet, Vorschau bis zum Ende
    [0,{wallet,overagePrices},true,true],
    [1200,{wallet,overagePrices},true,true],
    [4800,{},true,true],
    // Ohne Guthaben endet die Vorschau mit der Inklusivzeit.
    [1200,{wallet:{balanceDollars:0},overagePrices},true,false],
    [1200,{},true,false],
    [0,{wallet:{balanceDollars:0.02},overagePrices},false],
    [0,{wallet:{balanceDollars:-3},overagePrices},false],
    [0,{wallet:null,overagePrices},false],
    [0,{wallet},false],
    [0,{wallet,overagePrices:{vmHourDollars:0}},false],
    [0,{wallet,overagePrices:{vmHourDollars:0.08}},false],
    // Ein Startaufpreis zählt mit, auch wenn noch Inklusivzeit übrig ist.
    [0,{wallet,overagePrices,nextStartDollars:0.03},false],
    [9000,{wallet,overagePrices,nextStartDollars:0.03},false],
    [0,{wallet,overagePrices,teamId:'firma'},false]
  ]
  for (const [rest,mehr,startet,ganz] of faelle) {
    const p=boatProbe({fehler:({pfad})=>pfad==='/limits' && Response.json({canStart:true,nextStartDollars:0,subscriptionRemainingSeconds:rest,
      features:['networkControls','aiProxy'].map(key=>({key,available:true})),...mehr})})
    let ende
    const ergebnis=await inBoat({...p.optionen,token:'pruefung',signal:new AbortController().signal,pruefen:async()=>{},melden:async()=>{},
      halten:async(_e,{kontingentende})=>{ende=kontingentende},auftrag:{agent:'claude',kennung:randomUUID(),titel:'Suche',inhalt:'',anweisung:''}})
    const fall=JSON.stringify([rest,mehr])
    assert.equal(p.starts().length,Number(startet),fall)
    assert.equal(ergebnis.stand,startet?'pruefen':'fehler',fall)
    if (startet) {
      assert.equal(p.starts()[0].daten.ttlSeconds,4800)
      assert.equal(ende===Infinity,ganz,fall)
    } else assert.match(ergebnis.hinweis,/Boat/)
  }
})
test('Abbruch, ungeklärte Netzsperre, Anbieterausfall und leere Antworten beenden die VM ohne Erfolgsmeldung',async()=>{
  for (const pfad of ['/commands','/network','/prompt','/events','/prompts/abf8a280-066b-46c2-9fb5-83daecfc2eee']) {
    const p=boatProbe({fehler:a=>a.pfad===pfad && (pfad==='/network'?Response.json({network:{mode:'allow',status:'enforced'}}):
      pfad==='/events'?Response.json({events:[]}):Response.json({error:{code:'provider_not_configured',message:'Privater Anbietertext'}},{status:400}))})
    const {ergebnis}=await durchlauf(p)
    assert.equal(ergebnis.stand,'fehler')
    assert.doesNotMatch(JSON.stringify(ergebnis),/Privater Anbietertext/)
    assert.equal(ergebnis.loeschung,'geloescht')
    if (['/network','/commands'].includes(pfad)) assert.equal(p.aufgaben().length,0)
  }
  const abbruch=new AbortController()
  const p=boatProbe({blockieren:({pfad})=>{ if (pfad==='/sandboxes') abbruch.abort() }})
  assert.equal((await durchlauf(p,'pi',abbruch)).ergebnis.stand,'abgebrochen')
  assert.equal(p.aufrufe.at(-1).method,'DELETE')
  assert.equal(p.aufgaben().length,0)
})
test('Eine ungeschützte oder fehlende Umgebung startet keine VM',async()=>{
  const effective={passSecrets:false,passGithub:false,passSandboxCredentials:false}
  for (const umgebung of [{name:'base'},{safeForThirdParties:false},{proxyAiCredentials:false},{effective:undefined},
    ...Object.keys(effective).map(k=>({effective:{...effective,[k]:true}}))]) {
    const p=boatProbe({umgebung})
    const {ergebnis}=await durchlauf(p)
    assert.equal(ergebnis.stand,'fehler')
    assert.match(ergebnis.hinweis,/Umgebung „mitte“/)
    assert.equal(p.starts().length,0)
  }
})
test('Eine beim Start geänderte Umgebung oder ein ungeschützter Modellzugang verhindert die Übergabe',async()=>{
  for (const p of [boatProbe({umgebung:{latestVersionNumber:3}}),
    boatProbe({fehler:({daten})=>daten?.command===zugaengePruefen && Response.json({success:true,exitCode:1,stdout:''})})]) {
    const {ergebnis}=await durchlauf(p)
    assert.equal(ergebnis.stand,'fehler')
    assert.match(ergebnis.hinweis,/nicht übermittelt/)
    assert.equal(p.aufgaben().length,0)
    assert.equal(ergebnis.loeschung,'geloescht')
  }
})
test('Die Zugangsprüfung in der VM lässt nur Platzhalter für den KI-Proxy zu',async()=>{
  const home=await mkdtemp(join(tmpdir(),'mitte-zugang-'))
  const lauf=env=>spawnSync('bash',['-c',zugaengePruefen],{env:{PATH:process.env.PATH,HOME:home,...env},encoding:'utf8'})
  const proxy='http://192.0.2.1:7080/api/aiproxy/'
  try {
    for (const env of [{},{CLAUDE_CODE_OAUTH_TOKEN:'erfunden',ANTHROPIC_BASE_URL:proxy+'anthropic'},{OPENAI_API_KEY:'erfunden',OPENAI_BASE_URL:proxy+'openai'}])
      assert.equal(lauf(env).status,0)
    for (const env of [{CLAUDE_CODE_OAUTH_TOKEN:'erfunden'},{ANTHROPIC_API_KEY:'erfunden',ANTHROPIC_BASE_URL:'https://api.anthropic.com'},{OPENAI_API_KEY:'erfunden'}]) {
      const r=lauf(env)
      assert.equal(r.status,1)
      assert.doesNotMatch(r.stdout+r.stderr,/erfunden/)
    }
    await mkdir(join(home,'.config/gh'),{recursive:true})
    await writeFile(join(home,'.config/gh/hosts.yml'),'')
    assert.equal(lauf({}).status,1)
  } finally { await rm(home,{recursive:true}) }
})
test('Eine Ablehnung des Modellanbieters wird erklärt, ohne seinen Text weiterzugeben',async()=>{
  let abfragen
  for (const [error,hinweis,modellzugang] of [
    ['400 {"message":"You\'re out of extra usage. Add more at claude.ai/settings/usage","request_id":"req_geheim"}',/Extra usage/,undefined],
    ['No API key found for anthropic. req_geheim',/keinen gültigen Modellzugang/,'fehlt'],
    ['Unbekannter Fehler req_geheim',/keine bestätigte Antwort/,undefined]]) {
    // Beim ersten Abruf fehlt der Grund noch.
    abfragen=0
    const p=boatProbe({fehler:({pfad})=>pfad.startsWith('/prompts/')?
      Response.json({promptRun:{status:'failed',done:true,promptId:'abf8a280-066b-46c2-9fb5-83daecfc2eee',sandboxId:'bx_23456789'}}):
      pfad==='/events' && Response.json({events:[{type:'prompt',taskId:'abf8a280-066b-46c2-9fb5-83daecfc2eee',data:{status:'failed',error:abfragen++?error:undefined}}]})})
    const {ergebnis}=await durchlauf(p)
    assert.equal(ergebnis.stand,'fehler')
    assert.match(ergebnis.hinweis,hinweis)
    assert.equal(ergebnis.modellzugang,modellzugang)
    assert.doesNotMatch(JSON.stringify(ergebnis),/req_geheim/)
    assert.equal(ergebnis.loeschung,'geloescht')
  }
})
test('Ein nicht verbundener Agent führt zur Anmeldung, auch wenn Boat das in einem anderen Gespräch meldet',async()=>{
  const taskId='abf8a280-066b-46c2-9fb5-83daecfc2eee'
  const antwort=(taskId,content)=>({type:'response',taskId,conversationId:'anderes',data:{content}})
  for (const [ereignis,hinweis,modellzugang] of [
    [antwort(taskId,'NO_CREDENTIALS: No ChatGPT subscription connected. req_geheim'),/keinen gültigen Modellzugang/,'fehlt'],
    [antwort(taskId,'Der Text nennt NO_CREDENTIALS: nur nebenbei.'),/keine bestätigte Antwort/,undefined],
    [antwort('fremd','NO_CREDENTIALS: Anderer Auftrag'),/keine bestätigte Antwort/,undefined]]) {
    const p=boatProbe({fehler:({pfad,url})=>pfad.startsWith('/prompts/')?
      Response.json({promptRun:{status:'failed',done:true,promptId:taskId,sandboxId:'bx_23456789'}}):
      pfad==='/events' && Response.json({events:url.searchParams.has('conversation')?[]:[ereignis]})})
    const {ergebnis}=await durchlauf(p,'codex')
    assert.equal(ergebnis.stand,'fehler')
    assert.match(ergebnis.hinweis,hinweis)
    assert.equal(ergebnis.modellzugang,modellzugang)
    assert.doesNotMatch(JSON.stringify(ergebnis),/req_geheim/)
    assert.equal(ergebnis.loeschung,'geloescht')
  }
})
test('Ein Nutzungslimit fordert nicht zur Anmeldung auf',async()=>{
  const p=boatProbe({fehler:({pfad})=>pfad==='/events' && Response.json({events:[
    {type:'usage_limit',taskId:'abf8a280-066b-46c2-9fb5-83daecfc2eee',data:{limitType:'five_hour',provider:'claude'}}
  ]})})
  const {ergebnis}=await durchlauf(p,'claude')
  assert.match(ergebnis.hinweis,/Nutzungslimit/)
  assert.equal(ergebnis.modellzugang,undefined)
})
test('Ohne oder mit abgelaufener Anmeldung entsteht kein Prüfergebnis',async()=>{
  const p=boatProbe({fehler:({pfad})=>pfad==='/events' && Response.json({events:[
    {type:'usage_limit',taskId:'abf8a280-066b-46c2-9fb5-83daecfc2eee',data:{limitType:'auth_expiry',provider:'claude'}}
  ]})})
  const {ergebnis}=await durchlauf(p,'claude')
  assert.equal(ergebnis.stand,'fehler')
  assert.match(ergebnis.hinweis,/keinen gültigen Modellzugang/)
  assert.equal(ergebnis.modellzugang,'fehlt')
  assert.equal(ergebnis.loeschung,'geloescht')
})

test('Eine verlorene Startantwort verwendet dieselbe Kennung. Blockierte Löschungen bleiben sichtbar.',async()=>{
  let erster=true
  const p=boatProbe({loeschung:'blocked',fehler:({pfad})=>{if (pfad==='/sandboxes' && erster) { erster=false; throw new Error() }}})
  const {ergebnis}=await durchlauf(p)
  assert.equal(p.starts().length,2)
  assert.deepEqual(p.starts()[0],p.starts()[1])
  assert.equal(ergebnis.loeschung,'ausstehend')
  assert.equal(await loeschungPruefen('pruefung','bx_23456789',ergebnis.loeschvorgang,p.optionen.abrufen),true)
  assert.equal(await loeschungPruefen('pruefung','bx_23456788',ergebnis.loeschvorgang,p.optionen.abrufen),false)
  assert.equal(p.aufrufe.filter(a=>a.method==='DELETE').length,1)
})
test('Ein beschränkter Zugang bestätigt die Löschung über denselben Vorgang',async()=>{
  const vorgang='bdop_'+'1'.repeat(32)
  let anfragen=0
  const antwort=(status,id=vorgang)=>Response.json({operation:{id,status,targetId:'bx_23456789'}})
  const gesperrt=folge=>boatProbe({fehler:({pfad,method})=>{
    if (pfad.startsWith('/deletion-operations/')) return Response.json({code:'api_key_sandbox_forbidden'},{status:403})
    if (!pfad && method==='DELETE') return folge(++anfragen)
  }})
  const p=gesperrt(i=>antwort(i<3?'processing':'completed'))
  assert.equal((await durchlauf(p)).ergebnis.loeschung,'geloescht')
  assert.equal(anfragen,3)
  // Ein anderer Vorgang oder ein offener Stand gilt nicht als Bestätigung.
  assert.equal(await loeschungPruefen('pruefung','bx_23456789',vorgang,gesperrt(()=>antwort('completed','bdop_'+'2'.repeat(32))).optionen.abrufen),false)
  assert.equal(await loeschungPruefen('pruefung','bx_23456789',vorgang,gesperrt(()=>antwort('processing')).optionen.abrufen),false)
  assert.equal(await loeschungPruefen('pruefung','bx_23456789',vorgang,gesperrt(()=>antwort('completed')).optionen.abrufen),true)
})
test('Die Vorschau startet nach dem Ergebnis mit geschütztem Link und endet mit der Löschung',async()=>{
  const p=boatProbe(),reihenfolge=[]
  const lauf=(probe,mehr={})=>inBoat({...probe.optionen,token:'pruefung',signal:new AbortController().signal,pruefen:async()=>{},
    auftrag:{agent:'claude',kennung:randomUUID(),titel:'Suche',inhalt:'',anweisung:''},melden:async()=>{},halten:async()=>{},...mehr})
  let offen
  const r=await lauf(p,{melden:async s=>reihenfolge.push(s),halten:async(ergebnis,o)=>{
    offen=o
    reihenfolge.push('offen')
    assert.equal(ergebnis.patch,p.patch)
    assert.equal(p.aufrufe.some(a=>a.method==='DELETE'),false)
  }})
  assert.deepEqual(reihenfolge,['startet','richtetEin','arbeitet','sichert','vorschau','offen'])
  assert.deepEqual(r.aufnahme,{vorher:'unvollstaendig',nachher:'vollstaendig'})
  assert.equal(r.loeschung,'geloescht')
  assert.equal(offen.link,`https://box-probe-${tor}.on.boat.dev/os/aufgaben/roadmap?_token=geheimer-link&_generation=1`)
  assert.doesNotMatch(JSON.stringify(r),/geheimer-link/)
  assert.deepEqual(p.aufrufe.find(a=>a.pfad==='/host').daten,{port:tor,title:'MITTE Vorschau'})
  assert.equal(p.starts()[0].daten.ttlSeconds,4800)
  assert.ok(p.aufrufe.findIndex(a=>a.daten?.mode==='deny')<p.aufrufe.findIndex(a=>a.pfad==='/host'))
  // Ein offener, fremder oder fehlender Link wird nicht angeboten. Das Ergebnis bleibt erhalten.
  for (const antwort of [{url:`https://box-probe-${tor}.on.boat.dev?_token=x`,isProtected:false},{url:'https://example.org?_token=x',isProtected:true},
    {url:`https://box-probe-${tor}.on.boat.dev`,isProtected:true},{}]) {
    const q=boatProbe({fehler:({pfad})=>pfad==='/host' && Response.json(antwort)})
    const e=await lauf(q,{halten:async()=>assert.fail('Kein Link erwartet')})
    assert.equal(e.stand,'pruefen')
    assert.equal(e.vorschaufehler,true)
    assert.equal(e.patch,q.patch)
    assert.equal(e.loeschung,'geloescht')
  }
  const kaputt=boatProbe({fehler:({daten})=>daten?.command===vorschauStarten('f'.repeat(40)) && Response.json({success:true,exitCode:1,stdout:''})})
  assert.equal((await lauf(kaputt)).stand,'pruefen')
  // Pfade und Angaben aus der VM sind ungeprüft.
  for (const start of ['//example.org','/os/../anmelden','https://example.org',7]) {
    let link
    const q=boatProbe({fehler:({daten})=>daten?.command===aufnehmen && Response.json({success:true,exitCode:0,stdout:JSON.stringify({start,nachher:'<b>'})})})
    const e=await lauf(q,{halten:async(_,o)=>{link=new URL(o.link)}})
    assert.equal(link.pathname,'/os/')
    assert.equal(e.aufnahme,'ohne')
  }
  assert.throws(()=>vorschauStarten('$(date)'))
})
test('Die Vorschau endet auf Wunsch, beim nächsten Auftrag und beim Beenden des Dienstes',async t=>{
  const db=new DatabaseSync(':memory:')
  db.exec('CREATE TABLE zugang(id INTEGER PRIMARY KEY);INSERT INTO zugang VALUES (1),(2)')
  const probe=boatProbe(),dienst=agentendienst(lokaleAuftraege(db),probe.optionen)
  t.after(async()=>{ await dienst.schliessen(); db.close() })
  const profil={id:1,name:'Kim'},id=randomUUID()
  let aufgabe={id,titel:'Suche',inhalt:'',kommentare:[]}
  const senden=async()=>{
    const neu={...aufgabe,kommentare:[...aufgabe.kommentare,{person:'Kim',inhalt:'@mitte pi Weiter'}]},kennung=randomUUID()
    const lauf=dienst.vorbereiten(db,profil,{kennung,aufgabe:id,agent:'pi'},{aufgaben:[aufgabe]},{aufgaben:[neu]},()=>{})
    aufgabe=neu
    dienst.starten(lauf)
    return fertig(async()=>(await dienst.lesen(profil,id)).find(a=>a.kennung===kennung))
  }
  const beenden=(p,kennung)=>dienst.anfrage({profil:p,req:{method:'POST',headers:{'x-mitte-profil':String(p.id)}},url:new URL('http://127.0.0.1/api/agenten/abbrechen?kennung='+kennung),
    pruefen:async()=>{},json:d=>d,senden:s=>s})
  const geloescht=async kennung=>{
    for (let i=0;i<50;i++) {
      const a=(await dienst.lesen(profil,id)).find(a=>a.kennung===kennung)
      if (a.loeschung==='geloescht') return a
      await new Promise(r=>setTimeout(r,10))
    }
    assert.fail('Die Vorschau ist nicht beendet.')
  }
  const a=await senden()
  assert.ok(a.live.link)
  assert.equal(await beenden({id:2},a.kennung),404)
  assert.deepEqual(await beenden(profil,a.kennung),{abgebrochen:true})
  const ende=await geloescht(a.kennung)
  assert.equal(ende.live,undefined)
  assert.equal(ende.stand,'pruefen')
  const b=await senden(),c=await senden()
  assert.equal((await geloescht(b.kennung)).live,undefined)
  assert.ok(c.live.link)
  await dienst.schliessen()
  assert.equal((await dienst.lesen(profil,id)).find(x=>x.kennung===c.kennung).loeschung,'geloescht')
  // Nach einem Absturz fehlt der Beleg für die Löschung.
  const d=JSON.parse(db.prepare('SELECT daten FROM agentenauftrag WHERE kennung=?').get(c.kennung).daten)
  delete d.loeschung
  db.prepare('UPDATE agentenauftrag SET daten=? WHERE kennung=?').run(JSON.stringify({...d,live:{bis:Date.now()+1e6}}),c.kennung)
  const nach=(await dienst.lesen(profil,id)).find(x=>x.kennung===c.kennung)
  assert.equal(nach.live,undefined)
  assert.equal(nach.loeschung,'ungewiss')
})
test('Ein Folgeauftrag setzt das eigene letzte Ergebnis mit Patch, Antwort und Anweisungen fort',async t=>{
  const db=new DatabaseSync(':memory:')
  db.exec('CREATE TABLE zugang(id INTEGER PRIMARY KEY);INSERT INTO zugang VALUES (1),(2)')
  let ladefehler=false
  const probe=boatProbe({fehler:({daten})=>ladefehler && daten?.command===einspielen && Response.json({success:true,exitCode:1,stdout:''})})
  const dienst=agentendienst(lokaleAuftraege(db),probe.optionen)
  const beiLea=agentendienst(lokaleAuftraege(db),{...probe.optionen,lokal:{konto:2,token:'pruefung'}})
  t.after(async()=>{ await dienst.schliessen(); await beiLea.schliessen(); db.close() })
  const id=randomUUID(),kim={id:1,name:'Kim'},lea={id:2,name:'Lea'}
  let aufgabe={id,titel:'Suche',inhalt:'',kommentare:[]}
  const senden=async(inhalt,mehr={},profil=kim)=>{
    const d=profil===kim?dienst:beiLea
    const neu={...aufgabe,kommentare:[...aufgabe.kommentare,{person:profil.name,inhalt}]},kennung=randomUUID()
    const lauf=d.vorbereiten(db,profil,{kennung,aufgabe:id,agent:'claude',...mehr},{aufgaben:[aufgabe]},{aufgaben:[neu]},()=>{})
    aufgabe=neu
    const vorher=probe.aufrufe.length
    d.starten(lauf)
    const a=await fertig(async()=>(await d.lesen(profil,id)).find(a=>a.kennung===kennung))
    const aufrufe=probe.aufrufe.slice(vorher)
    return {a,befehle:aufrufe.map(x=>x.daten?.command),aufrufe,prompt:aufrufe.find(x=>x.pfad==='/prompt')?.daten.prompt}
  }
  const erster=await senden('@mitte Erste Anweisung')
  assert.equal(erster.a.vorgaenger,undefined)
  assert.ok(erster.befehle.includes(quellenLaden))
  assert.doesNotMatch(erster.prompt,/Folgeauftrag/)
  // Ohne Angabe gilt das letzte Ergebnis. So senden auch KI-Apps.
  const zweiter=await senden('@mitte Zweite Anweisung')
  assert.equal(zweiter.a.vorgaenger,erster.a.kennung)
  assert.ok(zweiter.befehle.includes(fortsetzen('f'.repeat(40))))
  const einspiel=zweiter.aufrufe.findIndex(x=>x.daten?.command===einspielen)
  assert.equal(zweiter.aufrufe[einspiel].daten.stdin,probe.patch)
  assert.ok(zweiter.aufrufe.findIndex(x=>x.daten?.mode==='deny')<einspiel)
  assert.ok(einspiel<zweiter.aufrufe.findIndex(x=>x.pfad==='/prompt'))
  assert.match(zweiter.prompt,/"bisherige_anweisungen":\["Erste Anweisung"\]/)
  assert.ok(zweiter.prompt.includes(JSON.stringify(probe.antwort)))
  assert.ok(zweiter.prompt.endsWith('Persönlicher Auftrag\nZweite Anweisung'))
  const dritter=await senden('@mitte Dritte Anweisung',{vorgaenger:zweiter.a.kennung})
  assert.match(dritter.prompt,/\["Erste Anweisung","Zweite Anweisung"\]/)
  const neu=await senden('@mitte Neu',{vorgaenger:null})
  assert.equal(neu.a.vorgaenger,undefined)
  assert.ok(neu.befehle.includes(quellenLaden) && !neu.befehle.includes(einspielen))
  assert.doesNotMatch(neu.prompt,/Erste Anweisung/)
  // Fremde und unbekannte Ergebnisse gelangen in keine VM.
  const starts=probe.starts().length
  for (const [profil,vorgaenger] of [[lea,erster.a.kennung],[kim,randomUUID()]]) {
    const {a}=await senden('@mitte Weiter',{vorgaenger},profil)
    assert.equal(a.stand,'fehler')
    assert.match(a.hinweis,/nicht mehr verfügbar/)
  }
  assert.equal(probe.starts().length,starts)
  assert.equal((await senden('@mitte Eigener Auftrag',{},lea)).a.vorgaenger,undefined)
  assert.throws(()=>dienst.vorbereiten(db,kim,{kennung:randomUUID(),aufgabe:id,agent:'claude',vorgaenger:erster.a.kennung},
    {aufgaben:[aufgabe]},{aufgaben:[{...aufgabe,inhalt:'@mitte Neu beschrieben'}]},()=>{}),Auftragsfehler)
  // Lässt sich der Patch nicht übernehmen, erhält der Agent nichts.
  ladefehler=true
  const kaputt=await senden('@mitte Weiter')
  assert.equal(kaputt.prompt,undefined)
  assert.match(kaputt.a.hinweis,/nicht übernehmen/)
  ladefehler=false
  // Ein gescheiterter Lauf ist keine Grundlage. Es zählt das letzte brauchbare Ergebnis.
  assert.equal((await senden('@mitte Noch einmal')).a.vorgaenger,neu.a.kennung)
  assert.throws(()=>fortsetzen('$(date)'))
})
test('Der übernommene Patch ergibt mit Git wieder dieselben Dateien und verlässt den Ordner nicht',async t=>{
  const home=await mkdtemp(join(tmpdir(),'mitte-folge-'))
  t.after(()=>rm(home,{recursive:true}))
  const sh=(command,input)=>spawnSync('bash',['-c',command],{cwd:home,input,encoding:'utf8'})
  const anlegen='rm -rf mitte-os && git init -q mitte-os && cd mitte-os && git config user.email kim@example.invalid && git config user.name Kim && printf "alt\\n" > a.txt && printf "weg\\n" > b.txt && git add . && GIT_AUTHOR_DATE="2026-01-01T00:00Z" GIT_COMMITTER_DATE="2026-01-01T00:00Z" git commit -qm Start && git rev-parse HEAD'
  const basis=sh(anlegen).stdout.trim()
  await writeFile(join(home,'mitte-os/a.txt'),'Grüße  \n')
  await writeFile(join(home,'mitte-os/bild.png'),Buffer.from([0,1,2,255,0,7]))
  await writeFile(join(home,'mitte-os/neu.txt'),'neu')
  await rm(join(home,'mitte-os/b.txt'))
  const patch=sh(aenderungen(basis)).stdout
  assert.match(patch,/GIT binary patch/)
  assert.equal(sh(anlegen).stdout.trim(),basis)
  assert.equal(sh(einspielen,patch).status,0)
  assert.equal(sh(aenderungen(basis)).stdout,patch)
  assert.equal(await readFile(join(home,'mitte-os/a.txt'),'utf8'),'Grüße  \n')
  for (const ziel of ['../raus.txt','.git/hooks/pre-commit'])
    assert.notEqual(sh(einspielen,`diff --git a/${ziel} b/${ziel}\nnew file mode 100755\n--- /dev/null\n+++ b/${ziel}\n@@ -0,0 +1 @@\n+x\n`).status,0)
})
test('Die Vorschau übernimmt nur passende Medien und feste Pfade innerhalb der Grenzen',async()=>{
  const bild=await readFile(new URL('../apps/web/medien/favicon.png',import.meta.url))
  const aufrufe=[]
  const lang=Buffer.concat([bild,Buffer.alloc(131072)])
  const r=await agentenmedien(async befehl=>{
    aufrufe.push(befehl)
    if (befehl===medienPruefen) return 'vorher.png 9999999\nnachher.png '+lang.length+'\nnachher.mp4 5\nablauf.mp4 5\n../../geheim 1\n'
    if (befehl.includes('nachher.png')) return (befehl.includes('skip=0')?lang.subarray(0,131072):lang.subarray(131072)).toString('base64')
    return Buffer.from('fünf').toString('base64')
  })
  assert.equal(aufrufe.length,4)
  assert.ok(aufrufe.every(b=>!/geheim|if=\S*ablauf/.test(b)))
  assert.equal(r.vorschau,true)
  assert.equal(r.medienfehler,true)
  assert.deepEqual(Object.keys(r.medien),['nachher.png'])
  assert.deepEqual(Buffer.from(r.medien['nachher.png'],'base64'),lang)
  assert.deepEqual(await agentenmedien(async()=>''),{})
})
test('Nur eine selbst gesendete Anrede gilt. Private Ergebnisse bleiben beim Konto und doppelte Eingaben starten einmal.',async t=>{
  const db=new DatabaseSync(':memory:')
  db.exec('CREATE TABLE zugang(id INTEGER PRIMARY KEY);INSERT INTO zugang VALUES (1),(2)')
  const probe=boatProbe(),ablage=lokaleAuftraege(db),dienst=agentendienst(ablage,probe.optionen)
  t.after(async()=>{ await dienst.schliessen(); db.close() })
  const profil={id:1,name:'Kim'},alt={id:randomUUID(),titel:'Suche',inhalt:'Aufgabe',kommentare:[{person:'Lea',inhalt:'Privater Testkommentar'}]}
  const neu={...alt,kommentare:[...alt.kommentare,{person:'Kim',inhalt:'@mitte codex Beheben'}]}
  const feld={kennung:randomUUID(),aufgabe:alt.id,agent:'codex'}
  const vorbereiten=(p=profil,vor=alt,nach=neu,f=feld)=>dienst.vorbereiten(db,p,f,{aufgaben:[vor]},{aufgaben:[nach]},()=>{})
  assert.throws(()=>vorbereiten({id:2,name:'Lea'}),Auftragsfehler)
  assert.throws(()=>vorbereiten({...profil,freigabe:42,rechte:['mitte.schreiben']}),Auftragsfehler)
  assert.throws(()=>vorbereiten(profil,neu,neu),Auftragsfehler)
  assert.throws(()=>vorbereiten(profil,alt,{...neu,inhalt:'Fremder Text'}),Auftragsfehler)
  assert.throws(()=>vorbereiten(profil,alt,neu,{...feld,agent:'pi'}),Auftragsfehler)
  const lauf=vorbereiten()
  assert.equal(probe.starts().length,0)
  dienst.starten(lauf)
  assert.throws(()=>vorbereiten(),Auftragsfehler)
  const a=await fertig(async()=>(await dienst.lesen(profil,alt.id))[0])
  assert.equal(a.stand,'pruefen')
  // Der Link bleibt im Arbeitsspeicher. KI-Apps erfahren nur, bis wann die Vorschau offen ist.
  assert.match(a.live.link,/geheimer-link/)
  assert.doesNotMatch(db.prepare('SELECT daten FROM agentenauftrag').get().daten,/geheimer-link/)
  const app={...profil,freigabe:1,rechte:['mitte.schreiben','mitte.agenten']}
  assert.deepEqual((await dienst.lesen(app,alt.id))[0].live,{bis:a.live.bis})
  assert.equal(probe.aufrufe.filter(x=>x.method==='DELETE').length,0)
  assert.equal(a.patch,undefined)
  assert.equal(a.geaendert,true)
  assert.equal((await dienst.lesen(profil,alt.id,a.kennung))[0].patch,probe.patch)
  assert.deepEqual(await dienst.lesen({id:2},alt.id,a.kennung),[])
  await assert.rejects(dienst.lesen({...profil,freigabe:1,rechte:['mitte.schreiben']},alt.id),{status:403})
  assert.throws(()=>vorbereiten(),Auftragsfehler)
  assert.equal(probe.starts().length,1)
  assert.doesNotMatch(probe.aufgaben()[0].prompt,/Privater Testkommentar|Lea|Kim/)
})
test('OAuth bindet Freigabe und Rückkehr an Konto, Sitzung, Aussteller und einmaligen Nachweis',async()=>{
  const p={id:1,kennung:'erste',generation:1}
  const ziel='https://mitte.example.org'
  const anfragen=[]
  let scope
  const zugang=boatZugang({client:'app',geheimnis:'probe',abrufen:async(url,{body})=>{
    anfragen.push({url,body})
    return Response.json({access_token:'probe',refresh_token:'widerruf',scope,expires_in:3600})
  }})
  const link=new URL(zugang.anmelden(p,ziel)),s=link.searchParams
  scope=s.get('scope')
  assert.doesNotMatch(scope,/environment\.(?!read )|billing|sandbox\.delete /)
  assert.doesNotMatch(link.toString(),/probe/)
  const rueckkehr=new URL(s.get('redirect_uri')+'?code=erfunden&state='+s.get('state'))
  const pruefen=async()=>{}
  assert.equal(await zugang.verbinden(p,rueckkehr,pruefen),false)
  rueckkehr.searchParams.set('iss','https://boat.dev')
  assert.equal(await zugang.verbinden({...p,kennung:'andere'},rueckkehr,pruefen),false)
  assert.equal(await zugang.verbinden({...p,id:2},rueckkehr,pruefen),false)
  assert.equal(anfragen.length,0)
  assert.equal(await zugang.verbinden(p,rueckkehr,pruefen),true)
  assert.equal(await zugang.verbinden(p,rueckkehr,pruefen),false)
  assert.equal(createHash('sha256').update(anfragen[0].body.get('code_verifier')).digest('base64url'),s.get('code_challenge'))
  assert.equal(zugang.stand(p).verbunden,true)
  assert.equal(zugang.stand({...p,generation:2}).verbunden,false)
  assert.equal(await zugang.trennen(p),true)
  assert.match(anfragen.at(-1).url,/revoke$/)
  assert.equal(zugang.stand(p).verbunden,false)
})
