import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {testEnvironment} from './test-environment.mjs'
import {onSignIn,revision} from '../apps/staging/participation.mjs'
import {testRecording} from './test-recording.mjs'
import {recordings} from '../apps/staging/recording.mjs'
import {eventManagement} from '../apps/staging/events.mjs'
import redirect from '../apps/staging/redirect.mjs'

const video={url:'wss://mitte-test.livekit.cloud',key:'test',secret:randomUUID()}

async function environment(t,withRecording=true,preview) {
  const lk=testRecording()
  const u=await testEnvironment(t,0,false,!preview,'127.0.0.1',undefined,preview??video,false,!!preview,false,withRecording?lk:undefined)
  async function signIn(name) {
    const mail=name.toLowerCase()+'@example.org',uid=randomUUID(),password=randomUUID()
    u.konten.set(uid,password)
    const {rows:[{id}]}=await u.pool.query('INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES($1,$2,$3,$4) RETURNING id',[mail,name,uid,onSignIn({meinungen:revision})])
    const browser=u.browser()
    await browser('/anmelden',{mail,passwort: password})
    const cookie=(await browser('/zweiter-faktor',{code:'123456'})).headers.get('set-cookie').split(';')[0]
    return (route,method='GET',command,header)=>fetch(u.ort+route,{method,headers:{
      cookie,origin:u.ursprung,'x-mitte-profil':String(id),'Content-Type':'application/json',...header
    },body:JSON.stringify(command)})
  }
  const kim=await signIn('Kim'),max=await signIn('Max'),lea=await signIn('Lea')
  const id=randomUUID(),route='/api/termine/'+id,path=route+'/aufnahme',room='staging-aufnahme-termin-'+id+'-0'
  const plan={vorgang:id,titel:'Offene Runde',zeiten:[Math.ceil(Date.now()/60000)*60000+300000],dauer:45,gaeste:[2],ort:{art:'livekit'},fest:true}
  assert.equal((await kim('/api/termine','POST',plan)).status,200)
  const state=async who=>(await who(path)).json()
  const line=async()=>(await u.pool.query('SELECT * FROM mitte.aufnahme ORDER BY beginn DESC LIMIT 1')).rows[0]
  const free=async()=>{ await u.aufnahmen.interval(true); await u.aufnahmen.interval(true); await u.aufnahmen.warten() }
  const launch=async(who=kim,before=null)=>who(path,'POST',{aktion:'starten',vorher: before})
  const stop=(recording,who=kim)=>who(path,'POST',{aktion:'beenden',aufnahme: recording})
  async function record() {
    lk.anwesend(room,1,2)
    const r=await launch()
    assert.equal(r.status,200)
    await u.aufnahmen.warten()
    const {aktiv: active}=await state(kim)
    assert.equal(active.status,'laeuft')
    return active.id
  }
  async function done() {
    const a=await record()
    assert.equal((await stop(a)).status,200)
    lk.abschliessen()
    await free()
    return a
  }
  return {...u,lk,kim,max,lea,id,weg: route,pfad: path,raum: room,stand: state,zeile: line,frei: free,starten: launch,stoppen: stop,aufzeichnen: record,fertig: done}
}

const yes='?aufnahme=zugestimmt'
test('Without setup, no notice and no confirmation are needed',async t=>{
  const {kim,pfad: path,weg: route}=await environment(t,false)
  assert.equal((await kim(path)).status,404)
  assert.equal((await (await kim('/api/stand')).json()).profil.aufnahmen,undefined)
  assert.equal((await kim(route+'/einlass','POST')).status,200)
})

test('The local cloud preview uses its own recording room and requires the confirmation',async t=>{
  const roomPrefix='vorschau-'+randomUUID()+'-'
  const {kim,id,weg: route}=await environment(t,true,{...video,testprojekt:true,raumPraefix: roomPrefix})
  const {profil: profile}=await (await kim('/api/stand')).json()
  assert.equal(profile.konferenz,'cloud')
  assert.equal(profile.aufnahmen,true)
  assert.ok(!profile.testbetrieb)
  assert.equal((await kim(route+'/einlass','POST')).status,409)
  const {token}=await (await kim(route+'/einlass'+yes,'POST')).json()
  const card=JSON.parse(Buffer.from(token.split('.')[1],'base64url'))
  assert.equal(card.video.room,roomPrefix+'aufnahme-termin-'+id+'-0')
})

test('Only event calls use the recording feature and its join confirmation',async t=>{
  const {kim,max,id,lk}=await environment(t)
  const page=async nr=>(await max('/os/konferenz/'+nr)).text()
  const event=await page(id)
  assert.match(event,/data-aufnahmen="aktiv"/)
  assert.doesNotMatch(event,/data-anruf/)
  const {id:call}=await (await kim('/api/anrufe','POST',{an:2})).json()
  const direct=await page(call)
  assert.match(direct,/data-anruf/)
  assert.doesNotMatch(direct,/data-aufnahmen/)
  assert.equal((await max('/api/anrufe/'+call+'/einlass','POST',{})).status,200)
  assert.equal((await kim('/api/termine/'+call+'/aufnahme','POST',{aktion:'starten',vorher:null})).status,404)
  assert.equal(lk.vorgaenge.size,0)
})

test('Before joining, the confirmation applies even without a running recording',async t=>{
  const {kim,max,lea,pfad: path,weg: route,lk,raum: room,starten: launch,stand: state,aufnahmen: recordings}=await environment(t)
  assert.equal((await (await kim('/api/stand')).json()).profil.aufnahmen,true)
  assert.equal((await kim(route+'/einlass','POST')).status,409)
  assert.equal((await kim(route+'/einlass'+yes,'POST')).status,200)
  assert.equal((await launch()).status,409)
  lk.anwesend(room,1,2)
  assert.equal((await launch(lea)).status,404)
  assert.equal((await lea(path)).status,404)
  assert.equal((await kim(path,'POST',{aktion:'starten',vorher:null},{'x-mitte-profil':'2'})).status,401)
  assert.equal((await kim(path,'POST',{aktion:'anfragen',ki:true})).status,400)
  const r=await launch(max)
  await recordings.warten()
  assert.equal(r.status,200)
  assert.equal((await state(kim)).aktiv.status,'laeuft')
  assert.equal((await kim(path,'POST',{aktion:'beenden',aufnahme:(await state(kim)).aktiv.id})).status,403,'Auch die Organisation kann eine fremde Aufnahme nicht stoppen')
  assert.equal(lk.vorgaenge.size,1)
  assert.equal((await max(route+'/einlass','POST')).status,409)
  assert.equal((await max(route+'/einlass'+yes,'POST')).status,200)
})

test('The confirmation reaches the service even behind Cloudflare',async t=>{
  // The redirects in front of staging and mitte.de pass through only a few headers.
  const {kim,weg: route}=await environment(t)
  const network=globalThis.fetch
  t.mock.method(globalThis,'fetch',(url,request)=>{
    const target=new URL(url)
    if (target.host!=='mitte-os-test-4ghk.onrender.com') return network(url,request)
    const {origin,...header}=Object.fromEntries(request.headers)
    assert.equal(origin,target.origin)
    return kim(target.pathname+target.search,request.method,undefined,header)
  })
  const joining=extra=>redirect.fetch(new Request('https://staging.mitte.de'+route+'/einlass'+extra,
    {method:'POST',headers:{origin:'https://staging.mitte.de','X-Mitte-Profil':'1'}}))
  assert.equal((await joining('')).status,409)
  assert.equal((await joining(yes)).status,200)
})

test('If the account ends during the room check, no recording starts anymore',async t=>{
  const {pool,lk,starten: launch,zeile: line}=await environment(t)
  lk.dienst.anwesende=async()=>{
    await pool.query('UPDATE mitte.konto SET aktiv=false WHERE id=1')
    return [1,2]
  }
  assert.equal((await launch()).status,401)
  assert.equal(await line(),undefined)
  assert.equal(lk.vorgaenge.size,0)
})

test('Two simultaneous clicks and a delayed retry start only one recording',async t=>{
  const {kim,max,raum: room,lk,starten: launch,stoppen: stop,frei: free,stand: state,aufnahmen: recordings}=await environment(t)
  lk.anwesend(room,1,2)
  const both=await Promise.all([launch(kim),launch(max)])
  await recordings.warten()
  const ids=await Promise.all(both.map(async r=>(await r.json()).aktiv.id))
  assert.equal(ids[0],ids[1])
  assert.equal(lk.vorgaenge.size,1)
  const own=(await state(max)).aktiv.eigene
  assert.notEqual(own,(await state(kim)).aktiv.eigene)
  assert.equal((await stop(ids[0],own?kim:max)).status,403)
  assert.equal((await stop(ids[0],own?max:kim)).status,200)
  lk.abschliessen()
  await free()
  await launch()
  assert.equal((await state(kim)).aktiv,null)
  await launch(kim,ids[0])
  assert.equal(lk.vorgaenge.size,2)
})

test('An error while stopping keeps admission and further recordings blocked until confirmed',async t=>{
  const {lk,kim,max,weg: route,aufzeichnen: record,stoppen: stop,starten: launch,stand: state,aufnahmen: recordings}=await environment(t)
  const a=await record(),old=lk.dienst.beenden
  lk.dienst.beenden=async()=>{throw Error('Ausfall')}
  const r=await stop(a,kim)
  assert.equal((await r.json()).aktiv.status,'stoppt')
  assert.equal((await max(route+'/einlass'+yes,'POST')).status,409)
  await launch(kim,a)
  assert.equal(lk.vorgaenge.size,1)
  lk.dienst.beenden=old
  await recordings.interval(true)
  assert.ok([...lk.vorgaenge.values()][0].angehalten)
  assert.equal((await state(kim)).aktiv.status,'stoppt')
  const again=t.mock.method(lk.dienst,'beenden')
  await recordings.interval(true)
  assert.equal(again.mock.callCount(),0,'Während der Verarbeitung ist kein weiterer Stopp nötig')
  lk.abschliessen()
  await recordings.interval(true)
  assert.equal((await state(kim)).aktiv,null)
  assert.equal((await max(route+'/einlass'+yes,'POST')).status,200)
})

test('An ID alone does not yet confirm a running recording',async t=>{
  const {lk,kim,max,raum: room,stand: state,starten: launch,stoppen: stop,zeile: line,aufnahmen: recordings}=await environment(t)
  lk.anwesend(room,1,2)
  lk.wartet=true
  await launch()
  await recordings.warten()
  assert.ok((await line()).bildspur)
  await recordings.interval(true)
  const {aktiv: active}=await state(kim)
  assert.equal(active.status,'startet')
  lk.wartet=false
  await recordings.interval(true)
  assert.equal((await state(max)).aktiv.status,'laeuft')
  await stop(active.id)
  await recordings.interval(true)
  assert.equal((await state(kim)).aktiv.status,'stoppt')
})

test('On a join during the start, stopping remains reserved for the person who started',async t=>{
  const {lk,kim,max,weg: route,raum: room,stand: state,starten: launch,stoppen: stop,zeile: line,pfad: path,aufnahmen: recordings}=await environment(t)
  lk.anwesend(room,1)
  const original=lk.dienst.starten
  const signal=Promise.withResolvers(),next=Promise.withResolvers()
  lk.dienst.starten=async(...args)=>{
    const id=await original(...args)
    signal.resolve()
    await next.promise
    return id
  }
  const run=await launch()
  assert.equal((await run.json()).aktiv.status,'startet')
  await signal.promise
  try {
    assert.equal((await max(route+'/einlass','POST')).status,409)
    assert.equal((await max(route+'/einlass'+yes,'POST')).status,200)
    lk.anwesend(room,1,2)
    assert.equal((await max(path,'POST',{aktion:'verbunden'})).status,200)
    const {aktiv: active}=await state(kim)
    assert.equal(active.status,'startet')
    assert.equal((await stop(active.id,max)).status,403)
    assert.equal((await stop(active.id,kim)).status,200)
  } finally { next.resolve() }
  await recordings.warten()
  assert.ok((await line()).beteiligte.includes(2))
  assert.equal((await state(kim)).aktiv.status,'stoppt')
  assert.ok([...lk.vorgaenge.values()][0].angehalten)
})

test('Invitees can play the recording, others cannot',async t=>{
  const {lk,kim,max,lea,pfad: path,stand: state,aufzeichnen: record,frei: free,pool}=await environment(t)
  const a=await record(),file=path+'/'+a+'.mp4'
  assert.equal((await max(file)).status,404)
  assert.equal((await max(file+'?download=1')).status,404)
  assert.equal((await max(path,'POST',{aktion:'beenden',aufnahme:a})).status,403)
  assert.equal((await kim(path,'POST',{aktion:'beenden',aufnahme:a})).status,200)
  assert.ok([...lk.vorgaenge.values()][0].angehalten)
  assert.equal((await state(kim)).aktiv.status,'stoppt')
  lk.abschliessen()
  await free()
  const [e]=(await state(max)).aufnahmen
  assert.equal(e.status,'fertig')
  assert.equal(e.dauer,125)
  assert.ok(e.abspielbar && e.loeschbar)
  const whole=await max(file)
  assert.equal(whole.status,200)
  assert.equal(whole.headers.get('content-type'),'video/mp4')
  assert.equal(whole.headers.get('content-disposition'),null)
  assert.equal(e.groesse,lk.inhalt.length)
  assert.match(whole.headers.get('cache-control'),/no-store/)
  assert.equal(await whole.text(),lk.inhalt.toString())
  const part=await max(file,'GET',undefined,{range:'bytes=2-5'})
  assert.equal(part.status,206)
  assert.equal(part.headers.get('content-range'),'bytes 2-5/'+lk.inhalt.length)
  assert.equal(await part.text(),lk.inhalt.toString().slice(2,6))
  assert.equal((await max(file,'GET',undefined,{range:'bytes=9999-'})).status,416)
  assert.equal((await max(file,'HEAD')).headers.get('content-length'),String(lk.inhalt.length))
  assert.equal((await lea(file)).status,404)
  assert.equal((await lea(path)).status,404)
  // Private recordings appear neither in the shared state nor on the separate main service.
  assert.doesNotMatch(await (await max('/api/stand')).text(),new RegExp(a))
  const main=recordings({pool,zugang:video,termine:eventManagement(pool,true),live:true,...lk})
  await pool.query("UPDATE mitte.aufnahme SET status='geloescht'")
  await main.interval(true)
  assert.equal(lk.dateien.size,1)
})

test('Finished videos stay available in the event and as MP4 even after years',async t=>{
  const {lk,kim,max,lea,id,pfad: path,stand: state,pool,fertig: done,frei: free}=await environment(t)
  const a=await done(),file=path+'/'+a+'.mp4?download=1'
  await pool.query("UPDATE mitte.aufnahme SET beginn=now()-interval '10 years'")
  await free()
  const [e]=(await state(max)).aufnahmen
  assert.ok(e.abspielbar && !('bis' in e))
  const download=await max(file)
  assert.equal(download.status,200)
  assert.equal(download.headers.get('content-type'),'video/mp4')
  assert.match(download.headers.get('content-disposition'),/^attachment; filename="MITTE-Video-[0-9TZ-]+[a-f0-9]{8}\.mp4"$/)
  assert.match(download.headers.get('cache-control'),/no-store/)
  assert.deepEqual(Buffer.from(await download.arrayBuffer()),lk.inhalt)
  const part=await kim(file,'GET',undefined,{range:'bytes=3-7'})
  assert.equal(part.status,206)
  assert.equal(part.headers.get('content-disposition'),download.headers.get('content-disposition'))
  assert.deepEqual(Buffer.from(await part.arrayBuffer()),lk.inhalt.subarray(3,8))
  assert.equal((await lea(file)).status,404)
  await pool.query("UPDATE mitte.termin SET inhalt=jsonb_set(inhalt,'{kreis}','[1]') WHERE id=$1",[id])
  assert.equal((await max(file)).status,404,'Entfernte Eingeladene dürfen auch über alte Links nichts herunterladen')
  assert.equal((await kim(file,'HEAD')).status,200)
})

test('Deleting blocks downloads immediately. Cleanup is retried if storage fails',async t=>{
  const {lk,kim,max,pfad: path,pool,zeile: line,fertig: done,frei: free}=await environment(t)
  const a=await done(),file=path+'/'+a+'.mp4?download=1'
  const remove=lk.speicher.loeschen
  lk.speicher.loeschen=async()=>{throw Error('Speicher nicht erreichbar')}
  assert.equal((await max(path,'POST',{aktion:'loeschen',aufnahme:a})).status,200)
  assert.equal((await kim(file)).status,404)
  await free()
  assert.equal(lk.dateien.size,1)
  assert.equal((await line()).bereinigt_am,null)
  lk.speicher.loeschen=remove
  await free()
  assert.equal(lk.dateien.size,0)
  assert.ok((await line()).bereinigt_am)
  await pool.query("UPDATE mitte.aufnahme SET bereinigt_am=now()-interval '31 days'")
  await free()
  assert.equal(await line(),undefined)
})

test('Anyone who attended can delete the only video file for everyone',async t=>{
  const {lk,kim,max,pfad: path,stand: state,zeile: line,fertig: done}=await environment(t)
  const a=await done()
  assert.deepEqual([...lk.dateien.keys()],['aufnahmen/'+a+'.mp4'])
  assert.equal((await max(path,'POST',{aktion:'loeschen',aufnahme:a})).status,200)
  assert.equal(lk.dateien.size,0)
  assert.ok((await line()).bereinigt_am)
  const [e]=(await state(kim)).aufnahmen
  assert.equal(e.status,'geloescht')
  assert.ok(!e.abspielbar)
  assert.equal((await kim(path+'/'+a+'.mp4')).status,404)
})

test('An interrupted start response only releases the room after the actual end',async t=>{
  const {lk,kim,raum: room,pool,stand: state,zeile: line,frei: free,starten: launch,aufnahmen: recordings}=await environment(t)
  lk.anwesend(room,1)
  const original=lk.dienst.starten
  lk.dienst.starten=async(...args)=>{await original(...args);throw Error('Antwort verloren')}
  await launch()
  await recordings.warten()
  assert.equal((await state(kim)).aktiv.status,'stoppt')
  await pool.query("UPDATE mitte.aufnahme SET beginn=now()-interval '2 minutes'")
  await free()
  assert.ok([...lk.vorgaenge.values()][0].angehalten)
  assert.equal((await line()).status,'stoppt')
  lk.abschliessen()
  await free()
  assert.equal((await line()).status,'fehlgeschlagen')
  assert.ok((await line()).bereinigt_am)
  assert.equal(lk.dateien.size,0)
})

test('If LiveKit no longer knows the job, the file in storage decides',async t=>{
  const {lk,kim,max,pfad: path,pool,stand: state,zeile: line,frei: free,aufzeichnen: record,stoppen: stop}=await environment(t)
  const a=await record()
  lk.abschliessen()
  lk.vorgaenge.clear()
  await free()
  assert.equal((await line()).status,'laeuft','Eine junge Aufnahme gilt ohne Bestätigung nicht als beendet')
  assert.equal((await stop(a)).status,200)
  assert.equal((await line()).status,'stoppt')
  await pool.query("UPDATE mitte.aufnahme SET beginn=now()-interval '5 hours'")
  await free()
  const [e]=(await state(kim)).aufnahmen
  assert.deepEqual([e.status,e.dauer,e.groesse,e.loeschbar],['fertig',null,lk.inhalt.length,true])
  assert.equal((await max(path,'POST',{aktion:'loeschen',aufnahme:a})).status,200)
  assert.equal(lk.dateien.size,0)
})

test('Without a job and without a file the recording has failed, with locked storage it stays open',async t=>{
  const {lk,pool,zeile: line,frei: free,aufzeichnen: record}=await environment(t)
  await record()
  lk.vorgaenge.clear()
  await pool.query("UPDATE mitte.aufnahme SET beginn=now()-interval '5 hours'")
  const size=lk.speicher.groesse
  lk.speicher.groesse=async()=>{throw Error('Zugriff gesperrt')}
  await free()
  assert.equal((await line()).status,'laeuft')
  lk.speicher.groesse=size
  await free()
  assert.equal((await line()).status,'fehlgeschlagen')
})

test('Admitted guests can start and delete, but get no playback',async t=>{
  const {lk,pool,id,raum: room,frei: free,aufnahmen:direct}=await environment(t)
  const event=await eventManagement(pool).raum(id)
  const lea={id:3,name:'Lea'},command={aktion:'starten',vorher:null}
  lk.anwesend(room,1,3)
  await assert.rejects(direct.bearbeiten(event,lea,command,false),{status:404})
  await assert.rejects(direct.bearbeiten(event,{...lea,freigabe:1},command,true),{status:400})
  const {aktiv: active}=await direct.bearbeiten(event,lea,command,true)
  await direct.warten()
  assert.equal((await direct.zeigen(event,3,true)).aktiv.status,'laeuft')
  await direct.bearbeiten(event,lea,{aktion:'beenden',aufnahme:active.id},true)
  lk.abschliessen()
  await free()
  const [a]=(await direct.zeigen(event,3,false)).aufnahmen
  assert.equal(a.loeschbar,true)
  assert.equal(a.abspielbar,undefined)
  await assert.rejects(direct.senden(event,lea,active.id,{headers:{}},{}),{status:404})
  await assert.rejects(direct.senden(event,lea,active.id,{headers:{}},{},true),{status:404})
  await direct.bearbeiten(event,lea,{aktion:'loeschen',aufnahme:active.id},false)
  assert.equal(lk.dateien.size,0)
})

test('A reported recording can no longer be played, even with its original link',async t=>{
  const {kim,max,lea,pfad: path,stand: state,fertig: done}=await environment(t)
  const id=await done(),file=path+'/'+id+'.mp4'
  const f={aktion:'melden',bereich:'aufnahmen',eintrag:id,nr:0,fassung:0,
    grund:'Bitte die Aufnahme überprüfen',bestaetigt:true,privat:true}
  assert.equal((await lea('/api/meldungen','PUT',f)).status,404)
  assert.equal((await max('/api/meldungen','PUT',{...f,privat:false})).status,400)
  const result=await max('/api/meldungen','PUT',f)
  assert.equal(result.status,200)
  const testCase=await result.json()
  assert.equal((await max('/api/meldungen/'+testCase.id+'/aufnahme')).status,403)
  assert.equal((await kim(file)).status,404)
  assert.equal((await max(file+'?download=1')).status,404)
  assert.equal((await state(kim)).aufnahmen[0].status,'pruefung')
  assert.equal((await max(path,'POST',{aktion:'loeschen',aufnahme:id})).status,200)
  assert.equal((await (await max('/api/meldungen')).json())[0].stand,'entfernt')
})
