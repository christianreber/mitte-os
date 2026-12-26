import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {pruefumgebung} from './pruefumgebung.mjs'
import {laden,speichern,umfrageErgebnis} from '../apps/staging/daten.mjs'

async function umgebung(t) {
  const {pool,versand}=await pruefumgebung(t)
  async function anmelden(name) {
    const mail=name+'@example.org',kennung=randomUUID()
    const {rows:[{id}]}=await pool.query('INSERT INTO mitte.konto(mail,name,uid) VALUES ($1,$2,$3) RETURNING id',[mail,name,randomUUID()])
    await pool.query("INSERT INTO mitte.sitzung(kennung,konto,bis) VALUES($1,$2,now()+interval '1 hour')",[kennung,id])
    return {id,name,mail,kennung,generation:0,verwaltung:false}
  }
  return {pool,versand,anmelden,lea:await anmelden('Lea'),nora:await anmelden('Nora')}
}

test('Umfragen trennen Stimmen vom Diskussionsverlauf, auch bei gleichzeitiger Teilnahme',async t=>{
  const {pool,versand,lea,nora}=await umgebung(t)
  const id=randomUUID(),umfrage={optionen:['Berlin','Hamburg'],mehrfach:true,ohneNamen:true,frist:null}
  const frage={id,umfrage,titel:'Wo treffen wir uns?',person:lea.name,projekt:'',grund:'Orte zur Auswahl',zeit:Date.now(),entwurf:'',verlauf:[],beitraege:[]}
  const setzen=(wert,fassung=0)=>speichern(pool,lea,{aenderungen:[{bereich:'fragen',fassung,wert}],bilder:[]},null,versand)
  await setzen(frage)
  const lesen=async()=>(await laden(pool,lea,null,versand)).daten.fragen
  const vorher=await lesen()
  const abstimmen=(profil,auswahl)=>umfrageErgebnis(pool,profil,id,{vorher:[],auswahl})
  await Promise.all([abstimmen(lea,[1,0]),abstimmen(nora,[1])])
  assert.deepEqual(await lesen(),vorher)
  assert.deepEqual(vorher[0].umfrage,umfrage)
  const ergebnis={beendet:false,teilnahmen:2,eigene:[1],ergebnis:[{anzahl:1},{anzahl:2}]}
  assert.deepEqual(await umfrageErgebnis(pool,nora,id),ergebnis)
  await assert.rejects(abstimmen({...nora,kennung:'abgelaufen'},[1]),{status:401})
  await assert.rejects(async()=>abstimmen({...nora,freigabe:'App'},[1]),{status:403})
  const app={...nora,freigabe:randomUUID(),rechte:['mitte.lesen','mitte.umfragen','mitte.schreiben']}
  await assert.rejects(async()=>abstimmen(app,[1]),{status:403})
  await assert.rejects(async()=>umfrageErgebnis(pool,app,id),{status:403})
  await assert.rejects(setzen({...frage,umfrage:{...umfrage,ohneNamen:false}},1),{status:403})
  const alt={...vorher[0],zustimmung:[lea.name]}
  delete alt.umfrage
  await setzen(alt,1)
  assert.deepEqual(await umfrageErgebnis(pool,nora,id),ergebnis)
  assert.deepEqual((await lesen())[0].umfrage,umfrage)

  const offen=randomUUID()
  await setzen({...frage,id:offen,umfrage:{...umfrage,ohneNamen:false}})
  await umfrageErgebnis(pool,nora,offen,{vorher:[],auswahl:[1]})
  await pool.query("UPDATE mitte.konto SET name='Nora Neu' WHERE id=$1",[nora.id])
  assert.deepEqual((await umfrageErgebnis(pool,lea,offen)).ergebnis[1],{anzahl:1,personen:[{konto:nora.id,name:'Nora Neu'}]})
})

const anhang={titel:'Wann treffen wir uns?',optionen:['Dienstag','Mittwoch'],mehrfach:false,ohneNamen:false,frist:null}
const wahl={vorher:[],auswahl:[1]}

test('Nur Beteiligte sehen und beantworten Umfragen in Einzel- und Gruppenchats',async t=>{
  const {pool,versand,anmelden,lea,nora}=await umgebung(t)
  const jonas=await anmelden('Jonas'),eva=await anmelden('Eva')
  for (const an of [nora.name,[nora.name,jonas.name]]) {
    const id=randomUUID()
    const wert={id,von:lea.name,an,zeit:Date.now(),gelesen:[],inhalt:anhang.titel,umfrage:anhang}
    await speichern(pool,lea,{aenderungen:[{bereich:'nachrichten',fassung:0,wert}],bilder:[]},null,versand)
    const aufruf=(profil,stimme)=>umfrageErgebnis(pool,profil,id,stimme,'nachrichten')
    await aufruf(nora,wahl)
    if (Array.isArray(an)) await aufruf(jonas,wahl)
    else await assert.rejects(aufruf(jonas),{status:404})
    await assert.rejects(aufruf(eva),{status:404})
    await assert.rejects(aufruf(eva,wahl),{status:404})
    assert.equal((await laden(pool,eva,null,versand)).daten.nachrichten.length,0)
    const ergebnis=await aufruf(lea)
    assert.equal(ergebnis.teilnahmen,Array.isArray(an)?2:1)
    assert.equal(ergebnis.ergebnis[1].personen[0].name,nora.name)
    const m=(await laden(pool,nora,null,versand)).daten.nachrichten.find(m=>m.id===id)
    assert.deepEqual(m.umfrage,anhang)
    assert.equal(m.stimmen,undefined)
    assert.equal((await pool.query('SELECT inhalt FROM mitte.eintrag WHERE id=$1',[id])).rows[0].inhalt.umfrage,undefined)
  }
})

test('Umfragen an Aufgaben und Kommentaren bleiben unabhängig, auch für frühere App-Versionen',async t=>{
  const {pool,versand,lea,nora}=await umgebung(t)
  const id=randomUUID()
  const eintragen=(wert,fassung)=>speichern(pool,lea,{aenderungen:[{bereich:'aufgaben',fassung,wert}],bilder:[]},null,versand)
  const lesen=async()=>(await laden(pool,lea,null,versand)).daten.aufgaben[0]
  await eintragen({id,titel:'Treffen',nummer:1,inhalt:'',erstelltVon:lea.name,kommentare:[],
    status:'offen',fertig:false,person:'',prioritaet:'normal',projekt:''},0)
  const kommentar={person:lea.name,zeit:Date.now(),inhalt:'Welche Alternative?',umfrage:{...anhang,ohneNamen:true}}
  await eintragen({...await lesen(),umfrage:anhang,kommentare:[kommentar]},1)
  const aufruf=(nr,stimme)=>umfrageErgebnis(pool,nora,id,stimme,'aufgaben',nr)
  await Promise.all([aufruf(0,wahl),aufruf(1,{vorher:[],auswahl:[0]})])
  await assert.rejects(aufruf(2,wahl),{status:404})
  const alt=await lesen()
  alt.kommentare[0].umfrage.ohneNamen=false
  await assert.rejects(eintragen(alt,2),{status:403})
  delete alt.umfrage
  delete alt.kommentare[0].umfrage
  alt.kommentare.push({...kommentar,umfrage:anhang})
  await eintragen(alt,2)
  assert.equal((await aufruf(0)).ergebnis[1].personen[0].name,nora.name)
  assert.deepEqual((await aufruf(1)).ergebnis,[{anzahl:1},{anzahl:0}])
  assert.equal((await aufruf(2)).teilnahmen,0)
  assert.deepEqual((await lesen()).kommentare.map(k=>k.umfrage.ohneNamen),[true,false])
})
