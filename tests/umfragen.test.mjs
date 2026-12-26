import test from 'node:test'
import assert from 'node:assert/strict'
import {auswerten,umfragePruefen} from '../apps/api/umfragen.mjs'

const umfrage={optionen:['Ja','Nein'],mehrfach:false,ohneNamen:true,frist:null}
const profil={name:'Nora',id:1}
const frage={person:profil.name,umfrage}

test('Nur Mitglieder können eine Umfrage an eine neue Diskussion hängen',()=>{
  umfragePruefen({...frage},null,profil)
  for (const optionen of [['Ja'],['Ja',' '],[' Ja  bitte','JA BITTE'],['ä','a\u0308'],['a'.repeat(101),'b'],Array.from({length:11},(_,i)=>String(i))]) {
    assert.throws(()=>umfragePruefen({...frage,umfrage:{...umfrage,optionen}},null,profil),{status:400})
  }
  for (const felder of [{frist:1},{stimmen:{}}]) {
    assert.throws(()=>umfragePruefen({...frage,umfrage:{...umfrage,...felder}},null,profil),{status:400})
  }
  assert.throws(()=>umfragePruefen({...frage,vorstellung:true},null,profil),{status:400})
  assert.throws(()=>umfragePruefen({...frage},null,{...profil,freigabe:'App'}),{status:403})
  assert.throws(()=>umfragePruefen({...frage},{person:profil.name},profil),{status:403})
  assert.throws(()=>umfragePruefen({...frage,umfrage:{...umfrage,ohneNamen:false}},frage,profil),{status:403})
})

test('Eine Stimme pro Konto, auch bei Wiederholungen und veralteten Fenstern',()=>{
  const stimmen={}
  const abgeben=befehl=>auswerten(umfrage,[],stimmen,1,{vorher:[],...befehl})
  for (const auswahl of [[0,1],[1,1],[2],[-1],['0']]) assert.throws(()=>abgeben({auswahl}),{status:400})
  assert.throws(()=>abgeben({auswahl:[0],konto:2}),{status:400})
  assert.equal(abgeben({auswahl:[0]}).teilnahmen,1)
  assert.equal(abgeben({auswahl:[0]}).ergebnis[0].anzahl,1)
  assert.throws(()=>abgeben({auswahl:[1]}),{status:409})
  assert.deepEqual(abgeben({auswahl:[1],vorher:[0]}).ergebnis,[{anzahl:0},{anzahl:1}])
  assert.equal(abgeben({auswahl:[],vorher:[1]}).teilnahmen,0)
})

test('Mit Fristablauf oder Abschluss bleibt das Ergebnis lesbar und die Auswahl gesperrt',()=>{
  for (const [verlauf,jetzt] of [[[],10],[[{abgeschlossen:true}],9],[[{ergebnis:'Erledigt'}],9]]) {
    const lesen=befehl=>auswerten({...umfrage,frist:10},verlauf,{2:[0]},1,befehl,null,jetzt)
    assert.deepEqual(lesen(),{beendet:true,teilnahmen:1,eigene:[],ergebnis:[{anzahl:1},{anzahl:0}]})
    assert.throws(()=>lesen({vorher:[],auswahl:[0]}),{status:409})
  }
})
