// The isolated collaboration fixture owns layout and team posts. Never mounted by the live service.
import {z} from 'zod'
import {assertThat} from '../apps/staging/rules.mjs'
import {isClosed} from '../apps/expo/src/domain/discussions.ts'
import {mayOrganize,position,projectPlan,unfiled,updatePlan} from '../apps/expo/src/domain/projects.ts'

const id=z.uuid()
const title=z.string().trim().min(1).max(60)
const target=z.union([id,z.literal(unfiled)])
const action=z.discriminatedUnion('kind',[
  z.strictObject({kind:z.literal('section'),project:id,id,name:title}),
  z.strictObject({kind:z.literal('thread'),project:id,id,target,before:id.optional()}),
  z.strictObject({kind:z.literal('chat'),project:id,id,target:id,before:id.optional()}),
  z.strictObject({kind:z.literal('invite'),project:id,id,accounts:z.array(z.number().int().positive()).min(1).max(100)}),
  z.strictObject({kind:z.literal('create'),project:id,id,name:title,section:target.optional(),parent:id.optional()}),
  z.strictObject({kind:z.literal('post'),team:id,id,text:z.string().trim().min(1).max(4000)}),
  z.strictObject({kind:z.literal('meeting'),team:id,id,name:title,time:z.number().int(),place:z.string().trim().min(1).max(160)})
])

export function projectPreview(workshop) {
  const plans={}, rooms={}, events={}
  let queue=Promise.resolve()
  function view({daten:data,profil:profile}) {
    const visible={rooms:{},events:{},plans}
    for (const team of data.teams) {
      if (!team.mitglieder.includes(profile.name)) continue
      visible.rooms[team.id]=(rooms[team.id]??[]).filter(post=>post.audience.includes(profile.id))
        .map(({audience,...post})=>post)
      visible.events[team.id]=(events[team.id]??[]).filter(event=>event.kreis.includes(profile.id)).map(event=>event.id)
    }
    if (workshop) visible.workshop=workshop.view({daten:data,profil:profile})
    return visible
  }
  async function apply(input,api) {
    if (workshop && input?.kind==='workshop') return workshop.change(input,api)
    const {read,save,schedule,notify}=api
    const parsed=action.safeParse(input)
    assertThat(parsed.success)
    const cmd=parsed.data
    const {daten:data,profil:profile}=await read()
    if ('team' in cmd) {
      const team=data.teams.find(t=>t.id===cmd.team)
      assertThat(team?.mitglieder.includes(profile.name),403)
      const audience=data.konten.filter(k=>k.status==='aktiv' && team.mitglieder.includes(k.name)).map(k=>k.konto)
      if (cmd.kind==='post') {
        const posts=rooms[team.id]??=[]
        if (posts.some(p=>p.id===cmd.id)) return
        posts.push({id:cmd.id,person:profile.name,inhalt:cmd.text,zeit:Date.now(),audience})
      } else {
        const meetings=events[team.id]??=[]
        if (meetings.some(t=>t.id===cmd.id)) return
        const event=await schedule({vorgang:cmd.id,titel:cmd.name,fest:true,dauer:45,zeiten:[cmd.time],
          gaeste:audience.filter(k=>k!==profile.id),ort:{art:/^https?:/i.test(cmd.place)?'link':'adresse',wert:cmd.place}})
        meetings.push({id:event.id,kreis:event.kreis})
      }
    } else {
      const project=data.projekte.find(p=>p.id===cmd.project)
      assertThat(project,404)
      const plan=projectPlan(project.id,data.fragen,plans[project.id])
      const question=data.fragen.find(q=>q.id===cmd.id && q.projekt===project.id)
      if (cmd.kind==='invite') {
        assertThat(question && !isClosed(question),409)
        assertThat(cmd.accounts.every(n=>data.konten.some(k=>k.konto===n && k.status==='aktiv')))
      } else if (cmd.kind==='create') {
        if (question?.person===profile.name && question.titel===cmd.name) return
        assertThat(!question && !(cmd.parent && cmd.section),409)
        if (cmd.parent) {
          const parent=data.fragen.find(f=>f.id===cmd.parent && f.projekt===project.id)
          assertThat(parent && !isClosed(parent) && position(plan,parent.id)?.child===false,409)
        }
      } else assertThat(mayOrganize(project,data,profile),403)

      let next
      if (cmd.kind==='create' && !cmd.parent) {
        const group=plan.groups.find(g=>g.id===(cmd.section??unfiled))
        assertThat(group,409)
        group.threads.push({id:cmd.id,children:[]})
        next=plan
      } else {
        next=updatePlan(plan,cmd.kind==='create'?{kind:'add',id:cmd.id,parent:cmd.parent}:cmd)
      }
      assertThat(next,409)
      if (cmd.kind==='create') await save([{bereich:'fragen',fassung:0,wert:{
        id:cmd.id,titel:cmd.name,person:profile.name,zeit:Date.now(),projekt:project.id,
        grund:'',entwurf:'',verlauf:[],beitraege:[]
      }}])
      plans[project.id]=next
    }
    await notify()
  }
  return {view,change(input,api) {
    const result=queue.then(()=>apply(input,api))
    queue=result.catch(()=>{})
    return result
  }}
}
