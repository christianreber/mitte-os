import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {pruefumgebung} from './pruefumgebung.mjs'
import {laden,speichern,umfrageErgebnis} from '../apps/staging/daten.mjs'

test('Umfragen trennen Stimmen vom Diskussionsverlauf, auch bei gleichzeitiger Teilnahme',async t=>{
  const {pool,versand}=await pruefumgebung(t)
  async function anmelden(name) {
    const mail=name+'@example.org',kennung=randomUUID()
    const {rows:[{id}]}=await pool.query('INSERT INTO mitte.konto(mail,name,uid) VALUES ($1,$2,$3) RETURNING id',[mail,name,randomUUID()])
    await pool.query("INSERT INTO mitte.sitzung(kennung,konto,bis) VALUES($1,$2,now()+interval '1 hour')",[kennung,id])
    return {id,name,mail,kennung,generation:0,verwaltung:false}
  }
  const lea=await anmelden('Lea'),nora=await anmelden('Nora')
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
  assert.deepEqual((await umfrageErgebnis(pool,lea,offen)).ergebnis[1],{anzahl:1,namen:['Nora Neu']})
})
