import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { createHash, randomUUID } from 'node:crypto'
import { Client, StreamableHTTPClientTransport, UnauthorizedError } from '@modelcontextprotocol/client'
import { pruefumgebung } from './pruefumgebung.mjs'

const ziel='https://ki.example.org/mitte'
const nachweis='a'.repeat(43)
const pruefwert=createHash('sha256').update(nachweis).digest('base64url')
async function starten(t,testbetrieb=false) {
  const netz=createServer().listen(0,'127.0.0.1')
  await once(netz,'listening')
  const {port}=netz.address()
  await new Promise(ok=>netz.close(ok))
  const u=await pruefumgebung(t,port,false,testbetrieb)
  const {ort,pool}=u
  for (const name of ['Kim','Kai']) {
    const uid=randomUUID()
    u.konten.set(uid,uid)
    u.faktoren.add(uid)
    await pool.query("INSERT INTO mitte.konto(mail,name,uid) VALUES($1,$2,$3)",[name.toLowerCase()+'@example.org',name,uid])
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
  assert.ok(!await u.gueltig(mit.access_token))
})

test('Erneuerung ersetzt den Zugang, doppelte Verwendung und Widerruf beenden ihn',async t=>{
  const u=await starten(t)
  const a=await u.verbinden()
  const b=await (await u.erneuern(a.refresh_token)).json()
  assert.ok(await u.gueltig(b.access_token))
  assert.ok(!await u.gueltig(a.access_token))
  assert.equal((await u.erneuern(a.refresh_token)).status,400)
  assert.ok(!await u.gueltig(b.access_token))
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

test('Bei einer parallelen Erneuerung bleibt kein zweiter Zugang bestehen',async t=>{
  const u=await starten(t)
  const {refresh_token}=await u.verbinden()
  const zwei=await Promise.all([u.erneuern(refresh_token),u.erneuern(refresh_token)])
  assert.deepEqual(zwei.map(r=>r.status).sort(),[200,400])
  const {access_token}=await zwei.find(r=>r.ok).json()
  assert.ok(!await u.gueltig(access_token))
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

test('Umfragen per Web-MCP nur mit Freigabe und ohne Stimmabgabe, auch in Chats',async t=>{
  const u=await starten(t)
  const uid=randomUUID()
  u.konten.set(uid,uid)
  u.faktoren.add(uid)
  await u.pool.query("INSERT INTO mitte.konto(mail,name,uid) VALUES ('pia@example.org','Pia',$1)",[uid])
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
