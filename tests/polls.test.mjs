import test from 'node:test'
import assert from 'node:assert/strict'
import {evaluate,checkPoll,pollPlace} from '../apps/api/polls.mjs'

const poll={optionen:['Ja','Nein'],mehrfach:false,ohneNamen:true,frist:null}
const profile={name:'Nora',id:1}
const question={person:profile.name,umfrage: poll}

test('Only members can attach a poll to a new discussion',()=>{
  checkPoll({...question},null,profile)
  for (const options of [['Ja'],['Ja',' '],[' Ja  bitte','JA BITTE'],['ä','a\u0308'],['a'.repeat(101),'b'],Array.from({length:11},(_,i)=>String(i))]) {
    assert.throws(()=>checkPoll({...question,umfrage:{...poll,optionen: options}},null,profile),{status:400})
  }
  for (const fields of [{frist:1},{stimmen:{}}]) {
    assert.throws(()=>checkPoll({...question,umfrage:{...poll,...fields}},null,profile),{status:400})
  }
  assert.throws(()=>checkPoll({...question,vorstellung:true},null,profile),{status:400})
  assert.throws(()=>checkPoll({...question},null,{...profile,freigabe:'App'}),{status:403})
  assert.throws(()=>checkPoll({...question},{person:profile.name},profile),{status:403})
  assert.throws(()=>checkPoll({...question,umfrage:{...poll,ohneNamen:false}},question,profile),{status:403})
})

test('One vote per account, even with retries and stale windows',()=>{
  const votes={}
  const submit=command=>evaluate(poll,[],votes,1,{vorher:[],...command})
  for (const selection of [[0,1],[1,1],[2],[-1],['0']]) assert.throws(()=>submit({auswahl: selection}),{status:400})
  assert.throws(()=>submit({auswahl:[0],konto:2}),{status:400})
  assert.equal(submit({auswahl:[0]}).teilnahmen,1)
  assert.equal(submit({auswahl:[0]}).ergebnis[0].anzahl,1)
  assert.throws(()=>submit({auswahl:[1]}),{status:409})
  assert.deepEqual(submit({auswahl:[1],vorher:[0]}).ergebnis,[{anzahl:0},{anzahl:1}])
  assert.equal(submit({auswahl:[],vorher:[1]}).teilnahmen,0)
})

test('After the deadline or closing, the result stays readable and the selection locked',()=>{
  for (const [history,now] of [[[],10],[[{abgeschlossen:true}],9],[[{ergebnis:'Erledigt'}],9]]) {
    const read=command=>evaluate({...poll,frist:10},history,{2:[0]},1,command,null,now)
    assert.deepEqual(read(),{beendet:true,teilnahmen:1,eigene:[],ergebnis:[{anzahl:1},{anzahl:0}]})
    assert.throws(()=>read({vorher:[],auswahl:[0]}),{status:409})
  }
})

test('For every target there is one unambiguous way to access the votes',()=>{
  for (const [route,area,nr] of [['id','fragen',0],['fragen/id/2','fragen',2],['aufgaben/id','aufgaben',0],
    ['aufgaben/id/1','aufgaben',1],['nachrichten/id','nachrichten',0]]) {
    assert.deepEqual(pollPlace('/api/umfragen/'+route),{bereich: area,id:'id',nr,schluessel:route})
  }
  for (const route of ['fragen/id','id/1','fragen/id/0','aufgaben/id/01','nachrichten/id/1','wissen/id']) {
    assert.equal(pollPlace('/api/umfragen/'+route),undefined)
  }
})

test('Polls in replies need their own question and are not allowed in introductions',()=>{
  const reply={person:profile.name,umfrage:{...poll,titel:'Wann?'}}
  const fresh={person:'Eine andere Person',beitraege:[reply]}
  checkPoll(fresh,{beitraege:[]},profile)
  assert.throws(()=>checkPoll({...fresh,vorstellung:true},{beitraege:[]},profile),{status:400})
  assert.throws(()=>checkPoll(fresh,{beitraege:[{person:profile.name}]},profile),{status:403})
  assert.throws(()=>checkPoll(fresh,{beitraege:[]},{...profile,freigabe:'App'}),{status:403})
  assert.throws(()=>checkPoll({...fresh,beitraege:[question]},{beitraege:[]},profile),{status:400})
})
