// Used only by --workshop. Project membership does not grant any MITTE roles.
// Commands run on the same serial queue as other project preview changes.
import {createHash} from 'node:crypto'
import {z} from 'zod'
import {assertThat} from '../apps/staging/rules.mjs'
import {decisionOf} from '../apps/expo/src/domain/discussions.ts'
import {mayOrganize} from '../apps/expo/src/domain/projects.ts'
import {isDone,newTask,taskLabel} from '../apps/expo/src/domain/tasks.ts'
import {agents,canPush,canSelect,connections,isCurrent,testCases} from '../apps/expo/src/domain/workshop.ts'
import {simulate} from './simulated-agent.mjs'

const id=z.uuid()
const title=z.string().trim().min(1).max(60)
const text=z.string().trim().min(1).max(1000)
const command=z.discriminatedUnion('kind',[
  z.strictObject({kind:z.literal('derive'),question:id,decision:z.number().int(),id,title:z.string().trim().min(1).max(160)}),
  z.strictObject({kind:z.literal('attach'),task:id,project:id,title:title.optional()}),
  z.strictObject({kind:z.literal('participate'),project:id,join:z.boolean()}),
  z.strictObject({kind:z.literal('run'),task:id,id,source:z.string().length(64),agent:z.enum(agents),
    connection:z.enum(connections),title,prompt:text,parent:id.optional(),variant:z.boolean(),layout:z.enum(['compact','detail'])}),
  z.strictObject({kind:z.literal('share'),task:id,proposal:id,title:title.optional()}),
  z.strictObject({kind:z.literal('review'),task:id,proposal:id,text,verdict:z.enum(['pass','revise']).optional(),testCase:z.enum(testCases).optional()}),
  z.strictObject({kind:z.literal('push'),task:id,proposal:id,reason:text})
])

function sourceOf(task,data,base) {
  const origin=data.fragen.find(q=>q.id===task.frage)
  const fields=[base,task.id,task.projekt,task.titel,task.inhalt,origin?.verlauf.at(-1)]
  return createHash('sha256').update(JSON.stringify(fields)).digest('hex')
}

export function workshopPreview(base,run=simulate) {
  const members=new Map(), work=new Map(), receipts=new Map(), preferences=new Map()
  function view({daten:data,profil:profile}) {
    const tasks={}
    for (const task of data.aufgaben) {
      if (!members.get(task.projekt)?.has(profile.id)) continue
      const record=work.get(task.id)
      tasks[task.id]={
        source:sourceOf(task,data,base),push:record?.push,
        proposals:(record?.proposals??[]).filter(p=>p.project===task.projekt && (p.shared || p.author===profile.id))
      }
      if (!tasks[task.id].proposals.some(p=>p.id===record?.push?.proposal)) delete tasks[task.id].push
    }
    return {base,tasks,preference:preferences.get(profile.id),members:Object.fromEntries([...members].map(([key,ids])=>[key,[...ids]]))}
  }

  async function apply(cmd,state,save) {
    const {daten:data,profil:profile,fassungen:versions}=state
    const author=profile.id
    if (cmd.kind==='derive') {
      const question=data.fragen.find(q=>q.id===cmd.question)
      assertThat(question && !question.projekt && !question.vorstellung,404)
      assertThat(profile.verwaltung,403)
      const decision=decisionOf(question)
      assertThat(decision?.zeit===cmd.decision && !data.aufgaben.some(t=>t.frage===question.id),409)
      const task=newTask({id:cmd.id,nummer:1,titel:cmd.title,inhalt:decision.ergebnis,
        person:'',erstelltVon:profile.name,projekt:'',frage:question.id})
      return save([{bereich:'aufgaben',wert:task,fassung:0}])
    }
    const project=data.projekte.find(p=>p.id===cmd.project)
    if (cmd.kind==='participate') {
      assertThat(project,404)
      const people=members.get(project.id)??new Set()
      if (cmd.join) people.add(author)
      else people.delete(author)
      members.set(project.id,people)
      return
    }
    const task=data.aufgaben.find(t=>t.id===cmd.task)
    assertThat(task,404)
    assertThat(!isDone(task),409)
    if (cmd.kind==='attach') {
      assertThat(canSelect(task,profile),403)
      assertThat(!task.projekt,409)
      const changes=[]
      if (cmd.title) {
        assertThat(!project,409)
        const value={id:cmd.project,titel:cmd.title,ziel:task.titel,person:profile.name,team:'',phase:4,
          ...(task.frage && {frage:task.frage})}
        changes.push({bereich:'projekte',wert:value,fassung:0})
      } else assertThat(project && mayOrganize(project,data,profile),403)
      changes.push({bereich:'aufgaben',wert:{...task,projekt:cmd.project},fassung:versions['aufgaben/'+task.id]})
      return save(changes)
    }

    assertThat(task.projekt && members.get(task.projekt)?.has(author),403)
    const source=sourceOf(task,data,base)
    const record=work.get(task.id)??{proposals:[]}
    const current=view(state).tasks[task.id]
    const find=key=>current.proposals.find(p=>p.id===key)
    if (cmd.kind==='run') {
      assertThat(!current.push && cmd.source===source && !record.proposals.some(p=>p.id===cmd.id),409)
      const parent=find(cmd.parent)
      if (cmd.parent) {
        assertThat(parent?.shared,403)
        if (!cmd.variant) {
          assertThat(parent.author===author,403)
          assertThat(isCurrent(current,parent),409)
        }
      }
      const previous=!cmd.variant && parent
      const output=await run({task,command:cmd,parent})
      // Never retain the prompt or the person's connection choice in shared state.
      record.proposals.push({id:cmd.id,author,agent:cmd.agent,project:task.projekt,source,
        branch:previous?previous.branch:cmd.id,version:previous?previous.version+1:1,
        title:cmd.title,parent:parent?.id,output,notes:[],shared:false})
      preferences.set(author,{agent:cmd.agent,connection:cmd.connection})
      work.set(task.id,record)
      return
    }
    const item=find(cmd.proposal)
    assertThat(item,403)
    if (cmd.kind==='share') {
      assertThat(item.author===author,403)
      assertThat(!current.push && isCurrent(current,item) &&
        !current.proposals.some(p=>p.shared && p.id!==item.id && p.branch===item.branch && p.version===item.version),409)
      assertThat(!item.shared,409)
      if (cmd.title) {
        assertThat(item.version===1,409)
        item.title=cmd.title
      }
      item.shared=true
      return
    }
    assertThat(item.shared,403)
    if (cmd.kind==='review') {
      assertThat(!!cmd.verdict===!!cmd.testCase)
      if (cmd.verdict) {
        assertThat(!current.push && isCurrent(current,item),409)
        assertThat(cmd.testCase!=='toggle' || item.output.example==='profile')
      }
      item.notes.push({author,text:cmd.text,verdict:cmd.verdict,testCase:cmd.testCase})
      return
    }
    assertThat(canSelect(task,profile),403)
    assertThat(canPush(current,item),409)
    record.push={proposal:item.id,author,reason:cmd.reason,target:'probe/'+taskLabel(task).toLowerCase()+'-'+item.id.slice(0,8)}
  }

  return {view,async change(input,api) {
    const parsed=z.strictObject({kind:z.literal('workshop'),request:id,command}).safeParse(input)
    assertThat(parsed.success)
    const {request,command:cmd}=parsed.data
    const state=await api.read()
    const key=state.profil.id+'/'+request
    const fingerprint=createHash('sha256').update(JSON.stringify(cmd)).digest('hex')
    if (receipts.has(key)) {
      assertThat(receipts.get(key)===fingerprint,409)
      return
    }
    await apply(cmd,state,api.save)
    receipts.set(key,fingerprint)
    await api.notify()
  }}
}
