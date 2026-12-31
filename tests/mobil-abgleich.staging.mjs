import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {setTimeout as warten} from 'node:timers/promises'
import {beiAnmeldung,fassung} from '../apps/staging/teilnahme.mjs'
import {mobilPush,mitteilung} from '../apps/staging/mobil-push.mjs'
import {mobilZugang} from '../apps/staging/mobil-zugang.mjs'
import {pruefumgebung} from './pruefumgebung.mjs'
import {iphone,iosTest} from './iphone.mjs'

async function umgebung(t) {
  const u=await pruefumgebung(t,0,false,false,'127.0.0.1',undefined,undefined,false,true,false,undefined,iosTest())
  const ursprung='https://mitte.de'
  async function anmelden(name) {
    const uid=randomUUID(),mail=name+'@example.org',passwort=randomUUID()
    await u.pool.query('INSERT INTO mitte.konto(uid,mail,name,teilnahme) VALUES($1,$2,$3,$4)',
      [uid,mail,name,beiAnmeldung({meinungen:fassung})])
    u.konten.set(uid,passwort)
    u.faktoren.add(uid)
    const geraet=await iphone(u,{mail,passwort})
    const profil=await mobilZugang({pool:u.pool,ursprung,testbetrieb:false}).anmelden('Bearer '+geraet.access_token)
    return {...geraet,profil}
  }
  return {...u,anmelden}
}

test('Der gemeinsame Start spart einen Abruf. Zwei offene Geräte sehen dieselbe Änderung im Web.',async t=>{
  const u=await umgebung(t)
  const {aufruf,b}=await u.anmelden('kim')
  const lese=async weg=>{
    const r=await aufruf('/api/v1/'+weg)
    assert.equal(r.status,200)
    return r.json()
  }
  const alt=await lese('me')
  assert.equal(alt.start,undefined)
  const me=await lese('me?start=1')
  assert.deepEqual(me.start,await lese('home'))
  assert.deepEqual(await lese('sync'),{stand:me.stand,push:false})
  assert.equal((await aufruf('/api/v1/sync?stand=falsch')).status,400)
  assert.equal((await aufruf('/api/v1/push',{active:false},'PUT')).status,404)
  const abgleich=Promise.all([lese('sync?stand='+me.stand),lese('sync?stand='+me.stand)])
  await warten(150)
  assert.equal((await b('/api/stand')).status,200)
  await u.pool.query('UPDATE mitte.stand SET version=version+1')
  const [a,c]=await abgleich
  assert.deepEqual(a,c)
  assert.notEqual(a.stand,me.stand)
  assert.equal((await lese('me?start=1')).stand,a.stand)
})

test('Push ist gerätegebunden. Keine Inhalte, kein Nachversand alter Hinweise, Wiederholung nach Fehler und Widerruf',async t=>{
  const u=await umgebung(t)
  const {profil}=await u.anmelden('kim')
  const anderes=await u.anmelden('alex')
  const token='ac'.repeat(32)
  const versuche=[]
  const versand=mobilPush(u.pool,async (an,id)=>{
    assert.equal(an,token)
    versuche.push(mitteilung(id))
    if (versuche.length===1) throw new Error('Verbindung unterbrochen')
    return versuche.length===3?'entfernen':'angenommen'
  })
  const eintragen=async (konto,art='antwort')=>(await u.pool.query(
    'INSERT INTO mitte.hinweis(konto,art,ziel) VALUES ($1,$2,$3) RETURNING id',[konto,art,'frage/'+randomUUID()])).rows[0].id
  await eintragen(profil.id)
  await assert.rejects(versand.anmelden(profil,{active:true,token:'ungültig'}))
  await assert.rejects(versand.anmelden(profil,{active:true,token,konto:anderes.profil.id}))
  await versand.anmelden(profil,{active:true,token})
  assert.equal(await versand.aktiv(profil),true)
  await eintragen(anderes.profil.id)
  await versand.zustellen()
  assert.equal(versuche.length,0)
  const nr=await eintragen(profil.id)
  await versand.anmelden(profil,{active:true,token})
  await Promise.all([versand.zustellen(),versand.zustellen()])
  assert.equal(versuche.length,1)
  assert.deepEqual(versuche[0],{aps:{alert:{body:'Es gibt Neuigkeiten in MITTE.'},sound:'default'},hinweis:nr})
  await u.pool.query('UPDATE mitte.mobil_push SET ab=now()')
  await versand.zustellen()
  await versand.zustellen()
  assert.deepEqual(versuche,[mitteilung(nr),mitteilung(nr)])
  await versand.anmelden(anderes.profil,{active:true,token})
  assert.equal(await versand.aktiv(profil),false)
  await eintragen(anderes.profil.id)
  await versand.zustellen()
  assert.equal(await versand.aktiv(anderes.profil),false)
  await versand.anmelden(profil,{active:true,token})
  await versand.anmelden(profil,{active:false})
  assert.equal(await versand.aktiv(profil),false)
  await versand.anmelden(profil,{active:true,token})
  await eintragen(profil.id)
  await u.pool.query("UPDATE mitte.konto SET teilnahme='{}' WHERE id=$1",[profil.id])
  await versand.zustellen()
  assert.equal(versuche.length,3)
  await u.pool.query('DELETE FROM mitte.sitzung WHERE konto=$1',[profil.id])
  assert.equal((await u.pool.query('SELECT 1 FROM mitte.mobil_push')).rowCount,0)
  await assert.rejects(versand.anmelden(profil,{active:true,token}),{status:401})
})

test('Push beachtet gelesene Einzel- und Gruppennachrichten und verwirft verwaiste Hinweise',async t=>{
  const u=await umgebung(t)
  const kim=await u.anmelden('kim'),alex=await u.anmelden('alex')
  await u.anmelden('noa')
  const gesendet=[]
  const versand=mobilPush(u.pool,async (_,id)=>{ gesendet.push(id); return 'angenommen' })
  await versand.anmelden(kim.profil,{active:true,token:'aa'.repeat(32)})
  await u.pool.query("INSERT INTO mitte.hinweis(konto,art,ziel) VALUES ($1,'direkt',$2)",
    [kim.profil.id,'nachrichten?nachricht='+randomUUID()])
  await versand.zustellen()
  assert.deepEqual(gesendet,[])
  for (const an of [['kim'],['kim','noa']]) {
    for (const gelesen of [true,false]) {
      const r=await alex.aufruf('/api/v1/messages',{an,inhalt:'Hallo'},'POST',{'Idempotency-Key':randomUUID()})
      assert.equal(r.status,200)
      const {id}=await r.json()
      if (gelesen) assert.equal((await kim.aufruf('/api/v1/messages/'+id+'/read',{fassung:1},'PUT',
        {'Idempotency-Key':randomUUID()})).status,200)
      const vorher=gesendet.length
      await versand.zustellen()
      assert.equal(gesendet.length,vorher+(gelesen?0:1))
    }
  }
})

test('Eine verspätete Apple-Antwort darf eine neue Anmeldung nicht löschen. Tokenwechsel beendet die Wartezeit.',async t=>{
  const u=await umgebung(t)
  const {profil}=await u.anmelden('kim')
  const token='da'.repeat(32),neu='dc'.repeat(32)
  const anmelden=()=>versand.anmelden(profil,{active:true,token})
  const eintragen=()=>u.pool.query("INSERT INTO mitte.hinweis(konto,art,ziel) VALUES ($1,'antwort',$2)",[profil.id,'frage/'+randomUUID()])
  const versuche=[]
  const versand=mobilPush(u.pool,async an=>{
    versuche.push(an)
    if (versuche.length===1) {
      await versand.anmelden(profil,{active:false})
      await anmelden()
      return 'entfernen'
    }
    if (versuche.length===2) throw new Error('Unterbrochen')
    return 'angenommen'
  })
  await anmelden()
  await eintragen()
  await versand.zustellen()
  assert.equal(await versand.aktiv(profil),true)
  await eintragen()
  await versand.zustellen()
  await anmelden()
  await versand.zustellen()
  assert.deepEqual(versuche,[token,token])
  await versand.anmelden(profil,{active:true,token:neu})
  await versand.zustellen()
  await versand.zustellen()
  assert.deepEqual(versuche,[token,token,neu])
})
