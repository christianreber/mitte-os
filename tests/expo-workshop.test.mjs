import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {test} from 'node:test'
import {projectPreview} from './project-preview.mjs'
import {workshopPreview} from './workshop-preview.mjs'

const project=randomUUID(), task=randomUUID()
const kim={name:'Kim',id:1,verwaltung:true}
const max={name:'Max',id:2,verwaltung:false}
const join={kind:'participate',project,join:true}

function fixture() {
  const preview=projectPreview(workshopPreview('abc123'))
  const taskData={id:task,projekt:project,titel:'Profil anzeigen',inhalt:'Bild und Name',nummer:16,
    erstelltVon:kim.name,person:'',status:'offen',fertig:false}
  const data={projekte:[{id:project}],aufgaben:[taskData],teams:[],fragen:[]}
  const state=profil=>({daten:data,profil,fassungen:{['aufgaben/'+task]:1}})
  const command=(person,command,request=randomUUID(),save=assert.fail)=>preview.change({kind:'workshop',command,request},{
    read:()=>state(person),notify:()=>{},save
  })
  const inspect=person=>preview.view(state(person)).workshop
  const get=person=>inspect(person).tasks[task]
  const draft=(person,extra={})=>({kind:'run',task,id:randomUUID(),source:get(person).source,agent:'Codex',connection:'key',
    prompt:'Ein privater Arbeitsauftrag',title:'Vorschlag',layout:'compact',variant:true,...extra})
  return {command,inspect,draft,get,taskData,data}
}

test('Workshop is opt-in. Non-members and other accounts cannot see or share private drafts',async()=>{
  await assert.rejects(projectPreview().change({kind:'workshop',request:randomUUID(),command:join},{}),{status:400})
  const {command,get,draft,inspect}=fixture()
  await command(kim,join)
  const run=draft(kim)
  const share={kind:'share',task,proposal:run.id}
  await assert.rejects(command(max,run),{status:403})
  await assert.rejects(command(kim,{...run,apiKey:'not accepted'}),{status:400})
  const request=randomUUID()
  await Promise.all([command(kim,run,request),command(kim,run,request)])
  await assert.rejects(command(kim,{...run,title:'Changed'},request),{status:409})
  assert.equal(get(kim).proposals.length,1)
  assert.equal(get(max),undefined)
  await command(max,join)
  assert.equal(get(max).proposals.length,0)
  await assert.rejects(command(max,share),{status:403})
  await command(kim,{...share,title:'Kurzprofil'})
  assert.equal(get(max).proposals[0].title,'Kurzprofil')
  await assert.rejects(command(kim,{...share,title:'New name'}),{status:409})
  assert.equal(get(max).proposals.length,1)
  assert.equal(inspect(max).preference,undefined)
  assert.equal(inspect(kim).preference.connection,'key')
  assert.ok(!JSON.stringify(inspect(max)).includes(run.prompt))
  await command(max,{...join,join:false})
  assert.equal(get(max),undefined)
  await assert.rejects(command(max,{kind:'review',task,proposal:run.id,text:'Nicht mehr dabei'}),{status:403})
})

test('Independent variants keep their origin; competing revisions cannot overwrite each other',async()=>{
  const {command,get,draft}=fixture()
  await command(kim,join)
  await command(max,join)
  const first=draft(kim)
  await command(kim,first)
  await command(kim,{kind:'share',task,proposal:first.id})
  const change={parent:first.id,variant:false}
  await assert.rejects(command(max,draft(max,change)),{status:403})
  const alternative=draft(max,{parent:first.id})
  await command(max,alternative)
  await command(max,{kind:'share',task,proposal:alternative.id})
  const versions=[draft(kim,change),draft(kim,change)]
  for (const run of versions) await command(kim,run)
  const result=await Promise.allSettled(versions.map(p=>command(kim,{kind:'share',task,proposal:p.id})))
  assert.deepEqual(result.map(r=>r.status),['fulfilled','rejected'])
  assert.equal(result[1].reason.status,409)
  const visible=get(max).proposals
  assert.deepEqual(visible.map(p=>p.version),[1,1,2])
  assert.equal(visible[1].parent,first.id)
  assert.equal(visible[1].branch,alternative.id)
  assert.equal(visible[2].branch,first.id)
})

test('A push requires current input, a test and an authorized human. It never completes the task',async()=>{
  const {command,get,draft,taskData}=fixture()
  await command(kim,join)
  await command(max,join)
  const run=draft(max)
  const target={task,proposal:run.id}
  const push={kind:'push',...target,reason:'Klar lesbar'}
  const review={kind:'review',...target,text:'OK',verdict:'pass'}
  await command(max,run)
  await command(max,{kind:'share',...target})
  await assert.rejects(command(kim,push),{status:409})
  await assert.rejects(command(max,review),{status:400})
  await command(max,{...review,testCase:'missing'})
  await assert.rejects(command(max,push),{status:403})
  taskData.inhalt='Anderes Ziel'
  await assert.rejects(command(kim,push),{status:409})
  taskData.inhalt='Bild und Name'
  await command(kim,push)
  assert.equal(get(max).push.proposal,run.id)
  assert.equal(taskData.status,'offen')
  await assert.rejects(command(kim,push),{status:409})
})

test('Decision and project commands use the original decision and one atomic write for the link',async()=>{
  const {command,taskData,data}=fixture()
  const question=randomUUID()
  data.fragen.push({id:question,projekt:'',verlauf:[]})
  const derive={kind:'derive',question,decision:12,id:randomUUID(),title:'Ziel'}
  await assert.rejects(command(kim,derive),{status:409})
  data.fragen[0].verlauf.push({ergebnis:'Beschluss',zeit:12})
  await assert.rejects(command(max,derive),{status:403})
  await command(kim,derive,randomUUID(),([change])=>{
    assert.equal(change.wert.frage,question)
    assert.equal(change.wert.inhalt,'Beschluss')
    assert.equal(change.wert.projekt,'')
  })
  taskData.projekt=''
  const attach={kind:'attach',task,project:randomUUID(),title:'Neues Projekt'}
  await assert.rejects(command(max,attach),{status:403})
  await command(kim,attach,randomUUID(),changes=>{
    assert.deepEqual(changes.map(c=>c.bereich),['projekte','aufgaben'])
    assert.equal(changes[0].wert.id,changes[1].wert.projekt)
    assert.equal(changes[1].fassung,1)
  })
})
