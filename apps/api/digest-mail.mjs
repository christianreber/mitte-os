import { footer, button, frame, secure } from './mail-template.mjs'

// Further replies and changes go out together after the first mail.
export const digestKinds=['antwort','artikel','aufgabe']
export const digestMinutes=30
const atMost=100
const topicLimit=20

const post=type=>['antwort','kommentar'].includes(type)
const steps={geschlossen:'Diskussion abgeschlossen',geoeffnet:'Diskussion wieder geöffnet'}
const commentNumber=target=>Number(new URLSearchParams(target.split('?')[1]).get('kommentar'))

function shorten(text='') {
  const sign=Array.from(text)
  return sign.length>200?sign.slice(0,199).join('').replace(/\s+\S{0,30}$/u,'')+'…':text
}

// "Offen → In Arbeit" and "In Arbeit → Erledigt" become "Offen → Erledigt".
function merge(previous,fresh) {
  const fields=new Map(previous.map(w=>[w[0],w]))
  for (const [field,from,after] of fresh) {
    const old=fields.get(field)
    if (from===undefined) fields.set(field,[field])
    else if (old && old[1]===after) fields.delete(field)
    else fields.set(field,[field,old?old[1]:from,after])
  }
  return [...fields.values()]
}

// Every event keeps its type, target, and content. Only at send time is it known which of
// these are still wanted, unread, and visible. That is why nothing is merged here yet.
export function collect(previous,{art: kind,ziel: target,kontext: context}) {
  const {ereignisse: events=[],weitere: further=0}=previous||{}
  if (events.length>=atMost) return {ereignisse: events,weitere:further+1}
  return {ereignisse:[...events,{art: kind,ziel: target,kontext: context}],weitere: further}
}

// Items read or unsubscribed in the meantime and posts from blocked accounts are left
// out.
export function selection({ereignisse: events,weitere: further},names,allowed,{gelesen: read,stumm: muted}={}) {
  const isOpen=events.filter(({art: kind,ziel: target,kontext: context})=>{
    const topic=target.split('?')[0]
    const question=topic.startsWith('frage/')?topic.slice(6):null
    if (!allowed(kind) || !names.has(context.autor) || (question && muted?.includes(question))) return false
    return !(question && post(context.typ) && read?.[question]>=commentNumber(target))
  })
  return {ereignisse:isOpen,weitere:isOpen.length?further:0}
}

// Per topic, the count, participants, latest excerpt, and path to the first new post remain.
function group(events,names) {
  const topics=new Map()
  for (const {ziel: target,kontext: context} of events) {
    const {typ: type,objekt: object,titel: title,autor: author}=context
    const topic=target.split('?')[0], name=names.get(author)
    const t=topics.get(topic)??{thema: topic,ziel: target,beitraege:0,aenderungen:0,personen:new Map(),wechsel:[]}
    // The most recent contributor is at the end.
    t.personen.delete(author)
    t.personen.set(author,name)
    if (post(type)) {
      // The first new post is a more helpful entry point than an earlier change.
      if (!t.beitraege++) t.ziel=target
      t.auszug={name,text:shorten(context.text)||context.anhang||''}
    } else {
      t.aenderungen++
      t.wechsel=merge(t.wechsel,steps[type]?[[steps[type]]]:context.wechsel||[])
    }
    topics.set(topic,Object.assign(t,{objekt: object,titel: title}))
  }
  return [...topics.values()].map(t=>({...t,personen:[...t.personen.values()]}))
}

function counting({thema: topic,beitraege: posts,aenderungen: changes}) {
  const reply=/^(?:frage|feedback)\//.test(topic)
  const parts=[]
  if (posts) parts.push(posts===1?(reply?'1 neue Antwort':'1 neuer Kommentar'):posts+(reply?' neue Antworten':' neue Kommentare'))
  if (changes) parts.push(changes===1?'1 Änderung':changes+' Änderungen')
  return parts.join(' und ')
}

function enumerate(names) {
  if (names.length>3) return names.slice(0,2).join(', ')+' und '+(names.length-2)+' weitere'
  return [names.slice(0,-1).join(', '),names.at(-1)].filter(Boolean).join(' und ')
}

export function digestMail(origin,collection,names) {
  const all=group(collection.ereignisse,names)
  const topics=all.slice(0,topicLimit)
  const further=collection.weitere+all.slice(topicLimit).reduce((n,t)=>n+t.beitraege+t.aenderungen,0)
  const base=origin+'/os/'
  const single=topics.length===1 && !further
  const name=t=>(t.objekt?.startsWith('Aufgabe MIT-')?t.objekt.slice(8)+' ':'')+(t.titel||t.objekt||'')
  const title=single?counting(topics[0])+' · '+name(topics[0]):'Neues zu '+(further?'mehr als ':'')+topics.length+(topics.length===1?' Thema':' Themen')
  const introduction='Seit der letzten E-Mail ist das dazugekommen.'
  const end=footer(origin,'Du erhältst diese Mail, weil du an diesen Themen beteiligt bist oder sie abonniert hast. Die erste Neuigkeit senden wir sofort, weitere gesammelt nach '+digestMinutes+' Minuten.')
  const parts=topics.map(t=>{
    const url=base+t.ziel
    const info=counting(t)+' von '+enumerate(t.personen)
    const change=t.wechsel.map(([field,from,after])=>after===undefined?field:field+' · '+from+' → '+after)
    const quote=t.auszug?.text?t.auszug.name+' schreibt „'+t.auszug.text+'“':''
    return {
      text:[name(t),info,...change,quote,'→ '+url].filter(Boolean).join('\n'),
      html:`<div style="border-top:1px solid #e6e1d8;padding:16px 0">
        <p style="margin:0;font-weight:bold"><a href="${secure(url)}" style="color:#196858;text-underline-offset:3px">${secure(name(t))}</a></p>
        <p style="margin:3px 0 0;font-size:14px;line-height:21px;color:#635f59">${secure(info)}</p>
        ${change.map(w=>`<p style="margin:8px 0 0;font-size:15px">${secure(w)}</p>`).join('')}
        ${quote?`<p style="margin:8px 0 0;font-size:15px;line-height:22px">${secure(quote)}</p>`:''}
      </div>`
    }
  })
  const more=further?(further===1?'Eine weitere Neuigkeit findest':further+' weitere Neuigkeiten findest')+' du in MITTE OS.':''
  const action=single?{ziel:base+topics[0].ziel,label:'In MITTE OS ansehen'}:{ziel:base,label:'MITTE OS öffnen'}
  const text=[title,introduction,...parts.map(t=>t.text),more,action.label+' → '+action.ziel,end.text].filter(Boolean).join('\n\n')
  const content=`<div style="overflow-wrap:anywhere;word-break:break-word">
    <h1 class="titel" style="font-size:29px;line-height:34px;letter-spacing:-1px;margin:24px 0 12px">${secure(title)}</h1>
    <p style="margin:0 0 20px">${introduction}</p>
    ${parts.map(t=>t.html).join('')}
    ${more?`<p style="margin:0 0 12px">${more}</p>`:''}
    <div style="margin-top:10px">${button(action)}</div>
  </div>`
  return {titel: title,text,html:frame({titel: title,vorschau:single?introduction:topics.map(name).join(' · '),inhalt: content,ende: end})}
}
