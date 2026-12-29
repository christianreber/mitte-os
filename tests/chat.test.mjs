import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {chat} from '../apps/api/chat.mjs'
import {neueNachrichtGueltig,lokaleNachrichten} from '../apps/api/nachrichten.mjs'
import {lokalerDienst} from '../apps/api/dienst.mjs'
import {registrierung} from './profil.mjs'
import {arbeitsbereich} from './arbeitsbereich.mjs'
import chatregeln from '../apps/web/chatregeln.js'

const zeit=new Date(2026,5,10,12,0).getTime(),minute=60000
const m=(von,nach,felder={})=>({id:randomUUID(),von,an:'Kim',inhalt:'Hallo',zeit:zeit+nach*minute,gelesen:[],...felder})

test('Aufeinanderfolgende Nachrichten einer Person bilden bis zu Pause, Tag, Anruf oder Leselinie eine Gruppe',()=>{
  const verlauf=[m('Max',0),m('Max',1),m('Lea',2),m('Lea',30),m('Lea',31,{anruf:'verpasst'}),m('Lea',32),m('Lea',33),m('Lea',24*60)]
  const zeilen=chatregeln.gliedern(verlauf,verlauf[6].id)
  assert.deepEqual(zeilen.map(z=>z.erste),[true,false,true,true,true,true,true,true])
  assert.deepEqual(zeilen.map(z=>z.letzte),[false,true,true,true,true,true,true,true])
  assert.deepEqual(zeilen.map(z=>z.neuerTag),[true,false,false,false,false,false,false,true])
  assert.deepEqual(zeilen.map(z=>z.neu),[false,false,false,false,false,false,true,false])
  assert.deepEqual(chatregeln.gliedern([]),[])
  assert.equal(chatregeln.tagesname(zeit,zeit),'Heute')
  assert.equal(chatregeln.tagesname(zeit-24*60*minute,zeit),'Gestern')
  assert.match(chatregeln.tagesname(new Date(2025,0,5).getTime(),zeit),/Sonntag, 5\. Januar 2025/)
  assert.equal(chatregeln.lang('a'.repeat(500)),false)
  assert.equal(chatregeln.lang('a'.repeat(501)),true)
  assert.equal(chatregeln.lang('a\n'.repeat(12)),true)
})

test('Eine Antwort bezieht sich nur auf eine Nachricht aus demselben Personenkreis',()=>{
  const konten=['Kim','Max','Lea'].map(name=>({name,status:'aktiv'}))
  const direkt=m('Max',0),fremd=m('Lea',0,{an:'Max'}),gruppe=m('Max',0,{an:['Kim','Lea']}),anruf=m('Max',0,{anruf:'verpasst'})
  const alle=[direkt,fremd,gruppe,anruf]
  const neu=(an,antwortAuf)=>({id:randomUUID(),von:'Kim',an,inhalt:'Gerne',zeit,gelesen:[],...antwortAuf && {antwortAuf}})
  const gueltig=n=>neueNachrichtGueltig(n,'Kim',konten,alle)
  assert.equal(gueltig(neu('Max')),true)
  assert.equal(gueltig(neu('Max',direkt.id)),true)
  assert.equal(gueltig(neu(['Lea','Max'],gruppe.id)),true)
  for (const ziel of [fremd.id,gruppe.id,anruf.id,randomUUID()]) assert.equal(gueltig(neu('Max',ziel)),false)
  // Der Bezug steht nach dem Senden fest, auch beim Vermerk „gelesen“.
  const antwort={...neu('Max',direkt.id),von:'Max',an:'Kim'}
  assert.equal(lokaleNachrichten([direkt,antwort],[direkt,{...antwort,antwortAuf:undefined,gelesen:['Kim']}],'Kim',konten),null)
  assert.ok(lokaleNachrichten([direkt,antwort],[direkt,{...antwort,gelesen:['Kim']}],'Kim',konten))
})

function raum(t,optionen) {
  const reaktionen={},nachricht=randomUUID(),kreis=[1,2]
  let verlauf=1
  const c=chat({
    kreis(p,id) {
      if (id!==nachricht || !kreis.includes(p.id)) throw Object.assign(new Error(),{status:404})
      return kreis
    },
    lesen:()=>({verlauf:String(verlauf),reaktionen:structuredClone(reaktionen)}),
    setzen(p,b) { reaktionen[b.nachricht]=b.aktiv?[[b.zeichen,[p.id]]]:[] }
  },optionen)
  t.after(c.stoppen)
  const holen=(id,kennt='',signal=new AbortController().signal)=>c.verfolgen({id},nachricht,kennt,signal)
  return {c,nachricht,holen,neu:()=>{ verlauf++ }}
}

test('Reaktionen, neue Nachrichten und die Schreibanzeige erreichen die wartende Person sofort',async t=>{
  const {c,nachricht,holen,neu}=raum(t)
  let {stand,schreiben}=await holen(2)
  assert.deepEqual(schreiben,[])
  let wartet=holen(2,stand)
  await c.schreibt({id:1},{nachricht,aktiv:true})
  ;({stand,schreiben}=await wartet)
  assert.deepEqual(schreiben,[1])
  assert.deepEqual((await holen(1)).schreiben,[],'Die eigene Eingabe erscheint nicht')
  wartet=holen(2,stand)
  await c.reagieren({id:1},{nachricht,zeichen:'👍',aktiv:true})
  let antwort=await wartet
  assert.deepEqual(antwort.reaktionen,{[nachricht]:[['👍',[1]]]})
  wartet=holen(2,antwort.stand)
  neu()
  c.geaendert([2,1],1)
  antwort=await wartet
  assert.equal(antwort.verlauf,'2')
  assert.deepEqual(antwort.schreiben,[],'Mit dem Senden endet die Schreibanzeige')
})

test('Die Schreibanzeige verfällt ohne weitere Meldung, ungenutzte Gespräche bleiben nicht im Speicher',async t=>{
  const {c,nachricht,holen}=raum(t,{schreibfrist:40,wartezeit:60})
  await c.schreibt({id:1},{nachricht,aktiv:true})
  const erster=await holen(2)
  assert.deepEqual(erster.schreiben,[1])
  assert.deepEqual((await holen(2,erster.stand)).schreiben,[])
  assert.equal(c.raeume(),0)
  const ruhig=await holen(2)
  // Auch ohne Änderung endet die Anfrage nach der Frist mit demselben Stand.
  assert.equal((await holen(2,ruhig.stand)).stand,ruhig.stand)
  assert.equal(c.raeume(),0)
})

test('Fremde, KI-Apps und ungültige Angaben erhalten nichts, Abbruch und Obergrenze geben Anfragen frei',async t=>{
  const {c,nachricht,holen}=raum(t)
  const b={nachricht,zeichen:'👍',aktiv:true}
  for (const aufruf of [()=>holen(3),()=>c.reagieren({id:3},b),()=>c.schreibt({id:3},{nachricht,aktiv:true})]) await assert.rejects(async()=>aufruf(),{status:404})
  const app={id:1,freigabe:'app'}
  for (const aufruf of [()=>c.verfolgen(app,nachricht),()=>c.reagieren(app,b),()=>c.schreibt(app,{nachricht,aktiv:true})]) await assert.rejects(async()=>aufruf(),{status:403})
  for (const falsch of [{zeichen:'<b>'},{zeichen:'🍕'},{aktiv:'ja'},{nachricht:'1'},{konto:2}]) await assert.rejects(c.reagieren({id:1},{...b,...falsch}),{name:'ZodError'})
  const {stand}=await holen(1),abbruch=new AbortController()
  const offen=Array.from({length:12},()=>holen(1,stand,abbruch.signal))
  await new Promise(setImmediate)
  await assert.rejects(holen(1,stand),{status:429})
  abbruch.abort()
  await Promise.all(offen)
  assert.equal(c.raeume(),0)
  assert.equal((await holen(1)).stand,stand)
})

test('Die lokale Vorschau speichert Antworten und Reaktionen nur für die Beteiligten',async t=>{
  const dienst=lokalerDienst(':memory:',process.env.MITTE_WEBSITE)
  dienst.listen(0,'127.0.0.1')
  await once(dienst,'listening')
  t.after(()=>new Promise(resolve=>dienst.close(resolve)))
  const ort='http://127.0.0.1:'+dienst.address().port
  async function person(name,nr) {
    const r=await fetch(ort+'/registrieren',{method:'POST',headers:{origin:ort},redirect:'manual',
      body:registrierung({mail:'konto'+nr+'@example.invalid',name,passwort:randomUUID()})})
    assert.equal(r.status,303)
    const headers={origin:ort,cookie:r.headers.get('set-cookie').split(';')[0],'X-Mitte-Profil':String(nr),'Content-Type':'application/json'}
    return (weg,wert)=>fetch(ort+weg,wert===undefined?{headers}:{method:'PUT',headers,body:JSON.stringify(wert)})
  }
  const kim=await person('Kim Beispiel',1),max=await person('Max',2),lea=await person('Lea',3)
  const stand=async p=>(await p('/api/stand')).json()
  const erste={id:randomUUID(),von:'Kim Beispiel',an:'Max',inhalt:'Passt Donnerstag?',zeit,gelesen:[]}
  const {daten}=arbeitsbereich(),anfang=await stand(kim)
  assert.equal(anfang.profil.chat,true)
  daten.konten=[...daten.konten.filter(k=>!k.konto),...anfang.mitglieder]
  daten.nachrichten=[erste]
  assert.equal((await kim('/api/stand',{version:anfang.version,daten,bilder:[]})).status,200)
  const vonMax=await stand(max)
  vonMax.daten.nachrichten.push({id:randomUUID(),von:'Max',an:'Kim Beispiel',inhalt:'Ja',zeit:zeit+1,gelesen:[],antwortAuf:erste.id})
  assert.equal((await max('/api/stand',{version:vonMax.version,daten:vonMax.daten,bilder:[]})).status,200)
  assert.equal((await stand(kim)).daten.nachrichten[1].antwortAuf,erste.id)
  const reaktion={nachricht:erste.id,zeichen:'❤️',aktiv:true}
  for (let i=0;i<2;i++) assert.deepEqual((await (await max('/api/chat/reaktion',reaktion)).json()).reaktionen,{[erste.id]:[['❤️',[2]]]})
  assert.deepEqual((await (await kim('/api/chat?nachricht='+erste.id)).json()).reaktionen,{[erste.id]:[['❤️',[2]]]})
  assert.equal((await lea('/api/chat?nachricht='+erste.id)).status,404)
  assert.equal((await lea('/api/chat/reaktion',reaktion)).status,404)
  assert.equal((await kim('/api/chat/reaktion',{...reaktion,zeichen:'x'})).status,400)
  assert.equal((await max('/api/chat/schreibt',{nachricht:erste.id,aktiv:true})).status,204)
  assert.deepEqual((await (await kim('/api/chat?nachricht='+erste.id)).json()).schreiben,[2])
  assert.deepEqual((await (await max('/api/chat/reaktion',{...reaktion,aktiv:false})).json()).reaktionen,{})
})
