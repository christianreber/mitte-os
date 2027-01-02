import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { validate } from '../apps/staging/rules.mjs'

test('Replying and closing preserve existing votes even with an older interface',()=>{
  const profile={name:'Kim'}
  const question={id:randomUUID(),titel:'Was fehlt?',person:'Kim',grund:'',projekt:'',zeit:1,entwurf:'',verlauf:[],beitraege:[]}
  const reply={person:'Kim',inhalt:'Ein Beispiel.',zeit:2,anzahl:0,zustimmung:[]}
  for (const agreement of [[],['Kai']]) {
    const old={...question,zustimmung: agreement}
    const fresh=validate('fragen',{...question,beitraege:[reply]},old,{teams:[]},profile)
    assert.deepEqual(fresh.zustimmung,agreement)
    const to={...fresh,verlauf:[{person:'Kim',zeit:3,abgeschlossen:true}]}
    assert.deepEqual(validate('fragen',to,fresh,{teams:[]},profile).zustimmung,agreement)
    assert.throws(()=>validate('fragen',{...to,zustimmung:['Lea']},fresh,{teams:[]},profile),{status:403})
  }
})

test('Votes against follow the same rules and are preserved with an older interface',()=>{
  const kim={name:'Kim'}, lea={name:'Lea'}, base={teams:[]}
  const reply={person:'Kai',inhalt:'Ein Beispiel.',zeit:2,anzahl:0,zustimmung:['Lea']}
  const question={id:randomUUID(),titel:'Was fehlt?',person:'Kai',grund:'',projekt:'',zeit:2,entwurf:'',verlauf:[],beitraege:[reply]}
  const check=(value,old,profile)=>validate('fragen',value,old,base,profile)
  const withParts=(f,votes,post={})=>({...f,...votes,beitraege:[{...f.beitraege[0],...post},...f.beitraege.slice(1)]})
  assert.throws(()=>check({...question,id:randomUUID(),person:'Kim',beitraege:[],ablehnung:['Kim']},undefined,kim),{status:403})
  assert.throws(()=>check(withParts(question,{ablehnung:['Lea']}),question,kim),{status:403})
  assert.throws(()=>check(withParts(question,{},{ablehnung:['Kim','Kim']}),question,kim),{status:403})
  // Nobody votes for and against at the same time.
  assert.throws(()=>check(withParts(question,{},{ablehnung:['Lea']}),question,lea),{status:403})
  let state=check(withParts(question,{ablehnung:['Kim']},{ablehnung:['Kim']}),question,kim)
  // The change of direction arrives in a single save.
  state=check(withParts(state,{},{zustimmung:[],ablehnung:['Kim','Lea']}),state,lea)
  assert.deepEqual(state.beitraege[0].ablehnung,['Kim','Lea'])
  // An older interface replies, corrects and closes without sending the lists.
  const without=f=>{
    const {ablehnung: rejection,...remainder}=f
    return {...remainder,beitraege:f.beitraege.map(({ablehnung: rejection,...b})=>b)}
  }
  const fresh={person:'Kim',inhalt:'Noch eins.',zeit:3,anzahl:0,zustimmung:[]}
  const like=check(withParts(without(state),{zustimmung:['Kim']},{zustimmung:['Kim']}),state,kim)
  assert.deepEqual(like.ablehnung,[])
  assert.deepEqual(like.beitraege[0].ablehnung,['Lea'])
  state=check({...without(state),zeit:3,beitraege:[...without(state).beitraege,fresh]},state,kim)
  assert.deepEqual([state.ablehnung,state.beitraege[0].ablehnung,state.beitraege[1].ablehnung],[['Kim'],['Kim','Lea'],undefined])
  assert.throws(()=>check({...state,zeit:4,beitraege:[...state.beitraege,{...fresh,zeit:4,ablehnung:['Kim']}]},state,kim),{status:403})
  const to={...without(state),verlauf:[{person:'Kai',zeit:5,abgeschlossen:true}]}
  state=check(to,state,{name:'Kai'})
  assert.deepEqual(state.beitraege[0].ablehnung,['Kim','Lea'])
  assert.throws(()=>check(withParts(state,{ablehnung:[]}),state,kim),{status:403})
})
