import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { readFile, readdir } from 'node:fs/promises'
import { createHash, randomUUID } from 'node:crypto'
import { Client, StreamableHTTPClientTransport, UnauthorizedError } from '@modelcontextprotocol/client'
import { boatProbe, fertig } from './boat-probe.mjs'
import { pruefdienst } from './pruefumgebung.mjs'
import { sitzungPruefen } from '../apps/staging/daten.mjs'
import { mcpZugang } from '../apps/staging/mcp-zugang.mjs'
import { beiAnmeldung, fassung } from '../apps/staging/teilnahme.mjs'

const ziel='https://ki.example.org/mitte'
const nachweis='a'.repeat(43)
const pruefwert=createHash('sha256').update(nachweis).digest('base64url')
async function starten(t,testbetrieb=false,boat) {
  const netz=createServer().listen(0,'127.0.0.1')
  await once(netz,'listening')
  const {port}=netz.address()
  await new Promise(ok=>netz.close(ok))
  const u=await pruefdienst(t,{port,testbetrieb,boat})
  const {ort,pool}=u
  for (const name of ['Kim','Kai']) {
    const uid=randomUUID()
    u.konten.set(uid,uid)
    u.faktoren.add(uid)
    await pool.query("INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES($1,$2,$3,$4)",[name.toLowerCase()+'@example.org',name,uid,beiAnmeldung({meinungen:fassung})])
  }
  async function anmelden(id) {
    const b=u.browser()
    const {rows:[k]}=await pool.query('SELECT mail,uid FROM mitte.konto WHERE id=$1',[id])
    await b('/anmelden',{mail:k.mail,passwort:k.uid})
    assert.equal((await b('/zweiter-faktor',{code:'123456'})).status,303)
    return b
  }
  const b=await anmelden(1)
  const post=(pfad,daten,typ='form',headers={})=>fetch(ort+pfad,{method:'POST',
    headers:typ==='form'?headers:{...headers,'Content-Type':'application/json'},
    body:typ==='form'?new URLSearchParams(daten):JSON.stringify(daten)})
  const registrieren=(redirect_uris,mehr={})=>post('/oauth/register',{redirect_uris,...mehr},'json')
  const {client_id}=await (await registrieren([ziel])).json()
  assert.ok(client_id)
  const starten=(mehr={})=>b('/oauth/authorize?'+new URLSearchParams({response_type:'code',client_id,redirect_uri:ziel,
    state:'test',code_challenge_method:'S256',code_challenge:pruefwert,resource:ort+'/mcp',...mehr}))
  async function erlauben(wahl={},mehr={}) {
    const weg=(await starten(mehr)).headers.get('location')
    const html=await (await b(weg)).text()
    assert.match(html,/ki\.example\.org/)
    const r=await b('/oauth/freigabe',{nummer:weg.split('/').at(-1),aktion:'erlauben',...wahl})
    assert.equal(r.status,303)
    const parameter=new URL(r.headers.get('location')).searchParams
    assert.equal(parameter.get('iss'),ort)
    assert.equal(parameter.get('state'),'test')
    return parameter.get('code')
  }
  const token=(code,mehr={})=>post('/oauth/token',{grant_type:'authorization_code',code,code_verifier:nachweis,redirect_uri:ziel,client_id,...mehr})
  const erneuern=refresh_token=>post('/oauth/token',{client_id,grant_type:'refresh_token',refresh_token})
  const gueltig=async schluessel=>(await fetch(ort+'/mcp',{headers:{authorization:'Bearer '+schluessel}})).status===405
  async function verbinden(wahl={},mehr={}) {
    const daten=await (await token(await erlauben(wahl,mehr))).json()
    const c=new Client({name:'test',version:'1'})
    await c.connect(new StreamableHTTPClientTransport(new URL(ort+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+daten.access_token}}}))
    t.after(()=>c.close())
    const rufen=(name,werte={})=>c.callTool({name,arguments:werte})
    return {c,rufen,...daten}
  }
  return {...u,briefe:u.post,anmelden,b,post,registrieren,client_id,starten,erlauben,token,erneuern,gueltig,verbinden}
}

test('Der MCP-Client entdeckt den Dienst, verbindet sich per OAuth und erhält nur die bestätigten Werkzeuge',async t=>{
  const u=await starten(t)
  const provider={
    redirectUrl:ziel,clientMetadata:{redirect_uris:[ziel],token_endpoint_auth_method:'none',grant_types:['authorization_code','refresh_token'],response_types:['code']},
    clientInformation(){return this.info},saveClientInformation(info){this.info=info},
    tokens(){return this.werte},saveTokens(t){this.werte=t},
    saveCodeVerifier(n){this.n=n},codeVerifier(){return this.n},
    redirectToAuthorization(url){this.url=url},
    saveAuthorizationServerUrl(s){this.s=s},authorizationServerUrl(){return this.s},
    saveResourceUrl(r){this.r=r},resourceUrl(){return this.r},
    saveDiscoveryState(d){this.d=d},discoveryState(){return this.d}
  }
  const transport=new StreamableHTTPClientTransport(new URL(u.ort+'/mcp'),{authProvider:provider})
  await assert.rejects(new Client({name:'test',version:'1'}).connect(transport),UnauthorizedError)
  assert.equal(provider.url.origin,u.ort)
  const weg=(await u.b(provider.url.pathname+provider.url.search)).headers.get('location')
  assert.match(weg,/^\/os\/verbinden\//)
  await u.b(weg)
  const r=await u.b('/oauth/freigabe',{nummer:weg.split('/').at(-1),aktion:'erlauben'})
  await transport.finishAuth(new URL(r.headers.get('location')).searchParams)
  const c=new Client({name:'test',version:'1'})
  await c.connect(new StreamableHTTPClientTransport(new URL(u.ort+'/mcp'),{authProvider:provider}))
  t.after(()=>c.close())
  assert.ok((await c.listTools()).tools.every(w=>w.annotations.readOnlyHint))
  const {prompts}=await c.listPrompts()
  assert.deepEqual(prompts.map(p=>p.name).sort(),['automationen','diskussionen','fahrplan','mithelfen','morgenueberblick'])
  const einstieg=await c.getPrompt({name:'automationen'})
  assert.match(einstieg.messages[0].content.text,/ohne meine Zustimmung/)
  const antwort=await c.callTool({name:'ueberblick',arguments:{}})
  assert.equal(JSON.parse(antwort.content[0].text).ich.name,'Kim')
})

test('Keine Freigabe mit Browser-Cookie allein, falscher Rückgabe, fremder Sitzung oder fehlendem Nachweis',async t=>{
  const u=await starten(t)
  assert.equal((await u.b('/mcp')).status,401)
  for (const uri of ['http://fremd.example.org','https:pfad',ziel+'?code=alt',ziel+'#innen','https://name@beispiel.org']) {
    assert.equal((await u.registrieren([uri])).status,400)
  }
  for (const f of [{redirect_uri:ziel+'x'},{resource:u.ort+'/falsch'},{code_challenge_method:'plain'},{scope:'mitte.lesen admin'}]) {
    assert.equal((await u.starten(f)).status,400)
  }
  const weg=(await u.starten()).headers.get('location'), nummer=weg.split('/').at(-1)
  assert.equal((await u.browser()(weg)).headers.get('location'),'/anmelden?weiter='+encodeURIComponent(weg))
  await u.b(weg)
  const kai=await u.anmelden(2)
  assert.equal((await kai('/oauth/freigabe',{nummer,aktion:'erlauben'})).status,403)
  const r=await u.b('/oauth/freigabe',{nummer,aktion:'abbrechen',morgen:'ja'})
  assert.equal(new URL(r.headers.get('location')).searchParams.get('error'),'access_denied')
  assert.equal((await u.b('/oauth/freigabe',{nummer,aktion:'erlauben'})).status,400)
  const code=await u.erlauben()
  assert.equal((await u.token(code,{code_verifier:'b'.repeat(43)})).status,400)
  assert.equal((await u.token(code,{redirect_uri:ziel+'x'})).status,400)
  assert.equal((await u.token(code,{resource:'https://example.org/mcp'})).status,400)
  const {access_token}=await (await u.token(code)).json()
  assert.ok(await u.gueltig(access_token))
  assert.equal((await u.token(code)).status,400)
  assert.ok(!await u.gueltig(access_token))
  assert.deepEqual((await u.pool.query('SELECT persoenlich FROM mitte.konto WHERE id=1')).rows[0].persoenlich,{})
})

test('Der einmalige Freigabecode gilt nie als Erneuerungsschlüssel',async t=>{
  const u=await starten(t)
  const code=await u.erlauben()
  assert.equal((await u.token(code)).status,200)
  assert.equal((await u.erneuern(code)).status,400)
})

test('Widerruf nach einer verlorenen Erneuerungsantwort beendet auch den Nachfolger',async t=>{
  const u=await starten(t)
  const a=await u.verbinden()
  const b=await (await u.erneuern(a.refresh_token)).json()
  await u.post('/oauth/revoke',{client_id:u.client_id,token:a.refresh_token})
  assert.ok(!await u.gueltig(b.access_token))
  assert.equal((await u.erneuern(a.refresh_token)).status,400)
})

test('Werkzeuge, private Nachrichten und Schreibrecht sind je Freigabe getrennt',async t=>{
  const u=await starten(t)
  const mit=await u.verbinden({schreiben:'ja',nachrichten:'ja',morgen:'ja'})
  const werkzeuge=(await mit.c.listTools()).tools
  const aufgabe=werkzeuge.find(w=>w.name==='aufgabe_erstellen')
  assert.ok(aufgabe)
  assert.ok(!aufgabe.inputSchema.properties.dateien)
  assert.ok(!werkzeuge.some(w=>w.name==='zugang_aendern' || w.name==='einladungslink_abrufen'))
  assert.ok((await mit.rufen('aufgabe_erstellen',{titel:'Foto',dateien:['/tmp/probe.png']})).isError)
  assert.match((await mit.rufen('aufgabe_erstellen',{titel:'Testen'})).content[0].text,/MIT-01/)
  assert.ok((await mit.rufen('aufgabe_bearbeiten',{id:'MIT-01',status:'arbeit'})).isError)
  assert.match((await mit.rufen('aufgabe_bearbeiten',{id:'MIT-01',status:'arbeit',person:'ich'})).content[0].text,/MIT-01/)
  assert.ok((await mit.rufen('aufgabe_bearbeiten',{id:'MIT-01',person:''})).isError)
  assert.match((await mit.rufen('nachricht_senden',{an:'Kai',inhalt:'NurfürKai'})).content[0].text,/gesendet/)
  assert.match((await mit.rufen('suchen',{suche:'NurfürKai'})).content[0].text,/NurfürKai/)
  const privat=await u.verbinden({nachrichten:'ja'})
  assert.ok((await privat.c.listTools()).tools.every(w=>w.annotations.readOnlyHint))
  assert.match((await privat.rufen('suchen',{suche:'NurfürKai'})).content[0].text,/NurfürKai/)
  const gemeinsam=await u.verbinden({schreiben:'ja'})
  assert.ok(!(await gemeinsam.c.listTools()).tools.some(w=>w.name==='nachricht_senden'))
  assert.match((await gemeinsam.rufen('aufgabe_erstellen',{titel:'Gemeinsam testen'})).content[0].text,/MIT-02/)
  assert.doesNotMatch((await gemeinsam.rufen('suchen',{suche:'NurfürKai'})).content[0].text,/NurfürKai/)
  const ohne=await u.verbinden({schreiben:'ja'},{scope:'mitte.lesen'})
  assert.ok((await ohne.c.listTools()).tools.every(w=>w.annotations.readOnlyHint))
  assert.doesNotMatch((await ohne.rufen('suchen',{suche:'NurfürKai'})).content[0].text,/NurfürKai/)
  assert.ok((await ohne.rufen('auflisten',{bereich:'gespraeche'})).isError)
  assert.match((await ohne.rufen('automationen')).content[0].text,/08:00/)
  assert.match((await ohne.rufen('morgenueberblick')).content[0].text,/Berlin/)
  assert.equal((await u.pool.query("SELECT persoenlich#>'{mail,morgen}' AS aktiv FROM mitte.konto WHERE id=1")).rows[0].aktiv,true)
  const liste=await (await u.b('/os/verbindungen')).text()
  const id=liste.match(/name="id" value="([^"]+)"/)[1]
  await (await u.anmelden(2))('/oauth/trennen',{id})
  assert.ok(await u.gueltig(ohne.access_token))
  await u.b('/oauth/trennen',{id})
  assert.ok(!await u.gueltig(ohne.access_token))
  assert.ok(await u.gueltig(mit.access_token))
  await u.b('/abmelden',{})
  assert.ok(await u.gueltig(mit.access_token))
  assert.match((await mit.rufen('aufgabe_erstellen',{titel:'Nach dem Abmelden'})).content[0].text,/MIT-03/)
  assert.ok((await u.erneuern(mit.refresh_token)).ok)
})

test('Nutzung verlängert auf 90 Tage, ohne Nutzung endet die Freigabe',async t=>{
  const u=await starten(t)
  const a=await u.verbinden()
  const tage=async()=>(await u.pool.query('SELECT extract(epoch FROM bis-now())/86400 AS n FROM mitte.mcp_verbindung')).rows[0].n
  assert.ok(Math.abs(await tage()-90)<0.001)
  await u.pool.query("UPDATE mitte.mcp_verbindung SET bis=now()+interval '1 day'")
  const b=await (await u.erneuern(a.refresh_token)).json()
  assert.ok(Math.abs(await tage()-90)<0.001)
  await u.pool.query("UPDATE mitte.mcp_verbindung SET bis=now()-interval '1 second'")
  assert.ok(!await u.gueltig(b.access_token))
  assert.equal((await u.erneuern(b.refresh_token)).status,400)
})

test('Eine Kontosperre und jede neue Generation des Kontos beenden alle Verbindungen',async t=>{
  const u=await starten(t)
  await u.pool.query('UPDATE mitte.konto SET verwaltung=true WHERE id=2')
  const kai=await u.anmelden(2)
  const a=await u.verbinden()
  assert.equal((await kai('/verwaltung',{aktion:'sperren',id:'1'})).status,303)
  assert.equal((await u.pool.query('SELECT 1 FROM mitte.mcp_verbindung')).rowCount,0)
  await kai('/verwaltung',{aktion:'aktivieren',id:'1'})
  assert.ok(!await u.gueltig(a.access_token))
  assert.equal((await u.erneuern(a.refresh_token)).status,400)
  // Auch wenn die vorherige Anwendung nur die Generation erhöht, gilt der Zugang nicht mehr.
  const b=await u.anmelden(1)
  const weg=(await b('/oauth/authorize?'+new URLSearchParams({response_type:'code',client_id:u.client_id,redirect_uri:ziel,
    code_challenge_method:'S256',code_challenge:pruefwert}))).headers.get('location')
  await b(weg)
  const r=await b('/oauth/freigabe',{nummer:weg.split('/').at(-1),aktion:'erlauben'})
  const c=await (await u.token(new URL(r.headers.get('location')).searchParams.get('code'))).json()
  assert.ok(await u.gueltig(c.access_token))
  await u.pool.query('UPDATE mitte.konto SET generation=generation+1 WHERE id=1')
  assert.ok(!await u.gueltig(c.access_token))
  assert.equal((await u.erneuern(c.refresh_token)).status,400)
})

test('Erneuerung ersetzt den Zugang, späte Wiederholung und Widerruf beenden ihn',async t=>{
  const u=await starten(t)
  const a=await u.verbinden()
  const b=await (await u.erneuern(a.refresh_token)).json()
  assert.ok(await u.gueltig(b.access_token))
  assert.ok(!await u.gueltig(a.access_token))
  // Eine verlorene Antwort darf die App kurz darauf noch einmal abholen.
  const nochmal=await (await u.erneuern(a.refresh_token)).json()
  assert.equal(nochmal.refresh_token,b.refresh_token)
  assert.equal(nochmal.access_token,b.access_token)
  assert.ok(nochmal.expires_in>3500 && nochmal.expires_in<=3600)
  await u.pool.query("UPDATE mitte.mcp_verbindung SET gueltig=gueltig-interval '61 seconds'")
  assert.equal((await u.erneuern(a.refresh_token)).status,400)
  assert.ok(!await u.gueltig(b.access_token))
  const d=await u.verbinden(), e=await (await u.erneuern(d.refresh_token)).json()
  assert.ok((await u.erneuern(e.refresh_token)).ok)
  // Der Nachfolger wurde bereits verwendet. Damit endet die Nachsicht für den ersten Schlüssel.
  assert.equal((await u.erneuern(d.refresh_token)).status,400)
  assert.equal((await u.erneuern(e.refresh_token)).status,400)
  const c=await u.verbinden()
  await u.post('/oauth/revoke',{client_id:u.client_id,token:c.refresh_token})
  assert.ok(!await u.gueltig(c.access_token))
})
test('Programme mit eigenem Geheimnis verwenden das angemeldete Verfahren und können Rechte verkleinern',async t=>{
  const u=await starten(t)
  for (const art of ['client_secret_post','client_secret_basic']) {
    const {client_id,client_secret}=await (await u.registrieren([ziel],{token_endpoint_auth_method:art})).json()
    const code=await u.erlauben({schreiben:'ja'},{client_id})
    const tauschen=daten=>art==='client_secret_post'
      ? u.post('/oauth/token',{client_id,client_secret,...daten})
      : u.post('/oauth/token',daten,'form',{Authorization:'Basic '+Buffer.from(client_id+':'+client_secret).toString('base64')})
    assert.equal((await u.token(code,{client_id})).status,401)
    const start=await (await tauschen({code,code_verifier:nachweis,redirect_uri:ziel,grant_type:'authorization_code'})).json()
    assert.match(start.scope,/mitte.schreiben/)
    const erneuern=(refresh_token,scope)=>tauschen({refresh_token,scope,grant_type:'refresh_token'})
    const neu=await (await erneuern(start.refresh_token,'mitte.lesen')).json()
    assert.equal(neu.scope,'mitte.lesen')
    assert.equal((await erneuern(neu.refresh_token,'mitte.lesen mitte.schreiben')).status,400)
    assert.ok(await u.gueltig(neu.access_token))
  }
})

test('Parallele Erneuerungen erhalten denselben Zugang',async t=>{
  const u=await starten(t)
  const {refresh_token}=await u.verbinden()
  const zwei=await Promise.all([u.erneuern(refresh_token),u.erneuern(refresh_token)])
  assert.deepEqual(zwei.map(r=>r.status),[200,200])
  const [a,b]=await Promise.all(zwei.map(r=>r.json()))
  assert.equal(a.access_token,b.access_token)
  assert.equal(a.refresh_token,b.refresh_token)
  assert.ok(await u.gueltig(a.access_token))
  assert.ok((await u.erneuern(a.refresh_token)).ok)
})

test('Frühere Freigaben bleiben auch nach Erneuerung an die Sitzung und ihre ursprüngliche Frist gebunden',async t=>{
  const u=await starten(t)
  const ordner=new URL('../apps/staging/',import.meta.url)
  const {rows:[alt]}=await u.pool.query('SELECT (SELECT jsonb_agg(k) FROM mitte.konto k) AS konten')
  await u.pool.query('DROP SCHEMA mitte CASCADE')
  await u.pool.query(await readFile(new URL('schema.sql',ordner),'utf8'))
  const dateien=(await readdir(new URL('migrationen/',ordner))).sort()
  const anwenden=async name=>u.pool.query(await readFile(new URL('migrationen/'+name,ordner),'utf8'))
  for (const name of dateien.filter(n=>n<'008')) await anwenden(name)
  for (const k of alt.konten) {
    await u.pool.query('INSERT INTO mitte.konto(mail,name,uid,generation) VALUES($1,$2,$3,3)',[k.mail,k.name,k.uid])
  }
  await u.pool.query("INSERT INTO mitte.sitzung(kennung,konto,bis) VALUES('alt',1,now()+interval '1 day')")
  await u.pool.query("INSERT INTO mitte.mcp_programm(id,ursprung,ziele,verfahren,umfang) VALUES('app',$1,$2,'none',$3)",
    [u.ort,[ziel],['mitte.lesen']])
  const schluessel=n=>n.repeat(43), hash=n=>createHash('sha256').update(schluessel(n)).digest('base64url')
  const eintragen=n=>u.pool.query(`INSERT INTO mitte.mcp_verbindung(programm,sitzung,ziel,rechte,zugriff,erneuerung,gueltig,bis)
    VALUES('app','alt',$1,$2,$3,$4,now()+interval '1 hour',now()+interval '31 days')`,
    [ziel,['mitte.lesen'],hash(n),hash(n.toUpperCase())])
  await eintragen('v')
  await anwenden(dateien.find(n=>n.startsWith('008')))
  await eintragen('n')
  await eintragen('x')
  // Auch Verbindungen aus der Übergangszeit müssen im heutigen Schema verwaltbar bleiben.
  for (const name of dateien.filter(n=>n>='009')) await anwenden(name)
  const erneuern=n=>u.post('/oauth/token',{client_id:'app',grant_type:'refresh_token',refresh_token:schluessel(n)})
  for (const n of ['v','n','x']) assert.ok(await u.gueltig(schluessel(n)))
  const neu=[]
  for (const n of ['V','N']) neu.push(await (await erneuern(n)).json())
  for (const a of neu) {
    assert.equal(a.scope,'mitte.lesen')
    assert.ok(await u.gueltig(a.access_token))
  }
  assert.equal((await u.pool.query("SELECT 1 FROM mitte.mcp_verbindung WHERE sitzung='alt' AND bis<=now()+interval '31 days'")).rowCount,3)
  const b=await u.anmelden(1)
  assert.match(await (await b('/os/verbindungen')).text(),/An die Browsersitzung gebunden/)
  await u.pool.query("UPDATE mitte.sitzung SET bis=now()-interval '1 second' WHERE kennung='alt'")
  assert.ok(!await u.gueltig(neu[0].access_token))
  assert.equal((await erneuern('X')).status,400)
  assert.doesNotMatch(await (await b('/os/verbindungen')).text(),/ki\.example\.org/)
  await u.pool.query("DELETE FROM mitte.sitzung WHERE kennung='alt'")
  for (const a of neu) assert.ok(!await u.gueltig(a.access_token))
  assert.ok(!await u.gueltig(schluessel('x')))
})
test('Staging verändert weder die E-Mail-Auswahl noch Freigaben eines anderen Dienstes',async t=>{
  const u=await starten(t,true)
  const a=await u.verbinden({morgen:'ja'})
  assert.equal((await u.pool.query('SELECT persoenlich FROM mitte.konto WHERE id=1')).rows[0].persoenlich?.mail?.morgen,undefined)
  assert.ok(await u.gueltig(a.access_token))
  await u.pool.query("UPDATE mitte.mcp_programm SET ursprung='https://mitte.de'")
  assert.ok(!await u.gueltig(a.access_token))
  assert.equal((await u.erneuern(a.refresh_token)).status,401)
  assert.doesNotMatch(await (await u.b('/os/verbindungen')).text(),/ki\.example\.org/)
  assert.equal(u.briefe.length,0)
})

test('Web-MCP startet eine VM nur mit expliziter Agentenfreigabe und lässt den Aufgabenstatus unverändert',async t=>{
  const probe=boatProbe(),u=await starten(t,false,probe.optionen)
  const alt=await u.verbinden({schreiben:'ja'})
  const lesen=await u.verbinden({agenten:'ja'})
  const neu=await u.verbinden({schreiben:'ja',agenten:'ja'})
  assert.ok(neu.scope.includes('mitte.agenten'))
  for (const app of [alt,lesen]) assert.ok(!app.scope.includes('mitte.agenten'))
  const aufruf=async(app,name,werte)=>{
    const a=await app.rufen(name,werte)
    assert.ok(!a.isError,a.content[0].text)
    return JSON.parse(a.content[0].text)
  }
  const {id}=await aufruf(alt,'aufgabe_erstellen',{titel:'Tastatur',inhalt:'Suche öffnen'})
  const ziel={bereich:'aufgaben',id},befehl={...ziel,inhalt:'@mitte Erledige die Aufgabe.'}
  assert.ok((await alt.rufen('kommentieren',befehl)).isError)
  assert.equal(probe.starts().length,0)
  const {auftrag}=await aufruf(neu,'kommentieren',befehl)
  const ergebnis=await fertig(async()=>(await aufruf(neu,'lesen',{...ziel,auftrag:auftrag.kennung})).auftraege[0])
  assert.equal(ergebnis.antwort,probe.antwort)
  assert.equal(ergebnis.patch,probe.patch)
  assert.equal(ergebnis.agent,'claude')
  assert.equal(probe.aufgaben()[0].provider,'claude')
  assert.equal(ergebnis.nr,1)
  assert.equal(probe.starts().length,1)
  assert.equal((await aufruf(alt,'lesen',ziel)).auftraege,undefined)
  assert.equal((await aufruf(neu,'lesen',ziel)).auftraege[0].patch,undefined)
  const stand=await (await u.b('/api/stand')).json(),aufgabe=stand.daten.aufgaben[0]
  assert.equal(aufgabe.status,'offen')
  assert.equal(aufgabe.kommentare.length,1)
  assert.ok(!JSON.stringify(stand).includes(probe.antwort))
  const {rows:[lauf]}=await u.pool.query('SELECT * FROM mitte.agentenauftrag')
  assert.equal(lauf.aktiv,false)
  assert.equal(lauf.testbetrieb,false)
  assert.equal(lauf.konto,1)
  assert.equal(lauf.daten.antwort,probe.antwort)
  assert.ok(!JSON.stringify(lauf).includes('Bearer'))
  assert.deepEqual(probe.fehlerliste,[])
  // Ein weiterer Kommentar baut auch über PostgreSQL auf dem letzten Ergebnis auf.
  const folge=await aufruf(neu,'kommentieren',{...ziel,inhalt:'@mitte Ergänze einen Test.'})
  const zweites=await fertig(async()=>(await aufruf(neu,'lesen',{...ziel,auftrag:folge.auftrag.kennung})).auftraege[0])
  assert.equal(zweites.vorgaenger,auftrag.kennung)
  assert.match(probe.aufgaben()[1].prompt,/"Erledige die Aufgabe\."/)
  const frisch=await aufruf(neu,'kommentieren',{...ziel,inhalt:'@mitte Beginne neu.',neu_beginnen:true})
  assert.equal((await fertig(async()=>(await aufruf(neu,'lesen',{...ziel,auftrag:frisch.auftrag.kennung})).auftraege[0])).vorgaenger,undefined)
  assert.ok((await alt.rufen('kommentieren',{...ziel,inhalt:'Text',neu_beginnen:true})).isError)
  const a=await aufruf(neu,'aufgabe_erstellen',{titel:'@mitte codex Ergänze einen Test',inhalt:'Die Suche braucht einen Test.'})
  const arbeit=await fertig(async()=>(await aufruf(neu,'lesen',{...ziel,id:a.id})).auftraege[0])
  assert.equal(arbeit.agent,'codex')
  assert.equal(arbeit.nr,0)
  assert.equal(probe.starts().length,4)
  const {rows:[v]}=await u.pool.query("SELECT id FROM mitte.mcp_verbindung WHERE 'mitte.agenten'=ANY(rechte)")
  await u.b('/oauth/trennen',{id:v.id})
  assert.ok(!await u.gueltig(neu.access_token))
})

test('Wird der MCP-Zugang während der Einrichtung getrennt, verlässt kein Auftrag MITTE und die VM wird gelöscht',async t=>{
  const bereit=Promise.withResolvers(),weiter=Promise.withResolvers()
  const probe=boatProbe({blockieren:async({pfad})=>{
    if (pfad==='/network') {
      bereit.resolve()
      await weiter.promise
    }
  }})
  const u=await starten(t,false,probe.optionen)
  const app=await u.verbinden({schreiben:'ja',agenten:'ja'})
  const ergebnis=await app.rufen('aufgabe_erstellen',{titel:'@mitte codex Finde einen Fehler'})
  assert.ok(!ergebnis.isError,ergebnis.content[0].text)
  try {
    await bereit.promise
    const {rows:[v]}=await u.pool.query('SELECT id FROM mitte.mcp_verbindung WHERE konto=1')
    assert.equal((await u.b('/oauth/trennen',{id:v.id})).status,303)
  } finally { weiter.resolve() }
  const stand=await fertig(async()=>(await u.pool.query('SELECT daten FROM mitte.agentenauftrag')).rows[0].daten)
  assert.equal(stand.stand,'abgebrochen')
  assert.equal(stand.loeschung,'geloescht')
  assert.equal(probe.aufgaben().length,0)
  assert.equal(probe.aufrufe.at(-1).method,'DELETE')
})

test('Fehlende Boat-Verbindung hinterlässt weder einen halben Auftrag noch eine Aufgabe',async t=>{
  const u=await starten(t)
  const app=await u.verbinden({schreiben:'ja',agenten:'ja'})
  const r=await app.rufen('aufgabe_erstellen',{titel:'@mitte Schreibe eine Checkliste'})
  assert.ok(r.isError)
  assert.match(r.content[0].text,/Boat-Konto/)
  assert.equal((await u.pool.query('SELECT * FROM mitte.agentenauftrag')).rowCount,0)
  assert.equal((await (await u.b('/api/stand')).json()).daten.aufgaben.length,0)
})

test('Nur mit neuer Freigabe und Projektleitung darf eine KI Releases planen',async t=>{
  const u=await starten(t)
  const alt=await u.verbinden({schreiben:'ja'})
  const lesen=await u.verbinden({releases:'ja'})
  for (const app of [alt,lesen]) {
    const {tools}=await app.c.listTools()
    assert.ok(tools.some(w=>w.name==='roadmap'))
    assert.ok(!tools.some(w=>w.name.startsWith('release_')))
    assert.ok(!app.scope.includes('mitte.releases'))
  }
  const plan=await u.verbinden({schreiben:'ja',releases:'ja'})
  const aufruf=async(name,w)=>{
    const a=await plan.rufen(name,w)
    assert.ok(!a.isError,a.content[0].text)
    return JSON.parse(a.content[0].text)
  }
  await aufruf('projekt_erstellen',{titel:'MITTE OS',ziel:'Plattform',person:'ich'})
  await aufruf('projekt_erstellen',{titel:'Forschung',ziel:'Gemeinsam lernen',person:'Kai'})
  const w={projekt:'MITTE OS',version:'v0.4',titel:'Zusammenarbeiten'}
  assert.ok((await plan.rufen('release_erstellen',{...w,projekt:'Forschung'})).isError)
  const {release}=await aufruf('release_erstellen',w)
  await aufruf('aufgabe_erstellen',{projekt:w.projekt,release:w.version,titel:'Testen'})
  const aendern={projekt:w.projekt,id:release.id,stand:release.stand,status:'entwicklung',ziel:'Umfragen und Termine'}
  await aufruf('release_bearbeiten',aendern)
  assert.ok((await plan.rufen('release_bearbeiten',{...aendern,status:'pausiert'})).isError)
  const r=JSON.parse((await lesen.rufen('roadmap')).content[0].text).releases[0]
  assert.equal(r.status,'entwicklung')
  assert.equal(r.offen,1)
  assert.equal(r.offene_aufgaben[0].titel,'Testen')
  assert.equal(r.ziel,aendern.ziel)
})

test('Web-MCP braucht die aktuelle Einwilligung und behält bei erneuter Zustimmung nur die freigegebenen Rechte',async t=>{
  const u=await starten(t)
  const app=await u.verbinden({schreiben:'ja'})
  const vorher=(await app.c.listTools()).tools.map(w=>w.name)
  const headers={Authorization:'Bearer '+app.access_token,Accept:'application/json, text/event-stream'}
  async function gesperrt(name,werte={}) {
    const r=await u.post('/mcp',{jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:werte}},'json',headers)
    assert.equal(r.status,412)
    assert.equal((await r.json()).error,'consent_required')
  }
  async function entscheiden(aktiv,bisher) {
    const r=await u.b('/api/teilnahme',{fassung,aktiv,bisher},1)
    assert.equal(r.status,200)
    return (await r.json()).zeit
  }
  await u.pool.query('UPDATE mitte.konto SET teilnahme=NULL WHERE id=1')
  await gesperrt('suchen',{suche:'Test'})
  await gesperrt('diskussion_starten',{titel:'Nicht senden'})
  await gesperrt('aufgabe_erstellen',{titel:'Nicht speichern'})
  assert.equal((await u.pool.query("SELECT 1 FROM mitte.eintrag WHERE bereich IN ('fragen','aufgaben')")).rowCount,0)
  const versuch=await fetch(u.ort+'/api/teilnahme',{method:'PUT',body:JSON.stringify({fassung,aktiv:true,bisher:null}),
    headers:{...headers,Origin:u.ursprung,'Content-Type':'application/json','X-Mitte-Profil':'1'}})
  assert.equal(versuch.status,401)
  assert.equal((await u.pool.query('SELECT 1 FROM mitte.konto WHERE id=1 AND teilnahme IS NOT NULL')).rowCount,0)
  const alt=beiAnmeldung({meinungen:fassung})
  alt.meinungen[0].fassung='2020-01-01'
  await u.pool.query('UPDATE mitte.konto SET teilnahme=$1 WHERE id=1',[alt])
  await gesperrt('suchen',{suche:'Test'})
  const zeit=await entscheiden(true,alt.meinungen[0].zeit)
  assert.ok(!(await app.rufen('suchen',{suche:'Test'})).isError)
  // Eine bereits authentifizierte Anfrage kann erst nach dem Widerruf zum Schreiben kommen.
  const {rows:[profil]}=await u.pool.query(`SELECT k.id,k.generation,k.verwaltung,v.id AS freigabe,v.rechte
    FROM mitte.mcp_verbindung v JOIN mitte.konto k ON k.id=v.konto WHERE k.id=1`)
  await sitzungPruefen(u.pool,profil)
  const widerruf=await entscheiden(false,zeit)
  await assert.rejects(sitzungPruefen(u.pool,profil),{status:412})
  await gesperrt('suchen',{suche:'Test'})
  const erneut=await entscheiden(true,widerruf)
  await sitzungPruefen(u.pool,profil)
  assert.deepEqual((await app.c.listTools()).tools.map(w=>w.name),vorher)
  assert.ok(!(await app.rufen('aufgabe_erstellen',{titel:'Technik prüfen'})).isError)
  await entscheiden(false,erneut)
  const liste=await (await u.b('/os/verbindungen')).text()
  await u.b('/oauth/trennen',{id:liste.match(/name="id" value="([^"]+)"/)[1]})
  assert.ok(!await u.gueltig(app.access_token))
})

test('Web-MCP liest nur authentifizierte Anfragen ein und beachtet einen Widerruf während des Empfangs',async t=>{
  const u=await starten(t)
  const app=await u.verbinden()
  const route=mcpZugang({pool:u.pool,ursprung:u.ort,testbetrieb:false,konto:{begrenzen(){}}})
  const url=new URL('/mcp',u.ort)
  let status
  const res={setHeader(){},writeHead(wert){status=wert},end(){}}
  const req={method:'POST',headers:{}}
  await route({req,res,url,lesen:()=>assert.fail('Unangemeldete Anfrage eingelesen')})
  assert.equal(status,401)
  req.headers.authorization='Bearer '+app.access_token
  const {rows:[{teilnahme}]}=await u.pool.query('SELECT teilnahme FROM mitte.konto WHERE id=1')
  await route({req,res,url,mcp:()=>assert.fail('Werkzeug nach Widerruf gestartet'),lesen:async()=>{
    const r=await u.b('/api/teilnahme',{fassung,aktiv:false,bisher:teilnahme.meinungen.at(-1).zeit},1)
    assert.equal(r.status,200)
    return '{}'
  }})
  assert.equal(status,412)
})

test('Umfragen per Web-MCP nur mit Freigabe und ohne Stimmabgabe, auch in Chats',async t=>{
  const u=await starten(t)
  const uid=randomUUID()
  u.konten.set(uid,uid)
  u.faktoren.add(uid)
  await u.pool.query("INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES ('pia@example.org','Pia',$1,$2)",[uid,beiAnmeldung({meinungen:fassung})])
  const alt=await u.verbinden({schreiben:'ja',nachrichten:'ja'})
  const mit=await u.verbinden({schreiben:'ja',nachrichten:'ja',umfragen:'ja'})
  const lesen=await u.verbinden({umfragen:'ja'})
  const aufruf=async(app,name,w)=>{
    const a=await app.rufen(name,w)
    assert.ok(!a.isError,name+' '+a.content[0].text)
    return JSON.parse(a.content[0].text)
  }
  const altListe=(await alt.c.listTools()).tools
  assert.ok(!altListe.some(w=>w.name.startsWith('umfrage')))
  assert.ok(!altListe.find(w=>w.name==='diskussion_starten').inputSchema.properties.umfrage)
  const optionen=['Samstag','Sonntag'],titel='Wann treffen wir uns?'
  const umfrage={titel,optionen,mehrfach:true}
  assert.ok((await alt.rufen('diskussion_starten',{titel,umfrage:{optionen}})).isError)
  assert.ok((await lesen.c.listTools()).tools.every(w=>w.annotations.readOnlyHint))
  const {id}=await aufruf(mit,'diskussion_starten',{titel,umfrage:{optionen}})
  await aufruf(mit,'beitrag_schreiben',{id,umfrage:{...umfrage,ohne_namen:true}})
  const a=await aufruf(mit,'aufgabe_erstellen',{titel:'Termin organisieren'})
  const aufgabe=await aufruf(mit,'lesen',{bereich:'aufgaben',id:a.id})
  await aufruf(mit,'aufgabe_bearbeiten',{id:a.id,stand:aufgabe.stand,umfrage})
  await aufruf(mit,'kommentieren',{bereich:'aufgaben',id:a.id,umfrage})
  for (const an of ['Kai','Kai, Pia']) await aufruf(mit,'nachricht_senden',{an,umfrage})
  const diskussion=await aufruf(lesen,'lesen',{bereich:'diskussionen',id})
  assert.equal(diskussion.umfrage.id,id)
  assert.equal(diskussion.beitraege.eintraege[0].umfrage.id,'fragen/'+id+'/1')
  assert.equal((await aufruf(alt,'lesen',{bereich:'diskussionen',id})).umfrage,undefined)
  const gemeinsam=await aufruf(lesen,'umfragen_auflisten')
  assert.equal(gemeinsam.gesamt,4)
  assert.ok((await lesen.rufen('umfragen_auflisten',{bereich:'gespraeche'})).isError)
  const privat=await aufruf(mit,'umfragen_auflisten',{bereich:'gespraeche'})
  assert.equal(privat.gesamt,2)
  for (const e of privat.eintraege) {
    assert.ok((await lesen.rufen('umfrage_lesen',{id:e.id})).isError)
    assert.equal((await aufruf(mit,'umfrage_lesen',{id:e.id})).teilnahmen,0)
  }
  const kai=await u.anmelden(2)
  for (const e of gemeinsam.eintraege) {
    assert.equal((await kai('/api/umfragen/'+e.id,{vorher:[],auswahl:[0]},2)).status,200)
    const ergebnis=await aufruf(lesen,'umfrage_lesen',{id:e.id})
    assert.equal(ergebnis.teilnahmen,1)
    assert.equal(ergebnis.optionen[0].anzahl,1)
    assert.deepEqual(ergebnis.optionen[0].personen,e.ohne_namen?undefined:['Kai'])
    assert.ok(!('eigene' in ergebnis))
    if (e.ohne_namen) assert.doesNotMatch(JSON.stringify(ergebnis),/Kai/)
  }
  await aufruf(mit,'stimme_setzen',{id,beitrag:0,stimme:'dafuer'})
  assert.ok((await mit.rufen('umfrage_lesen',{id,auswahl:[1]})).isError)
  assert.equal((await aufruf(mit,'umfrage_lesen',{id})).teilnahmen,1)
  assert.ok(!(await mit.c.listTools()).tools.some(w=>w.name==='umfrage_abstimmen'))
  const trennen=await u.post('/oauth/revoke',{client_id:u.client_id,token:mit.access_token})
  assert.equal(trennen.status,200)
  assert.equal(await u.gueltig(mit.access_token),false)
  assert.ok(await u.gueltig(lesen.access_token))
})

test('Bewerbungen brauchen eine eigene Freigabe und eine persönliche Bestätigung des genauen Entwurfs',async t=>{
  const u=await starten(t)
  const wahl={schreiben:'ja',bewerbungen:'ja'}
  const werkzeuge=async a=>(await a.c.listTools()).tools.map(w=>w.name).filter(n=>n.startsWith('bewerbung'))
  const aufruf=async(a,name,werte)=>{
    const r=await a.rufen(name,werte)
    assert.ok(!r.isError,r.content[0].text)
    return JSON.parse(r.content[0].text)
  }
  assert.deepEqual(await werkzeuge(await u.verbinden(wahl)),[])
  await u.pool.query('UPDATE mitte.konto SET verwaltung=true')
  const wegZurFreigabe=(await u.starten()).headers.get('location')
  const auswahl=await (await u.b(wegZurFreigabe)).text()
  assert.match(auswahl,/<input name="bewerbungen" type="checkbox" value="ja">/)
  const alt=await u.verbinden({schreiben:'ja'})
  assert.deepEqual(await werkzeuge(alt),[])
  const lesen=await u.verbinden({bewerbungen:'ja'})
  assert.deepEqual(await werkzeuge(lesen),['bewerbungen_auflisten','bewerbung_lesen'])
  const app=await u.verbinden(wahl)
  assert.deepEqual(await werkzeuge(app),['bewerbungen_auflisten','bewerbung_lesen','bewerbung_vorbereiten'])
  const weg='/api/bewerbungen'
  const senden=f=>u.b(weg,f,1)
  const {id}=await (await senden({aktion:'eingang',name:'Nora',mail:'nora@example.org',inhalt:'Mein Beitrag',eingang:'2026-01-15'})).json()
  await senden({aktion:'pruefung',id})
  const lesenImBrowser=async()=>(await u.b(weg+'?id='+id)).json()
  const liste=await aufruf(lesen,'bewerbungen_auflisten')
  assert.equal(liste[0].id,id)
  assert.equal(liste[0].mail,undefined)
  const b=await aufruf(lesen,'bewerbung_lesen',{id})
  assert.equal(b.inhalt,'Mein Beitrag')
  assert.equal(b.verlauf.length,2)
  const entwurf={id,art:'zusage',nachricht:'Wir freuen uns!',stand:b.stand}
  const vorbereiten=async(f=entwurf)=>{
    await aufruf(app,'bewerbung_vorbereiten',f)
    return {aktion:'bestaetigen',id,entwurf:(await lesenImBrowser()).entwurf.id}
  }
  const altauftrag=await vorbereiten()
  const neu=await vorbereiten({...entwurf,art:'frage',nachricht:'Wann kannst du?'})
  assert.equal((await aufruf(app,'bewerbung_lesen',{id})).entwurf,undefined)
  assert.equal((await senden(altauftrag)).status,409)
  assert.equal((await senden({...neu,nachricht:'Etwas anderes'})).status,400)
  const kai=await u.anmelden(2)
  assert.equal((await kai(weg,neu,2)).status,409)
  assert.equal((await lesenImBrowser()).zustand,'pruefung')
  assert.equal(u.briefe.length,0)
  const doppelt=await Promise.all([senden(neu),senden(neu)])
  assert.deepEqual(doppelt.map(a=>a.status).sort(),[200,409])
  assert.equal(u.briefe.length,1)
  assert.match(u.briefe[0].text,/Wann kannst du/)
  const nachher=await lesenImBrowser()
  assert.equal(nachher.zustand,'rueckfrage')
  assert.equal(nachher.verlauf.at(-1).person,'Kim')
  assert.match(nachher.verlauf.at(-1).notiz,/ki\.example\.org/)
  assert.ok((await app.rufen('bewerbung_vorbereiten',entwurf)).isError)
  const abgelaufen=await vorbereiten({...entwurf,stand:nachher.verlauf.length})
  await senden({aktion:'antwort',id,notiz:'Freitag'})
  assert.equal((await senden(abgelaufen)).status,409)
  const widerrufen=await vorbereiten({...entwurf,stand:(await lesenImBrowser()).verlauf.length})
  await u.post('/oauth/revoke',{client_id:u.client_id,token:app.access_token})
  assert.equal((await senden(widerrufen)).status,409)
  assert.equal(u.briefe.length,1)
  assert.equal((await lesenImBrowser()).entwurf,undefined)
  await u.pool.query('UPDATE mitte.konto SET verwaltung=false')
  assert.deepEqual(await werkzeuge(lesen),[])
})

test('Im Testbetrieb sind auch mit Verwaltungsrechten keine Bewerbungen freigegeben',async t=>{
  const u=await starten(t,true)
  await u.pool.query('UPDATE mitte.konto SET verwaltung=true')
  const app=await u.verbinden({bewerbungen:'ja'})
  assert.ok(!app.scope.includes('mitte.bewerbungen'))
  assert.ok(!(await app.c.listTools()).tools.some(w=>w.name.startsWith('bewerbung')))
})
