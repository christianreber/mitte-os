import { recipient } from './messages.mjs'
import { changes, taskDetails, excerpt, mentionSources, projectReference } from './mail-content.mjs'

// One event can have several reasons for the same notification. The most personal
// variant wins. Two new posts remain two events.
export const subject = {
  feedback:'Neues Feedback zu MITTE OS',
  artikel:'Neuer Kommentar zu einem Artikel',
  direkt:'Du hast eine neue Direktnachricht',
  erwaehnung:'Du wurdest erwähnt',
  zuweisung:'Dir wurde eine Aufgabe zugewiesen',
  antwort:'Es gibt eine neue Antwort',
  aufgabe:'Eine Aufgabe wurde aktualisiert',
  diskussion:'Eine neue Diskussion wurde eröffnet',
  entscheidung:'Eine Entscheidung wurde festgehalten',
  projekt:'Es gibt Neuigkeiten im Projekt'
}

function mentions(content,accounts,names,people) {
  const match=new Set()
  if (typeof content!=='string' || !content.includes('@')) return match
  const {nummern: numbers,text}=mentionSources(content)
  for (const id of numbers) if (people.has(id)) match.add(id)
  // "Antworten" puts the full display name after the @.
  for (const finding of text.matchAll(/(?<![\p{L}\p{N}_.+%\/@-])@/gu)) {
    const start=finding.index+1
    for (const name of names) {
      const value=name.toLowerCase()
      if (!text.startsWith(value,start)) continue
      const remainder=text.slice(start+value.length)
      if (/^[\p{L}\p{N}_@-]|^\.[\p{L}\p{N}]/u.test(remainder)) continue
      match.add(accounts.get(name))
      break
    }
  }
  return match
}

// The same rules as for notifications. Quotes and code examples do not count as a mention.
export function mentionedAccounts(content,members) {
  const accounts=new Map(members.map(k=>[k.name,k.konto]))
  return mentions(content,accounts,[...accounts.keys()].sort((a,b)=>b.length-a.length),new Map(members.map(k=>[k.konto,k.name])))
}

const index = list => new Map(list.map(e=>[e.id,e]))
const altered = (old,fresh,fields) => !old || fields.some(f=>old[f]!==fresh[f])

export function notifications(before,now,profile,members) {
  // On first open, the browser creates examples.
  if (!before || members.length<2) return []
  const result=[]
  const accounts=new Map(members.map(k=>[k.name,k.konto]))
  const names=[...accounts.keys()]
  const people=new Map(members.map(k=>[k.konto,k.name]))
  const longFirst=names.toSorted((a,b)=>b.length-a.length)
  const teams=index(now.teams)
  const projects=index(now.projekte)
  function projectGroup(id) {
    const p=projects.get(id)
    if (!p) return []
    const list=teams.get(p.team)?.mitglieder
    return [p.person,...(Array.isArray(list)?list:[])]
  }
  function event(target,groups,details,content='',old='') {
    const addressees=new Map()
    for (const [kind,group] of groups) {
      for (const name of group) {
        const account=accounts.get(name)
        if (account && account!==profile.id) addressees.set(account,kind)
      }
    }
    const previous=mentions(old,accounts,longFirst,people)
    for (const account of mentions(content,accounts,longFirst,people)) {
      if (account!==profile.id && !previous.has(account) && addressees.get(account)!=='zuweisung') {
        addressees.set(account,'erwaehnung')
      }
    }
    if (!addressees.size) return
    const {beschreibung: description,...data}=details
    const preview=description?excerpt(description):{}
    for (const [account,kind] of addressees) {
      const clip=kind==='erwaehnung'?excerpt(description||content,people.get(account)):preview
      const context={...data,...clip,autor:profile.id}
      result.push({konto: account,art: kind,ziel: target,kontext: context})
    }
  }

  // On a correction, we only notify newly mentioned people.
  function comments(target,previous=[],now=[],groups,details) {
    for (const [i,k] of now.entries()) {
      if (k?.person!==profile.name) continue
      const old=previous[i]
      if (old && k.inhalt===old.inhalt) continue
      event(target+'?kommentar='+(i+1),old?[]:groups,{...details,beschreibung:k.inhalt},k.inhalt,old?.inhalt)
    }
  }

  // Read receipts change existing entries. Only appends to the history count.
  for (const m of now.nachrichten.slice(before.nachrichten.length)) {
    if (m?.von===profile.name) event(m.id?'nachrichten?nachricht='+m.id:'nachrichten',[['direkt',recipient(m)]],{nachricht:m.id})
  }

  const oldProjects=index(before.projekte)
  for (const p of now.projekte) {
    const old=oldProjects.get(p.id)
    if (altered(old,p,['titel','ziel','team','person','phase'])) {
      event('projekt/'+p.id,[['projekt',projectGroup(p.id)]],{
        typ:old?'projekt':'projektNeu',objekt:'Projekt',titel:p.titel,wechsel:changes(old,p,projects,teams),
        beschreibung:!old||old.ziel!==p.ziel?p.ziel:''
      },p.titel+'\n'+p.ziel,old?old.titel+'\n'+old.ziel:'')
    }
  }

  const oldTasks=index(before.aufgaben)
  for (const a of now.aufgaben) {
    const old=oldTasks.get(a.id)
    const target='aufgabe/'+a.id
    const group=projectGroup(a.projekt)
    const details={...taskDetails(a),projekt:projectReference(projects.get(a.projekt))}
    const involved=[a.erstelltVon,old?.person,...(old?.kommentare||[]).map(k=>k?.person)]
    if (altered(old,a,['titel','inhalt','person','status','prioritaet','projekt'])) {
      const assignment=a.person!==old?.person?[a.person]:[]
      event(target,[['projekt',group],['aufgabe',[...involved,a.person]],['zuweisung',assignment]],{
        ...details,typ:old?'aufgabe':'aufgabeNeu',wechsel:changes(old,a,projects,teams),
        beschreibung:!old||old.inhalt!==a.inhalt||assignment.length?a.inhalt:''
      },a.titel+'\n'+a.inhalt,old?old.titel+'\n'+old.inhalt:'')
    }
    comments(target,old?.kommentare,a.kommentare,[['projekt',group],['aufgabe',[a.person]],['antwort',involved]],
      {...details,typ:'kommentar'})
  }

  const knownArticles=index(before.dokumente||[])
  for (const article of now.dokumente||[]) {
    const old=knownArticles.get(article.id)
    const revision=article.fassungen.at(-1)
    if (revision.person===profile.name && article.fassungen.length>(old?.fassungen.length||0)) {
      event('wissen/'+article.id,[],{
        typ:'erwaehnung',objekt:'Dokumentation',titel:revision.titel,beschreibung:revision.inhalt
      },revision.inhalt,old?.fassungen.at(-1)?.inhalt)
    }
    const previous=old?.kommentare||[]
    const involved=[article.fassungen[0].person,article.fassungen.at(-1).person,...previous.map(k=>k.person)]
    comments('wissen/'+article.id+'/kommentare',previous,article.kommentare,[['artikel',involved]],
      {typ:'kommentar',objekt:'Dokumentation',titel:revision.titel})
  }

  const knownTickets=index(before.feedback||[])
  const administration=members.filter(k=>k.verwaltung).map(k=>k.name)
  for (const ticket of now.feedback||[]) {
    const old=knownTickets.get(ticket.id)
    const target='feedback/'+ticket.id
    const details={objekt:ticket.art==='fehler'?'Feedback · Fehler':'Feedback · Wunsch',titel:ticket.titel}
    if (!old) event(target,[['feedback',administration]],{...details,typ:'feedback',beschreibung:ticket.inhalt},ticket.titel+'\n'+ticket.inhalt)
    comments(target,old?.kommentare,ticket.kommentare,
      [['antwort',[ticket.person,...(old?.kommentare||[]).map(b=>b.person),...administration]]],
      {...details,typ:'antwort'})
  }

  const oldQuestions=index(before.fragen)
  for (const f of now.fragen) {
    const old=oldQuestions.get(f.id)
    const target='frage/'+f.id
    const group=f.projekt && f.projekt!=='allgemein'?projectGroup(f.projekt):names
    const newReply=f.beitraege.length>(old?.beitraege.length||0)
    const newStep=f.verlauf.length>(old?.verlauf.length||0)
    let receiver=[]
    if (newReply || newStep) {
      const involved=new Set([f.person,...(old?.beitraege||[]).map(b=>b?.person)])
      receiver=members.filter(k=>!k.stumm?.includes(f.id) && (involved.has(k.name) || k.abos?.includes(f.id))).map(k=>k.name)
    }
    const details={objekt:f.vorstellung?'Vorstellung':'Diskussion',titel:f.titel,projekt:projectReference(projects.get(f.projekt))}
    if (f.person===profile.name && altered(old,f,['titel','grund'])) event(target,old?[]:[['diskussion',group]],
      {...details,typ:'diskussion',beschreibung:f.grund,...(f.vorstellung?{vorstellung:true}:{})},f.titel+'\n'+f.grund,old?old.titel+'\n'+old.grund:'')
    comments(target,old?.beitraege,f.beitraege,[['antwort',receiver]],{...details,typ:'antwort'})
    for (const entry of f.verlauf.slice(old?.verlauf.length||0)) {
      if (entry?.ergebnis && profile.verwaltung) {
        event('entscheidung/'+f.id,[['entscheidung',names]],{
          ...details,typ:'entscheidung',objekt:'Entscheidung',ergebnis:entry.ergebnis,beschreibung:entry.grund})
      } else if (f.projekt) {
        event(target,[['projekt',group],['antwort',receiver]],{
          ...details,typ:entry.abgeschlossen?'geschlossen':'geoeffnet'})
      }
    }
  }
  return result
}
