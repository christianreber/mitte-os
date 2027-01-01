import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {projectPreview} from './project-preview.mjs'

const team=randomUUID(), project=randomUUID(), section=randomUUID()
const member={name:'Kim',id:1}, guest={name:'Max',id:2}
function fixture() {
  const preview=projectPreview()
  const data={
    teams:[{id:team,mitglieder:[member.name]}],
    konten:[member,guest].map(p=>({konto:p.id,name:p.name,status:'aktiv'})),
    projekte:[{id:project,team}],fragen:[]
  }
  const state=profil=>({daten:data,profil})
  const change=(person,command)=>preview.change(command,{
    read:()=>state(person),notify:()=>{},save:([change])=>data.fragen.push(change.wert)
  })
  return {change,data,view:person=>preview.view(state(person))}
}

test('Team posts stay within their original audience and current membership, even on retry',async()=>{
  const {change,data,view}=fixture()
  const command={kind:'post',team,id:randomUUID(),text:'Hallo @EVE'}
  await assert.rejects(change(guest,command),{status:403})
  await Promise.all([change(member,command),change(member,command)])
  assert.equal(view(member).rooms[team].length,1)
  assert.equal(view(member).rooms[team][0].inhalt,command.text)
  assert.equal(view(guest).rooms[team],undefined)
  data.teams[0].mitglieder=[guest.name]
  assert.deepEqual(view(guest).rooms[team],[])
  assert.equal(view(member).rooms[team],undefined)
})

test('Project commands reject invalid destinations, incomplete writes and unauthorized moves',async()=>{
  const {change,data,view}=fixture()
  const group={kind:'section',project,id:section,name:'Planung'}
  await assert.rejects(change(guest,group),{status:403})
  await change(member,group)
  const thread={kind:'create',project,id:randomUUID(),section,name:'Programm'}
  await Promise.all([change(member,thread),change(member,thread)])
  assert.equal(data.fragen.length,1)
  const chat={...thread,id:randomUUID(),section:undefined,parent:thread.id,name:'Einladung'}
  await change(member,chat)
  await assert.rejects(change(member,{...chat,id:randomUUID(),parent:chat.id}),{status:409})
  await assert.rejects(change(member,{kind:'invite',project,id:chat.id,accounts:[44]}),{status:400})
  const move={kind:'chat',project,id:chat.id,target:randomUUID()}
  await assert.rejects(change(guest,move),{status:403})
  await assert.rejects(change(member,move),{status:409})
  assert.deepEqual(view(member).plans[project].groups[0].threads,[{id:thread.id,children:[chat.id]}])
  assert.equal(data.fragen.length,2)
})
