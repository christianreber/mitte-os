import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {gunzipSync} from 'node:zlib'
import {pruefumgebung} from './pruefumgebung.mjs'
import {laden} from '../apps/staging/daten.mjs'
import {sichern} from '../apps/staging/sicherung.mjs'
import {kontoloeschung} from '../apps/staging/kontoloeschung.mjs'

async function umgebung(t) {
  const u=await pruefumgebung(t)
  async function anmelden(name) {
    const mail=name.toLowerCase()+'@example.org',uid=randomUUID(),passwort=randomUUID()
    u.konten.set(uid,passwort)
    const {rows:[{id}]}=await u.pool.query('INSERT INTO mitte.konto(mail,name,uid) VALUES($1,$2,$3) RETURNING id',[mail,name,uid])
    const browser=u.browser()
    await browser('/anmelden',{mail,passwort})
    const cookie=(await browser('/zweiter-faktor',{code:'123456'})).headers.get('set-cookie').split(';')[0]
    const ruf=(weg,wert,kopf={})=>fetch(u.ort+weg,{method:wert===undefined?'GET':'PUT',headers:{
      cookie,origin:u.ursprung,'x-mitte-profil':String(id),'Content-Type':'application/json',...kopf},
      ...wert!==undefined && {body:JSON.stringify(wert)},redirect:'manual'})
    const senden=(an,felder={},fassung=0)=>{
      const wert={id:randomUUID(),von:name,an,inhalt:'Hallo',zeit:Date.now(),gelesen:[],...felder}
      return ruf('/api/stand',{aenderungen:[{bereich:'nachrichten',fassung,wert}],bilder:[]}).then(r=>({status:r.status,wert}))
    }
    const stand=async()=>(await ruf('/api/stand')).json()
    const holen=async(nachricht,kennt='')=>(await ruf('/api/chat?nachricht='+nachricht+'&kennt='+kennt)).json()
    return Object.assign(ruf,{id,mail,senden,stand,holen})
  }
  return {...u,kim:await anmelden('Kim'),max:await anmelden('Max'),lea:await anmelden('Lea')}
}

test('Reaktionen und Schreibanzeige bleiben im Gespräch und ändern keine Nachrichtenfassung',async t=>{
  const {kim,max,lea,browser,pool}=await umgebung(t)
  const {wert:n}=await kim.senden('Max')
  const vorher=await max.stand()
  assert.equal(vorher.profil.chat,true)
  const b={nachricht:n.id,zeichen:'👍',aktiv:true}
  assert.equal((await browser()('/api/chat?nachricht='+n.id)).status,401)
  assert.equal((await kim('/api/chat?nachricht='+n.id,undefined,{'x-mitte-profil':String(max.id)})).status,401)
  assert.equal((await kim('/api/chat/reaktion',b,{origin:'https://example.org'})).status,403)
  assert.equal((await kim('/api/chat/reaktion',b,{'Content-Type':'text/plain'})).status,415)
  assert.equal((await kim('/api/chat/reaktion',{...b,zeichen:'🍕'})).status,400)
  assert.equal((await kim('/api/chat?nachricht=1')).status,400)
  assert.equal((await kim('/api/chat?nachricht='+randomUUID())).status,404)
  for (const [weg,wert] of [['/api/chat?nachricht='+n.id],['/api/chat/reaktion',b],['/api/chat/schreibt',{nachricht:n.id,aktiv:true}]]) {
    assert.equal((await lea(weg,wert)).status,404)
  }
  let {stand}=await kim.holen(n.id)
  let wartet=kim.holen(n.id,stand)
  assert.equal((await max('/api/chat/schreibt',{nachricht:n.id,aktiv:true})).status,204)
  let neu=await wartet
  assert.deepEqual(neu.schreiben,[max.id])
  wartet=kim.holen(n.id,neu.stand)
  await Promise.all([max('/api/chat/reaktion',b),max('/api/chat/reaktion',b)])
  neu=await wartet
  assert.deepEqual(neu.reaktionen,{[n.id]:[['👍',[max.id]]]})
  await kim('/api/chat/reaktion',b)
  assert.deepEqual((await max.holen(n.id)).reaktionen,{[n.id]:[['👍',[max.id,kim.id]]]})
  assert.deepEqual((await (await max('/api/chat/reaktion',{...b,aktiv:false})).json()).reaktionen,{[n.id]:[['👍',[kim.id]]]})
  const danach=await max.stand()
  assert.equal(danach.version,vorher.version)
  assert.deepEqual(danach.fassungen,vorher.fassungen)
  // Eine Reaktion aus der Zwischenzeit verhindert den Lesevermerk nicht.
  stand=(await kim.holen(n.id)).stand
  wartet=kim.holen(n.id,stand)
  assert.equal((await max.senden('Max',{...n,gelesen:['Max']},1)).status,200)
  assert.notEqual((await wartet).verlauf,neu.verlauf)
  assert.deepEqual((await kim.stand()).daten.nachrichten[0].gelesen,['Max'])
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM mitte.hinweis WHERE art<>'direkt'")).rows[0].n,0)
})

test('Antworten nennen ihre Nachricht dauerhaft und übersteigen nie den Personenkreis',async t=>{
  const {kim,max,lea,pool,versand}=await umgebung(t)
  const {wert:direkt}=await kim.senden('Max')
  const {wert:gruppe}=await kim.senden(['Max','Lea'])
  assert.equal((await max.senden('Kim',{antwortAuf:gruppe.id})).status,403)
  assert.equal((await lea.senden('Kim',{antwortAuf:direkt.id})).status,403)
  assert.equal((await max.senden('Kim',{antwortAuf:'falsch'})).status,400)
  const {status,wert:antwort}=await max.senden('Kim',{antwortAuf:direkt.id})
  assert.equal(status,200)
  assert.equal((await lea.senden(['Kim','Max'],{antwortAuf:gruppe.id})).status,200)
  const lesen=async()=>(await kim.stand()).daten.nachrichten.find(m=>m.id===antwort.id)
  assert.equal((await lesen()).antwortAuf,direkt.id)
  assert.equal((await kim.senden('Kim',{...antwort,antwortAuf:gruppe.id,gelesen:['Kim']},1)).status,403)
  const {rows:[e]}=await pool.query('SELECT inhalt,zusatz,antwort_auf FROM mitte.eintrag WHERE id=$1',[antwort.id])
  assert.equal(e.inhalt.antwortAuf,undefined,'Die ältere Fassung kennt das Feld nicht')
  assert.equal(e.zusatz,null)
  assert.equal(e.antwort_auf,direkt.id)
  // So speichert eine ältere Fassung den Lesevermerk.
  await pool.query('UPDATE mitte.eintrag SET inhalt=$2,zusatz=NULL,fassung=fassung+1 WHERE id=$1',[antwort.id,{...e.inhalt,gelesen:['Kim']}])
  assert.equal((await lesen()).antwortAuf,direkt.id)
  const app={id:kim.id,name:'Kim',mail:kim.mail,verwaltung:false,freigabe:randomUUID(),rechte:['mitte.lesen','mitte.nachrichten']}
  const {profil}=await laden(pool,app,null,versand)
  assert.equal(profil.chat,undefined,'KI-Apps erhalten keinen Zugang zu Reaktionen')
})

test('Gruppe und Einzelgespräch derselben Personen teilen weder Reaktionen noch Schreibanzeige',async t=>{
  const {kim,max,lea}=await umgebung(t)
  const {wert:direkt}=await kim.senden('Max'),{wert:gruppe}=await kim.senden(['Max','Lea'])
  await max('/api/chat/reaktion',{nachricht:gruppe.id,zeichen:'🙏',aktiv:true})
  await max('/api/chat/schreibt',{nachricht:gruppe.id,aktiv:true})
  const {reaktionen,schreiben}=await kim.holen(direkt.id)
  assert.deepEqual([reaktionen,schreiben],[{},[]])
  assert.deepEqual((await lea.holen(gruppe.id)).schreiben,[max.id])
})

test('Ohne Erweiterung 011 bleiben Nachrichten nutzbar, die neuen Funktionen sind ausgeblendet',async t=>{
  const {kim,max,pool,speicher}=await umgebung(t)
  await pool.query('DROP TABLE mitte.reaktion; ALTER TABLE mitte.eintrag DROP COLUMN antwort_auf')
  assert.equal((await kim.senden('Max')).status,200)
  const stand=await max.stand()
  assert.equal(stand.profil.chat,undefined)
  assert.equal(stand.daten.nachrichten.length,1)
  const dateien=new Map()
  assert.equal(await sichern(pool,speicher,async(n,w)=>dateien.set(n,w)),true)
})

test('Sicherung enthält Reaktionen, die Kontolöschung entfernt nur die eigenen',async t=>{
  const {kim,max,pool,speicher,anbieter}=await umgebung(t)
  const {wert:n}=await kim.senden('Max')
  for (const p of [kim,max]) await p('/api/chat/reaktion',{nachricht:n.id,zeichen:'🙏',aktiv:true})
  const dateien=new Map()
  await sichern(pool,speicher,async(name,wert)=>dateien.set(name,wert))
  const inhalt=JSON.parse(gunzipSync([...dateien].find(([name])=>name.endsWith('stand.json.gz'))[1]))
  assert.deepEqual(inhalt.reaktion.map(r=>[r.nachricht,r.konto,r.zeichen]).sort(),[[n.id,kim.id,'🙏'],[n.id,max.id,'🙏']].sort())
  const {rows:[s]}=await pool.query('SELECT kennung FROM mitte.sitzung WHERE konto=$1',[max.id])
  await kontoloeschung(pool,anbieter,speicher).loeschen({id:max.id,name:'Max',kennung:s.kennung,generation:0,verwaltung:false})
  assert.deepEqual((await pool.query('SELECT konto FROM mitte.reaktion')).rows,[{konto:kim.id}])
})
