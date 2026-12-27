import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {pruefumgebung} from './pruefumgebung.mjs'
import {laden,speichern} from '../apps/staging/daten.mjs'
import {pruefungenErinnern,beschlussvorlagenLesen,vorschlagSpeichern} from '../apps/staging/beschlussvorlagen.mjs'

async function umgebung(t) {
  const {pool,versand}=await pruefumgebung(t)
  async function anmelden(name,verwaltung=false) {
    const mail=name.toLowerCase()+'@example.org',kennung=randomUUID()
    const {rows:[{id}]}=await pool.query('INSERT INTO mitte.konto(mail,name,uid,verwaltung) VALUES ($1,$2,$3,$4) RETURNING id',[mail,name,randomUUID(),verwaltung])
    await pool.query("INSERT INTO mitte.sitzung(kennung,konto,bis) VALUES($1,$2,now()+interval '1 hour')",[kennung,id])
    return {id,name,mail,kennung,generation:0,verwaltung}
  }
  const lea=await anmelden('Lea'),nora=await anmelden('Nora'),eva=await anmelden('Eva',true)
  const id=randomUUID(), lesen=async(p=lea)=>(await laden(pool,p,null,versand)).daten.fragen.find(f=>f.id===id)
  const setzen=(p,wert,fassung=0)=>speichern(pool,p,{aenderungen:[{bereich:'fragen',fassung,wert}],bilder:[]},null,versand)
  await setzen(lea,{id,titel:'Wann treffen wir uns?',person:lea.name,projekt:'',grund:'',zeit:Date.now(),entwurf:'',verlauf:[],beitraege:[]})
  return {pool,versand,lea,nora,eva,id,lesen,setzen,tun:(p,befehl)=>vorschlagSpeichern(pool,p,id,befehl)}
}
const fassung=(bisher=0)=>({aktion:'fassung',ziel:'Mehr Beteiligung',aenderung:'Montags treffen',ergebnis:'20 Personen',alternativen:'',quellen:[],bisher,
  grund:bisher?'Ergänzt':'',eingearbeitet:[]})
const entscheidung=()=>({person:'Eva',zeit:Date.now(),ergebnis:'Montags',grund:'Mehrheit'})

test('Gleichzeitige Stimmen gehen nicht verloren und die Diskussion bleibt bis zum Ende offen',async t=>{
  const {pool,lea,nora,eva,id,lesen,setzen,tun}=await umgebung(t)
  await tun(nora,fassung())
  const kreis=[lea.id,nora.id,eva.id]
  await tun(nora,{aktion:'abstimmung',fassung:1,kreis,frist:Date.now()+60000,mehrheit:'einfach',beteiligung:50,ohneNamen:false})
  const stimme=wahl=>({aktion:'stimme',abstimmung:1,wahl,vorher:null})
  await Promise.all([tun(lea,stimme('ja')),tun(nora,stimme('ja')),tun(eva,stimme('nein'))])
  await assert.rejects(tun(lea,stimme('nein')),{status:409})
  await assert.rejects(tun({...lea,kennung:'abgelaufen'},stimme('ja')),{status:401})
  await assert.rejects(tun({...lea,freigabe:randomUUID(),rechte:['mitte.lesen','mitte.schreiben']},stimme('ja')),{status:403})
  assert.equal((await beschlussvorlagenLesen(pool,lea))[0].abstimmungen[0].abgegeben,3)
  const f=await lesen()
  await assert.rejects(setzen(eva,{...f,verlauf:[entscheidung()]},1),{status:422})
  await setzen(lea,{...f,beitraege:[{person:'Lea',inhalt:'Weiter diskutieren geht',zeit:Date.now(),anzahl:0,zustimmung:[]}],zeit:Date.now()},1)
  await pool.query("UPDATE mitte.beschlussvorlage SET inhalt=jsonb_set(inhalt,'{abstimmungen,0,frist}','1000')")
  await pool.query("UPDATE mitte.konto SET name='Nora Neu' WHERE id=$1",[nora.id])
  const [v]=await beschlussvorlagenLesen(pool,lea)
  assert.deepEqual(v.abstimmungen[0].ergebnis,{ja:2,nein:1,enthaltung:0,ausgang:'angenommen'})
  assert.ok(v.abstimmungen[0].stimmen.some(s=>s.name==='Nora Neu'))
  assert.equal(v.fassungen[0].person.name,'Nora Neu')
  await setzen(eva,{...await lesen(eva),verlauf:[entscheidung()]},2)
  await assert.rejects(tun(nora,fassung(1)),{status:409})
  await assert.rejects(vorschlagSpeichern(pool,lea,randomUUID(),fassung()),{status:404})
  await assert.rejects(async()=>vorschlagSpeichern(pool,lea,'falsch',fassung()),{status:404})
  const {rows}=await pool.query("SELECT aktion FROM mitte.protokoll WHERE ziel=$1 AND aktion LIKE 'Vorschlag%' ORDER BY id",[id])
  assert.deepEqual(rows.map(r=>r.aktion),['Vorschlag: fassung','Vorschlag: abstimmung'])
})

test('Eine fällige Überprüfung erinnert die zuständige Person einmal',async t=>{
  const {pool,versand,lea,nora,eva,id,lesen,setzen,tun}=await umgebung(t)
  await setzen(eva,{...await lesen(eva),verlauf:[entscheidung()]},1)
  await tun(eva,{aktion:'pruefung',bisher:0,verantwortlich:nora.id,erwartet:'20 Personen',termin:Date.now()+60000})
  assert.equal(await pruefungenErinnern(pool,versand),0)
  const spaeter=Date.now()+120000
  const laeufe=await Promise.all([1,2,3].map(()=>pruefungenErinnern(pool,versand,spaeter)))
  assert.equal(laeufe.reduce((a,b)=>a+b),1)
  assert.equal(await pruefungenErinnern(pool,versand,spaeter),0)
  const {rows}=await pool.query("SELECT konto,ziel FROM mitte.hinweis WHERE art='pruefung'")
  assert.deepEqual(rows,[{konto:nora.id,ziel:'entscheidung/'+id}])
  const {profil}=await laden(pool,nora,null,versand)
  assert.equal(profil.hinweise.find(h=>h.art==='pruefung').betreff,'Eine Entscheidung ist zu überprüfen')
  await assert.rejects(tun(lea,{aktion:'bericht',pruefung:1,wirkung:'x',bewertung:'erreicht',neubewertung:false}),{status:403})
  const v=await tun(nora,{aktion:'bericht',pruefung:1,wirkung:'Zehn kamen',bewertung:'verfehlt',neubewertung:true})
  assert.equal(v.pruefungen[0].bericht.neubewertung,true)
})
