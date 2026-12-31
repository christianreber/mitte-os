import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {pruefumgebung} from './pruefumgebung.mjs'
import {passkeygeraet} from './passkeygeraet.mjs'
import {mobilZugang} from '../apps/staging/mobil-zugang.mjs'
import {mobilRouter} from '../apps/staging/mobil.mjs'
import {beiAnmeldung,fassung} from '../apps/staging/teilnahme.mjs'
import {sitzungPruefen} from '../apps/staging/daten.mjs'
import {iphone,iosTest,freigabe,pruefwert,start,anfrage,client_id,ziel,nachweis} from './iphone.mjs'

const autorisieren='/api/v1/auth/authorize'
const geraete='/api/v1/auth/devices'
const config='/api/v1/app-config/ios'
async function starten(t,ios=iosTest()) {
  const u=await pruefumgebung(t,0,false,false,'127.0.0.1',undefined,undefined,false,false,false,undefined,ios)
  const konten=[]
  for (const name of ['Kim','Noah']) {
    const uid=randomUUID(),mail=name.toLowerCase()+'@example.org'
    u.konten.set(uid,uid)
    u.faktoren.add(uid)
    await u.pool.query('INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES ($1,$2,$3,$4)',[mail,name,uid,beiAnmeldung({meinungen:fassung})])
    konten.push({mail,passwort:uid})
  }
  const token=(body,build=1)=>anfrage(u.ort,'/api/v1/auth/token',body,'POST',{'X-Mitte-Build':String(build)})
  const erneuern=(refresh_token,build)=>token({grant_type:'refresh_token',client_id,refresh_token},build)
  const widerrufen=token=>anfrage(u.ort,'/api/v1/auth/revoke',{token})
  return {...u,ios,kim:konten[0],noah:konten[1],token,erneuern,widerrufen}
}

test('Ohne Konfiguration kein Mobilzugang. Web-Anmeldung und bestehende Schutzregeln bleiben aktiv',async t=>{
  const u=await starten(t,null)
  for (const weg of [config,geraete,'/api/v1/home','/api/v1/auth/callback','/os/iphone/'+pruefwert()]) {
    assert.equal((await anfrage(u.ort,weg)).status,404)
  }
  assert.equal((await u.token({})).status,404)
  assert.equal((await u.widerrufen(pruefwert())).status,404)
  assert.equal((await u.browser()(start(pruefwert(),pruefwert()))).status,404)
  assert.equal((await anfrage(u.ort,'/api/stand',{},'PUT')).status,403)
  assert.equal((await u.browser()('/anmelden')).status,200)
})

test('App-Build vor Anmeldung und Inhalt prüfen. Abmelden funktioniert auch unter der Mindestversion',async t=>{
  const u=await starten(t)
  const lesen=()=>anfrage(u.ort,config)
  assert.deepEqual(await (await lesen()).json(),iosTest())
  assert.equal((await lesen()).headers.get('cache-control'),'private, no-store')
  for (const build of [undefined,'0','-1','1.5','02','7,8','1e3','2147483648']) {
    const headers=build?{'X-Mitte-Build':build}:{}
    assert.equal((await anfrage(u.ort,geraete,undefined,'GET',headers)).status,400)
  }
  const a=await iphone(u,u.kim)
  const alt=await freigabe(u,u.noah)
  for (const build of ['1','2','3']) {
    assert.equal((await a.aufruf(geraete,undefined,'GET',{'X-Mitte-Build':build})).status,200)
  }
  const vorher=await a.aufruf(geraete)
  const {devices:[geraet]}=await vorher.json()
  u.ios.minimumBuild=2
  assert.deepEqual(await (await lesen()).json(),u.ios)
  const blockiert=await a.aufruf(geraete)
  assert.equal(blockiert.status,403)
  assert.deepEqual(await blockiert.json(),{code:'APP_UPDATE_REQUIRED',minimumBuild:2})
  assert.equal((await a.aufruf(geraete+'/'+geraet.id+'/revoke',{})).status,403)
  assert.equal((await a.aufruf('/api/v1/media/abcdefghijklmnop')).status,403)
  assert.equal((await u.token(alt.token)).status,403)
  assert.equal((await u.erneuern(a.refresh_token)).status,403)
  assert.equal((await u.browser()(start(pruefwert(),pruefwert()))).status,403)
  u.ios.minimumBuild=9
  assert.equal((await (await lesen()).json()).minimumBuild,2)
  u.ios.minimumBuild=1
  assert.equal((await a.aufruf(geraete)).status,200)
  u.ios.minimumBuild=2
  assert.equal((await u.widerrufen(a.refresh_token)).status,204)
  assert.equal((await u.widerrufen(a.refresh_token)).status,204)
  assert.equal((await a.aufruf(geraete,undefined,'GET',{'X-Mitte-Build':'2'})).status,401)
})

test('Freigabe erfordert genaue Clientkennung, Rücksprungadresse, PKCE, aktuellen Build und einmaligen Code',async t=>{
  const u=await starten(t),b=u.browser()
  for (const felder of [{client_id:'mcp'},{redirect_uri:ziel+'?fremd=1'},{redirect_uri:'https://example.org/'},
    {state:'kurz'},{code_challenge:'fehlt'},{code_challenge_method:'plain'},{response_type:'token'},{scope:'mitte.lesen'}]) {
    assert.equal((await b(start(pruefwert(),pruefwert(),1,felder))).status,400)
  }
  assert.equal((await b(start(pruefwert(),pruefwert())+'&build=1')).status,400)
  const f=await freigabe(u,u.kim)
  const altformular={formular:pruefwert(),aktion:'erlauben'}
  assert.equal((await f.b(autorisieren,altformular)).status,405)
  assert.equal((await f.b(autorisieren,altformular,undefined,'https://fremd.example.org')).status,403)
  assert.equal((await anfrage(u.ort,autorisieren,altformular)).status,403)
  assert.equal((await u.token({...f.token,code_verifier:pruefwert()})).status,401)
  assert.equal((await u.token({...f.token,redirect_uri:ziel+'/falsch'})).status,400)
  assert.equal((await u.token(f.token,2)).status,401)
  const einmalig=await Promise.all([u.token(f.token),u.token(f.token)])
  assert.deepEqual(einmalig.map(r=>r.status).sort(),[200,401])
  assert.equal((await u.pool.query('SELECT 1 FROM mitte.mobil_freigabe')).rowCount,0)
  const alt=await freigabe(u,u.kim)
  await u.pool.query("UPDATE mitte.mobil_freigabe SET bis=now()-interval '1 second'")
  assert.equal((await u.token(alt.token)).status,401)
})

async function beginn(u,b=u.browser()) {
  const code_verifier=pruefwert(),state=pruefwert()
  const r=await b(start(code_verifier,state))
  const login=r.headers.get('location')
  assert.equal(new URL(login,ziel).pathname,'/anmelden')
  const weiter=new URL(login,ziel).searchParams.get('weiter')
  assert.match(weiter,/^\/os\/iphone\/[\w-]{43}$/)
  return {b,weiter,login,state,code_verifier}
}

async function letzterSchritt(u) {
  const a=await beginn(u)
  const seite=await (await a.b(a.login)).text()
  assert.match(seite,/Mit Passkey anmelden<\/button>/)
  assert.doesNotMatch(seite,/iPhone verbinden/)
  assert.match(seite,/private Nachrichten/)
  assert.doesNotMatch(seite,/username webauthn/)
  assert.equal((await a.b('/anmelden',{...u.kim,weiter:a.weiter})).headers.get('location'),'/zweiter-faktor')
  const faktor=await (await a.b('/zweiter-faktor')).text()
  assert.match(faktor,/>Anmelden<\/button>/)
  assert.doesNotMatch(faktor,/iPhone verbinden/)
  assert.match(faktor,/kim@example.org/)
  assert.match(faktor,/die App selbst geöffnet/)
  const iphone=faktor.match(/name="iphone" value="([a-f0-9]{64})"/)?.[1]
  assert.ok(iphone)
  return {...a,iphone,anmelden:(wert=iphone)=>a.b('/zweiter-faktor',{code:'123456',iphone:wert})}
}

async function rueckkehr(u,a,r) {
  assert.equal(r.status,303)
  const ort=new URL(r.headers.get('location'),ziel)
  assert.equal(ort.origin+ort.pathname,ziel)
  assert.equal(ort.searchParams.get('state'),a.state)
  assert.equal(ort.searchParams.get('iss'),ort.origin)
  const token={grant_type:'authorization_code',client_id,redirect_uri:ziel,
    code_verifier:a.code_verifier,code:ort.searchParams.get('code')}
  assert.equal((await u.token({...token,code_verifier:pruefwert()})).status,401)
  assert.equal((await u.token(token)).status,200)
  assert.equal((await u.token(token)).status,401)
}

test('Nur der aktuelle Knopf beim zweiten Faktor verbindet das iPhone direkt und einmalig',async t=>{
  const u=await starten(t),a=await letzterSchritt(u),b=await letzterSchritt(u)
  assert.equal((await a.b('/zweiter-faktor',{code:'123456',iphone:a.iphone},undefined,'https://fremd.example.org')).status,403)
  assert.equal((await a.b('/zweiter-faktor',{code:'123456',iphone:a.iphone,weiter:b.weiter})).status,400)
  assert.equal((await b.anmelden(a.iphone)).status,403)
  assert.equal((await b.b(b.weiter)).status,404)
  const falsch=await a.b('/zweiter-faktor',{code:'000000',iphone:a.iphone})
  assert.equal(falsch.status,401)
  const aktuell=(await falsch.text()).match(/name="iphone" value="([a-f0-9]{64})"/)?.[1]
  assert.ok(aktuell && aktuell!==a.iphone)
  assert.equal((await u.pool.query('SELECT 1 FROM mitte.mobil_freigabe WHERE code IS NOT NULL')).rowCount,0)
  await rueckkehr(u,a,await a.anmelden(aktuell))
  assert.equal((await a.anmelden(aktuell)).status,401)
  // Auch eine bereits angemeldete Sitzung erhält niemals per GET einen Code.
  const neu=await beginn(u,a.b)
  assert.equal((await a.b(neu.weiter)).status,404)
  assert.match(await (await a.b(neu.login)).text(),/Mit Passkey anmelden/)
  assert.equal((await u.pool.query('SELECT 1 FROM mitte.mobil_freigabe WHERE code IS NOT NULL')).rowCount,0)
})

test('Ein neuer iPhone-Start ersetzt nur den eigenen offenen Anmeldeversuch',async t=>{
  const u=await starten(t),web=u.browser()
  await web('/anmelden',u.noah)
  assert.equal((await web(start(pruefwert(),pruefwert()))).status,409)
  assert.equal((await web('/zweiter-faktor',{code:'123456'})).headers.get('location'),'/os/')
  const a=await beginn(u,web),b=await beginn(u,web)
  assert.equal((await web(a.login)).status,401)
  assert.equal((await web(b.login)).status,200)
  assert.equal((await web('/anmelden',{...u.kim,weiter:b.weiter})).headers.get('location'),'/zweiter-faktor')
  const faktor=await (await web('/zweiter-faktor')).text()
  const iphone=faktor.match(/name="iphone" value="([a-f0-9]{64})"/)?.[1]
  assert.ok(iphone)
  assert.equal((await web('/zweiter-faktor',{code:'123456'})).status,403)
  await rueckkehr(u,b,await web('/zweiter-faktor',{code:'123456',iphone}))
  assert.deepEqual(await (await web('/api/sitzung')).json(),{id:2})
})

test('Fremde, veränderte, gesperrte und abgelaufene Tickets erzeugen beim Login keinen Code',async t=>{
  const u=await starten(t)
  const fremd=await beginn(u),b=u.browser()
  assert.equal((await b(fremd.login)).status,401)
  assert.equal((await b('/anmelden',{...u.noah,weiter:fremd.weiter})).status,401)
  assert.equal((await b('/zweiter-faktor',{code:'123456',iphone:'verbinden'})).status,401)
  for (const aenderung of ['nachweis','zustand','ursprung','abgelaufen','gesperrt']) {
    const a=await letzterSchritt(u)
    if (aenderung==='gesperrt') u.ios.minimumBuild=2
    else if (aenderung==='abgelaufen') await u.pool.query("UPDATE mitte.mobil_freigabe SET bis=now()-interval '1 second'")
    else await u.pool.query('UPDATE mitte.mobil_freigabe SET '+aenderung+'=$1',[pruefwert()])
    assert.equal((await a.anmelden()).status,aenderung==='gesperrt'?403:401)
    assert.equal((await u.pool.query('SELECT 1 FROM mitte.sitzung')).rowCount,0)
    assert.equal((await u.pool.query('SELECT 1 FROM mitte.mobil_freigabe WHERE code IS NOT NULL')).rowCount,0)
  }
})

test('Nur die ausdrücklich für dieses Ticket gestartete Passkey-Auswahl verbindet das iPhone',async t=>{
  const u=await starten(t),b=u.browser(),geraet=passkeygeraet()
  await b('/anmelden',u.kim)
  await b('/zweiter-faktor',{code:'123456'})
  assert.equal((await b('/api/passkeys/bestaetigen',{passwort:u.kim.passwort,code:'123456'},1)).status,204)
  const erstellen=await (await b('/api/passkeys/vorbereiten',{},1)).json()
  assert.equal((await b('/api/passkeys/einrichten',geraet.einrichten(erstellen),1)).status,200)
  async function anmelden(a,daten,weiter=a.weiter) {
    const optionen=await (await a.b('/api/passkeys/anmelden',daten,'ohne')).json()
    return a.b('/zweiter-faktor',{passkey:JSON.stringify(geraet.verwenden(optionen)),weiter,iphone:'verbinden'})
  }
  const vorschlag=await beginn(u)
  assert.equal((await anmelden(vorschlag,{})).status,401)
  const fremd=await beginn(u),tausch=await beginn(u)
  assert.equal((await anmelden(tausch,{iphone:tausch.weiter},fremd.weiter)).status,401)
  assert.equal((await u.pool.query('SELECT 1 FROM mitte.mobil_freigabe WHERE code IS NOT NULL')).rowCount,0)
  const a=await beginn(u)
  await rueckkehr(u,a,await anmelden(a,{iphone:a.weiter}))

  // Ein bestehendes Webkonto darf weder als Nachweis dienen noch beim
  // Anmelden mit dem Passkey der anderen Person ausgetauscht werden.
  const web=u.browser()
  await web('/anmelden',u.noah)
  await web('/zweiter-faktor',{code:'123456'})
  const vorhanden=await beginn(u,web)
  const seite=await web(vorhanden.login)
  assert.equal(seite.status,200)
  assert.doesNotMatch(await seite.text(),/iPhone verbinden/)
  assert.equal((await u.pool.query('SELECT 1 FROM mitte.mobil_freigabe WHERE code IS NOT NULL')).rowCount,0)
  const erfolg=await anmelden(vorhanden,{iphone:vorhanden.weiter})
  assert.ok(!erfolg.headers.getSetCookie().some(c=>c.startsWith('mitte-sitzung=')))
  await rueckkehr(u,vorhanden,erfolg)
  assert.deepEqual(await (await web('/api/sitzung')).json(),{id:2})
  assert.equal((await u.pool.query('SELECT 1 FROM mitte.mobil_geraet g JOIN mitte.sitzung s ON g.sitzung=s.kennung WHERE konto=1')).rowCount,2)
})

test('Rotierende Gerätezugänge sind vom Browser und von MCP getrennt. Wiederverwendung beendet das betroffene Gerät',async t=>{
  const u=await starten(t),a=await iphone(u,u.kim),b=await iphone(u,u.kim)
  assert.equal(a.token_type,'Bearer')
  assert.equal(a.expires_in,900)
  assert.equal((await a.aufruf('/api/stand')).status,401)
  assert.equal((await a.aufruf('/mcp')).status,401)
  assert.equal((await a.aufruf(geraete,undefined,'GET',{cookie:'fremd=1'})).status,403)
  assert.equal((await a.aufruf(geraete,undefined,'GET',{Origin:'https://example.org'})).status,403)
  assert.equal((await a.aufruf(geraete,undefined,'GET',{Authorization:'Bearer '+a.refresh_token})).status,401)
  assert.equal((await anfrage(u.ort,'/api/v1/auth/token',{},'POST',{'X-Mitte-Build':'1'})).status,400)
  const {rows:[pruefsumme]}=await u.pool.query('SELECT * FROM mitte.mobil_geraet WHERE zugriff=$1',[nachweis(a.access_token)])
  assert.equal(pruefsumme.erneuerung,nachweis(a.refresh_token))
  assert.ok(!JSON.stringify(pruefsumme).includes(a.refresh_token))
  const erneuert=await (await u.erneuern(a.refresh_token)).json()
  assert.ok(erneuert.refresh_token && erneuert.refresh_token!==a.refresh_token)
  const neu=()=>a.aufruf(geraete,undefined,'GET',{Authorization:'Bearer '+erneuert.access_token})
  assert.equal((await a.aufruf(geraete)).status,401)
  assert.equal((await neu()).status,200)
  assert.equal((await u.erneuern(a.refresh_token)).status,401)
  assert.equal((await neu()).status,401)
  assert.equal((await b.aufruf(geraete)).status,200)
  assert.equal((await a.b('/api/stand')).status,200)
})

test('Ein Widerruf während einer mobilen Beitrittsanfrage verhindert die Freigabe des Videoraums',async t=>{
  const u=await starten(t),a=await iphone(u,u.kim)
  const {rows:[{teilnahme}]}=await u.pool.query('SELECT teilnahme FROM mitte.konto WHERE id=1')
  const route=mobilRouter({pool:u.pool,ursprung:'https://mitte.de',testbetrieb:false,ios:u.ios,online:{melden(){}},
    termine:{holen:()=>assert.fail('Termindaten nach Widerruf gelesen')}})
  const headers={'x-mitte-build':'1','content-type':'application/json',authorization:'Bearer '+a.access_token}
  const pfad='/api/v1/events/'+randomUUID()+'/join'
  await assert.rejects(route({req:{headersDistinct:{}},res:{setHeader(){}},headers,pfad,method:'POST',lesen:async()=>{
    const r=await a.b('/api/teilnahme',{fassung,aktiv:false,bisher:teilnahme.meinungen.at(-1).zeit},1)
    assert.equal(r.status,200)
    return '{}'
  }}),{status:412})
})

test('Gerätewiderruf in App und Web gilt sofort, auch für schon begonnene Schreibanfragen',async t=>{
  const u=await starten(t)
  const a=await iphone(u,u.kim),b=await iphone(u,u.kim),c=await iphone(u,u.noah)
  const daten=await (await a.aufruf(geraete)).json()
  assert.equal(daten.devices.length,2)
  assert.equal(daten.devices.filter(g=>g.current).length,1)
  const widerruf=geraete+'/'+daten.devices.find(g=>!g.current).id+'/revoke'
  assert.equal((await c.aufruf(widerruf,{})).status,404)
  assert.equal((await b.aufruf(geraete)).status,200)
  const profil=await mobilZugang({pool:u.pool,ursprung:'https://mitte.de',testbetrieb:false}).anmelden('Bearer '+b.access_token)
  assert.ok(!JSON.stringify(profil).includes(nachweis(b.access_token)))
  await sitzungPruefen(u.pool,profil)
  const {rows:[{teilnahme}]}=await u.pool.query('SELECT teilnahme FROM mitte.konto WHERE id=$1',[profil.id])
  assert.equal((await a.b('/api/teilnahme',{fassung,aktiv:false,bisher:teilnahme.meinungen.at(-1).zeit},profil.id)).status,200)
  await assert.rejects(sitzungPruefen(u.pool,profil),{status:412})
  assert.equal((await a.aufruf(widerruf,{})).status,204)
  await assert.rejects(sitzungPruefen(u.pool,profil),{status:401})
  assert.equal((await b.aufruf(geraete)).status,401)
  assert.equal((await u.erneuern(b.refresh_token)).status,401)
  const liste=await (await a.b('/api/sitzungen')).json()
  const eintrag=liste.find(g=>g.geraet==='MITTE für iPhone')
  assert.equal(eintrag.nummer,daten.devices.find(g=>g.current).id)
  assert.equal((await a.b('/api/sitzungen/'+eintrag.nummer+'/beenden',{},1)).status,204)
  assert.equal((await a.aufruf(geraete)).status,401)
  assert.equal((await c.aufruf(geraete)).status,200)
})

test('Ein abgelaufenes Zugriffstoken ist erneuerbar, ein gesperrtes Konto oder fremder Ursprung nicht',async t=>{
  const u=await starten(t),a=await iphone(u,u.kim)
  const fremd=mobilZugang({pool:u.pool,ursprung:'https://test.example.org',testbetrieb:false})
  await assert.rejects(fremd.anmelden('Bearer '+a.access_token),{status:401})
  await u.pool.query("UPDATE mitte.mobil_geraet SET gueltig=now()-interval '1 second'")
  assert.equal((await a.aufruf(geraete)).status,401)
  const neu=await (await u.erneuern(a.refresh_token)).json()
  assert.ok(neu.access_token)
  await u.pool.query('UPDATE mitte.konto SET aktiv=false,generation=generation+1 WHERE id=1')
  assert.equal((await a.aufruf(geraete,undefined,'GET',{Authorization:'Bearer '+neu.access_token})).status,401)
  assert.equal((await u.erneuern(neu.refresh_token)).status,401)
})
