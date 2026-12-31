import {recipient} from '../api/messages.mjs'
import Markdown from '../web/markdown-it/markdown-it.umd.min.js'
import fileTypes from '../web/file-types.js'
import readState from '../web/read-state.js'
import deletions from '../web/deleted.js'
import wordSearch from '../web/word-search.js'
import {load} from './data.mjs'
import {assertThat} from './rules.mjs'

export function page(parameter,list,render=e=>e,identifier=e=>String(e.id)) {
  const limit=parameter.get('limit')??'30'
  const cursor=parameter.get('cursor')
  assertThat(/^(?:[1-9]\d?|100)$/.test(limit))
  const start=cursor===null?0:list.findIndex(e=>identifier(e)===cursor)+1
  assertThat(cursor===null || start>0)
  const end=start+Number(limit)
  const entries=list.slice(start,end).map(render)
  return end<list.length?{eintraege: entries,cursor:identifier(list[end-1])}:{eintraege: entries}
}

function preset(u) {
  if (!u) return
  const {titel: title,optionen: options,mehrfach: multiple,ohneNamen: withoutNames,frist: deadline}=u
  return {titel: title,optionen: options,mehrfach: multiple,ohneNamen: withoutNames,frist: deadline}
}

function task({id,nummer: number,titel: title,inhalt: content,person,erstelltVon: createdBy,projekt: project,release,prioritaet: priority,status,hilfe: help,kommentare: comments,umfrage: poll},revisions) {
  return {id,fassung:revisions['aufgaben/'+id],nummer: number,titel: title,inhalt: content,person,erstelltVon: createdBy,projekt: project,release,prioritaet: priority,status,
    hilfe:help && {kontakt:help.kontakt,faehigkeiten:help.faehigkeiten,aufwand:help.aufwand,einstieg:help.einstieg},
    umfrage:preset(poll),kommentare:comments.map(({person,inhalt: content,zeit: time,geloescht: deleted,umfrage: poll})=>
      ({person,inhalt: content,zeit: time,geloescht: deleted,umfrage:preset(poll)}))}
}

const completed=s=>!!(s?.abgeschlossen || s?.ergebnis)
const activeTask=a=>a.status==='offen' || a.status==='arbeit'
function question({id,titel: title,grund: reason,person,zeit: time,projekt: project,verlauf: history,beitraege: posts,umfrage: poll,zustimmung: agreement,ablehnung: rejection},{profil: profile,fassungen: revisions,daten: data}) {
  const p=profile.persoenlich
  const subscription=!p.stumm?.includes(id) && (p.abos?.includes(id) || person===profile.name || posts.some(b=>b.person===profile.name))
  const votes=({zustimmung: agreement=[],ablehnung: rejection=[]})=>({punkte:agreement.length-rejection.length,
    stimme:agreement.includes(profile.name)?1:rejection.includes(profile.name)?-1:0})
  const bots=(profile.botsitzungen??[]).filter(s=>s.diskussion===id && s.aktiv).map(s=>data.konten.find(k=>k.konto===s.bot)?.name).filter(Boolean)
  return {id,fassung:revisions['fragen/'+id],titel: title,inhalt:reason,person,zeit: time,projekt: project,
    gemerkt:!!p.gemerkt?.includes(id),abo: subscription,gelesen:p.gelesen?.[id]??0,abgeschlossen:completed(history.at(-1)),
    ...votes({zustimmung: agreement,ablehnung: rejection}),beitraege:posts.map(({person,inhalt: content,zeit: time,antwortAuf: replyTo,geloescht: deleted,...remainder})=>
      ({person,bot:profile.botnamen?.includes(person) || undefined,inhalt: content,zeit: time,antwortAuf: replyTo,geloescht: deleted,...votes(remainder),umfrage:preset(remainder.umfrage)})),
    umfrage:preset(poll),bots:bots.length?bots:undefined}
}

export function event({id,titel: title,von: from,kreis: circle,zeit: time,zeiten: times,dauer: duration,version,folge: sequence,ort: place,teilnahmen: participations={},antworten: replies={},abgesagt: cancelled}) {
  return {id,titel: title,von: from,kreis: circle,zeit: time,zeiten: times,dauer: duration,version,folge: sequence,ort: place,antworten: replies,abgesagt:!!cancelled,
    teilnahmen:Object.fromEntries(Object.entries(participations).map(([k,t])=>[k,{wahl:t.wahl,zeit:t.stand}]))}
}

function unread({profil: profile,daten: data}) {
  const conversations=readState.gespraeche(profile,data.nachrichten,data.konten.map(k=>k.name))
  return new Set(conversations.flatMap(g=>g.neu.map(m=>m.id)))
}

function article(d) {
  const {titel: title,inhalt: content,person,zeit: time}=d.fassungen.at(-1)
  return {id:d.id,titel: title,inhalt: content,person,zeit: time}
}

const markdown=Markdown({html:false,breaks:true,linkify:true})
function search(parameter,data) {
  const q=parameter.get('q')
  assertThat(q && q.length<=160)
  const {suche: search,rate}=wordSearch.suchanfrage(q,new Map(),t=>fileTypes.kurz(markdown,t,' '))
  assertThat(search)
  const list=[]
  function record(kind,id,title,texts,shortcut) {
    const match=rate(title,[title,...texts],shortcut)
    if (match) list.push({id:String(id),art: kind,titel: title,...match})
  }
  const contents=list=>deletions.vorhandene(list).map(e=>e.inhalt)
  for (const a of data.aufgaben) {
    const nr='MIT-'+String(a.nummer).padStart(2,'0')
    record('tasks',a.id,a.titel,[nr,a.person,a.inhalt,...contents(a.kommentare)],nr)
  }
  for (const f of data.fragen) {
    const history=f.verlauf.flatMap(s=>[s.ergebnis,s.grund])
    record('discussions',f.id,f.titel,[f.grund,f.person,...contents(f.beitraege),...history])
  }
  for (const p of data.projekte) record('projects',p.id,p.titel,[p.person,p.ziel])
  for (const t of data.teams) record('teams',t.id,t.name,t.mitglieder)
  for (const k of data.konten) record('members',k.konto,k.name,[k.ort,k.beitrag])
  for (const d of data.dokumente) {
    const {id,titel: title,inhalt: content}=article(d)
    record('documents',id,title,[content,...contents(d.kommentare)])
  }
  for (const m of data.nachrichten) record('messages',m.id,m.von,[m.inhalt,...recipient(m)])
  return page(parameter,list.sort(wordSearch.suchrang),t=>({id:t.id,art:t.art,titel:t.titel,inhalt:wordSearch.fundstelle(t,true)}),
    t=>t.art+'/'+t.id)
}

async function start(state,events) {
  const {daten: data,profil: profile,fassungen: revisions}=state
  const now=Date.now()
  const plan=events?await events.liste(profile.id):[]
  const soon=plan.filter(t=>!t.abgesagt && t.zeit+t.dauer*60000>now).sort((a,b)=>a.zeit-b.zeit)
  const isOpen=data.aufgaben.filter(a=>a.person===profile.name && activeTask(a))
  const active=data.fragen.filter(f=>f.umfrage && !completed(f.verlauf.at(-1)) && (!f.umfrage.frist || f.umfrage.frist>now))
  const notices=profile.hinweise.filter(h=>readState.isNewNotice(profile,h)).slice(0,10)
  return {aufgaben:isOpen.slice(0,10).map(a=>task(a,revisions)),termine:soon.slice(0,1).map(event),
    abstimmungen:active.slice(0,5).map(f=>question(f,state)),ungelesen:unread(state).size,
    hinweise:notices.map(({id,art: kind,ziel: target,betreff: subject,zeit: time})=>({id:String(id),art: kind,ziel: target,betreff: subject,zeit: time}))}
}

const areas={
  home:['aufgaben','fragen','nachrichten'],tasks:['aufgaben'],discussions:['fragen'],messages:['nachrichten'],
  polls:['fragen'],decisions:['fragen'],projects:['projekte'],teams:['teams'],documents:['dokumente'],members:[],
  search:['aufgaben','fragen','nachrichten','projekte','teams','dokumente']
}

export async function readStateValue({url,live,pool,profil: profile,versand: delivery,termine: events,online},route,id) {
  assertThat(!id || ['tasks','discussions'].includes(route),404)
  const parameter=url.searchParams
  const filter=name=>parameter.get(name)==='1'
  const state=await load(pool,profile,null,delivery,false,live,{bereiche:areas[route],id})
  const {daten: data,fassungen: revisions}=state
  const {persoenlich: personal}=state.profil
  if (id) {
    const e=(route==='tasks'?data.aufgaben:data.fragen).find(e=>e.id===id)
    assertThat(e,404)
    return route==='tasks'?task(e,revisions):question(e,state)
  }
  if (route==='tasks') {
    const my=filter('mine'),help=filter('hilfe')
    const list=my || help?data.aufgaben.filter(a=>activeTask(a) &&
      (!my || a.person===profile.name) && (!help || a.hilfe)):data.aufgaben
    return page(parameter,list,a=>task(a,revisions))
  }
  if (route==='search') return search(parameter,data)
  if (route==='members') {
    const active=new Set(online.liste())
    return page(parameter,data.konten,({konto: account,name,ort: place,beitrag: post,foto: photo,bot})=>({id:account,name,bot:!!bot || undefined,ort:place??'',beitrag:post??'',
      online:active.has(account),foto:/^[a-f0-9]{16}$/.test(photo)?photo:undefined}))
  }
  if (route==='teams') return page(parameter,data.teams,({id,name,mitglieder: members})=>({id,name,mitglieder: members}))
  if (route==='projects') return page(parameter,data.projekte,({id,titel: title,ziel: target,person,releases})=>({id,titel: title,ziel: target,person,releases:releases??[]}))
  if (route==='documents') return page(parameter,data.dokumente,article)
  if (route==='messages') {
    const fresh=unread(state)
    return page(parameter,data.nachrichten.reverse(),m=>({id:m.id,fassung:revisions['nachrichten/'+m.id],
      von:m.von,an:recipient(m),inhalt:m.inhalt,zeit:m.zeit,bot:m.bot,gelesen:!fresh.has(m.id),umfrage:preset(m.umfrage)}))
  }

  data.fragen.sort((a,b)=>b.zeit-a.zeit || a.id.localeCompare(b.id))
  if (route==='home') return start(state,events)
  if (route==='decisions') {
    const list=data.fragen.filter(f=>f.verlauf.at(-1)?.ergebnis)
    return page(parameter,list,({id,verlauf: history})=>{
      const {ergebnis: result,grund: reason,person,zeit: time}=history.at(-1)
      return {id,titel:result,inhalt:reason,person,zeit: time}
    })
  }
  const status=parameter.get('abgeschlossen')
  assertThat([null,'0','1'].includes(status))
  const list=data.fragen.filter(f=>(route!=='polls' || f.umfrage) && (!filter('gemerkt') || personal.gemerkt?.includes(f.id))
    && (status===null || completed(f.verlauf.at(-1))===(status==='1')))
  return page(parameter,list,f=>question(f,state))
}
