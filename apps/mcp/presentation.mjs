import { createHash } from 'node:crypto'
import { involved } from '../api/messages.mjs'
import deletions from '../web/deleted.js'
import { Notice } from './session.mjs'

export const phases=['In Arbeit','Als Nächstes','Später','Abgeschlossen','Geplant']
export const areas={aufgaben:'aufgaben',projekte:'projekte',diskussionen:'fragen',artikel:'dokumente',teams:'teams',mitglieder:'konten',feedback:'feedback'}
const paths={aufgaben:'aufgabe',projekte:'projekt',artikel:'wissen',teams:'teams',feedback:'feedback'}
// More text overwhelms some clients in a single response.
const limit=40000

export const instant=time=>time?new Date(time).toISOString():undefined
export const resolution=f=>f.verlauf.at(-1)?.ergebnis?f.verlauf.at(-1):null
export const completed=f=>!!(resolution(f) || f.verlauf.at(-1)?.abgeschlossen)
export const status=f=>resolution(f)?'entschieden':completed(f)?'abgeschlossen':'offen'
export const code=a=>'MIT-'+String(a.nummer).padStart(2,'0')
export const title=e=>e.titel??e.name??e.fassungen?.at(-1).titel
// The state shows whether someone has changed the title or text since it
// was read.
export const state=e=>createHash('sha256').update(JSON.stringify([title(e),e.inhalt??e.ziel??e.fassungen?.at(-1).inhalt])).digest('hex').slice(0,12)
export const plain=text=>String(text??'').normalize('NFC').trim().toLocaleLowerCase('de')

export function link(origin,area,e) {
  if (area==='mitglieder') return origin+'/os/mitglieder'+(e.konto?'/'+encodeURIComponent(e.konto):'')
  const path=area==='diskussionen'?(resolution(e)?'entscheidung':'frage'):paths[area]
  return origin+'/os/'+path+'/'+encodeURIComponent(e.id)
}

export function find(data,area,wanted) {
  const list=data[areas[area]], value=plain(wanted)
  const number=area==='aufgaben'?/^(?:mit-)?0*(\d+)$/.exec(value)?.[1]:null
  const match=list.filter(e=>e.id===String(wanted).trim() || (number && String(e.nummer)===number))
  if (match.length===1) return match[0]
  const equal=list.filter(e=>plain(title(e))===value)
  if (equal.length===1) return equal[0]
  const similar=(equal.length?equal:list.filter(e=>value && plain(title(e)).includes(value))).slice(0,5)
  throw new Notice(`${equal.length?'Mehrere Einträge heißen':'Nichts gefunden für'} „${wanted}“ (${area}).`+
    (similar.length?' Meinst du: '+similar.map(e=>`${title(e)} (${e.nummer?code(e):e.id??e.name})`).join('; ')+'?':' Nutze suchen oder auflisten.'))
}
export function person(everything,name) {
  if (plain(name)==='ich') return everything.ich
  return find(everything.daten,'mitglieder',name).name
}
// Several names separated by commas mean a group conversation. Oneself is never counted. Blocked members are
// missing from the member list. Their conversations remain reachable by the exact name.
export function counterpart(everything,value) {
  const member=name=>everything.daten.konten.some(k=>plain(title(k))===plain(name))
  const earlier=ownMessages(everything).flatMap(n=>[n.von,n.an].flat())
  const former=name=>member(name)?undefined:earlier.find(n=>plain(n)===plain(name))
  const single=member(value) || former(value)
  const names=[...new Set((single?[value]:value.split(',')).map(name=>former(name)??person(everything,name.trim())))].filter(name=>name!==everything.ich).sort()
  return names.length>1?names:names[0]??everything.ich
}
// As in the browser, one's own participation also counts as a subscription until the person
// ends it.
export const remembered=({profil: profile},f)=>!!profile.persoenlich?.gemerkt?.includes(f.id)
export const subscribed=({profil: profile,ich: me},f)=>!profile.persoenlich?.stumm?.includes(f.id) &&
  !!(profile.persoenlich?.abos?.includes(f.id) || f.person===me || f.beitraege.some(b=>b.person===me))

function rating(e,me) {
  const {zustimmung: agreement=[],ablehnung: rejection=[],anzahl: count=0}=e
  return {punkte:count+agreement.length-rejection.length,
    eigene_stimme:agreement.includes(me)?'dafuer':rejection.includes(me)?'dagegen':'keine'}
}

// Sum only once per revision read, even if all profiles are requested.
const card=new WeakMap()
function karma(questions,name) {
  if (!card.has(questions)) {
    const values=new Map()
    for (const f of questions) for (const e of [f,...f.beitraege]) {
      const foreign=list=>list?.filter(person=>person!==e.person).length||0
      values.set(e.person,(values.get(e.person)||0)+(e.anzahl||0)+foreign(e.zustimmung)-foreign(e.ablehnung))
    }
    card.set(questions,values)
  }
  return card.get(questions).get(name)||0
}

function releaseOf(data,a) {
  return a.release?data.projekte.find(p=>p.id===a.projekt)?.releases?.find(r=>r.id===a.release)?.version:undefined
}

export function line(everything,origin,area,e) {
  const {daten: data,ich: me}=everything
  const project=data.projekte.find(p=>p.id===e.projekt)?.titel
  const header={id:e.id,titel:title(e)}
  if (area==='aufgaben') return {code:code(e),...header,status:e.status,release:releaseOf(data,e),prioritaet:e.prioritaet,person:e.person||undefined,projekt: project,kommentare:deletions.vorhandene(e.kommentare).length||undefined}
  if (area==='projekte') return {...header,phase:phases[e.phase],person:e.person||undefined,team:data.teams.find(t=>t.id===e.team)?.name,
    offene_aufgaben:data.aufgaben.filter(a=>a.projekt===e.id && !a.fertig && a.status!=='abgelehnt').length}
  if (area==='diskussionen') return {...header,...rating(e,me),...e.bearbeitet && {bearbeitet:true},zustand:status(e),ergebnis:resolution(e)?.ergebnis,person:e.person,projekt: project,beitraege:deletions.vorhandene(e.beitraege).length,zeit:instant(e.zeit),gemerkt:remembered(everything,e)||undefined}
  if (area==='artikel') return {...header,person:e.fassungen.at(-1).person,zeit:instant(e.fassungen.at(-1).zeit),fassungen:e.fassungen.length}
  if (area==='teams') return {id:e.id,name:e.name,mitglieder:e.mitglieder,meins:e.mitglieder.includes(me)}
  if (area==='mitglieder') return {name:e.name,karma:karma(data.fragen,e.name)+(e.prKarma?.punkte??0),ort:e.ort||undefined,beitrag:e.beitrag||undefined,verwaltung:e.verwaltung||undefined,bot:!!e.bot||undefined,
    status:e.status==='aktiv'?undefined:e.status,teams:data.teams.filter(t=>t.mitglieder.includes(e.name)).map(t=>t.name)}
  return {...header,art:e.art,erledigt:e.erledigt,person:e.person,zeit:instant(e.zeit),kommentare:deletions.vorhandene(e.kommentare).length||undefined}
}

export function pollReference(kind,id,e,nr=0) {
  if (!kind || !e.umfrage) return {}
  const path=kind==='gespraeche'?'nachrichten/':kind==='diskussionen'?(nr?'fragen/':''):'aufgaben/'
  return {umfrage:{id:path+id+(nr?'/'+nr:''),titel:e.umfrage.titel??e.titel,...e.umfrage.zentral && {zentral:true},frist:instant(e.umfrage.frist)??null}}
}

// Posts always appear in full. The continuation starts at the next post. Own
// posts carry their state so that the person can correct them.
export function section(list,from=1,me,kind,id,bots=[]) {
  const parts=[]
  let i=from-1, space=limit
  for (;i<list.length;i++) {
    space-=list[i].inhalt.length+120
    if (space<0 && parts.length) break
    // The number stays taken so that references to later posts stay correct.
    if (list[i].geloescht) {
      parts.push({nummer:i+1,geloescht:true})
      continue
    }
    parts.push({nummer:i+1,...pollReference(kind,id??list[i].id,list[i],id?i+1:0),person:list[i].person,...(list[i].bot || bots.includes(list[i].person)) && {bot:true},zeit:instant(list[i].zeit),inhalt:list[i].inhalt,
      ...list[i].antwortAuf && {antwort_auf:list[i].antwortAuf},...list[i].bearbeitet && {bearbeitet:true},
      ...list[i].zustimmung && rating(list[i],me),...list[i].zustimmung?.length && {zustimmung:list[i].zustimmung},...me && list[i].person===me && {stand:state(list[i])}})
  }
  return {gesamt:list.length,eintraege:parts,...i<list.length && {weiter_ab:i+1}}
}
export function textPart(text='',from=0) {
  const part=text.slice(from,from+limit)
  return {inhalt:part,...(from || from+limit<text.length) && {zeichen_gesamt:text.length},...from+limit<text.length && {weiter_ab_zeichen:from+limit}}
}

export function detailed(everything,origin,area,e,{beitraege_ab: posts_from,zeichen_ab: sign_from=0,fassung: revision,umfragen: polls}={}) {
  const {daten: data,ich: me}=everything
  const base={...line(everything,origin,area,e),link:link(origin,area,e)}
  const kind=polls && ['aufgaben','diskussionen'].includes(area)?area:undefined
  if (kind) Object.assign(base,pollReference(kind,e.id,e))
  const originQuestion=e.frage && data.fragen.find(f=>f.id===e.frage)
  if (originQuestion) base.aus_entscheidung={id:originQuestion.id,titel:originQuestion.titel}
  if (area==='aufgaben') return {...base,erstellt_von:e.erstelltVon,stand:state(e),...textPart(e.inhalt,sign_from),kommentare:section(e.kommentare,posts_from,me,kind,e.id)}
  if (area==='projekte') return {...base,symbol:e.symbol,stand:state(e),...textPart(e.ziel,sign_from),
    releases:e.releases?.map(r=>{
      const list=data.aufgaben.filter(a=>a.projekt===e.id && a.release===r.id && a.status!=='abgelehnt')
      return {...r,gesamt:list.length,erledigt:list.filter(a=>a.fertig).length}
    }),
    aufgaben:data.aufgaben.filter(a=>a.projekt===e.id).map(a=>({code:code(a),titel:a.titel,status:a.status,release:releaseOf(data,a),person:a.person||undefined})),
    diskussionen:data.fragen.filter(f=>f.projekt===e.id).map(f=>({id:f.id,titel:f.titel,zustand:status(f)}))}
  if (area==='diskussionen') return {...base,gemerkt:remembered(everything,e),abonniert:subscribed(everything,e),grund:textPart(e.grund,sign_from),zustimmung:e.zustimmung?.length?e.zustimmung:undefined,beitraege:section(e.beitraege,posts_from,me,kind,e.id,everything.profil?.botnamen),
    verlauf:e.verlauf.map(s=>({person:s.person,zeit:instant(s.zeit),schritt:s.ergebnis?'entschieden':s.abgeschlossen?'abgeschlossen':'wieder geöffnet',ergebnis:s.ergebnis,begruendung:s.grund})),
    folgen:{projekte:data.projekte.filter(p=>p.frage===e.id).map(p=>p.titel),aufgaben:data.aufgaben.filter(a=>a.frage===e.id).map(code)}}
  if (area==='artikel') {
    const number=revision??e.fassungen.length, f=e.fassungen[number-1]
    if (!f) throw new Notice(`Fassung ${number} gibt es nicht. Anzahl der Fassungen: ${e.fassungen.length}.`)
    return {...base,titel:f.titel,fassung:number,person:f.person,zeit:instant(f.zeit),stand:number===e.fassungen.length?state(e):undefined,...textPart(f.inhalt,sign_from),
      verlauf:e.fassungen.map((v,i)=>({fassung:i+1,person:v.person,zeit:instant(v.zeit)})).slice(-20),kommentare:section(e.kommentare||[],posts_from,me)}
  }
  if (area==='feedback') return {...base,...textPart(e.inhalt,sign_from),kommentare:section(e.kommentare,posts_from,me)}
  if (area==='teams') return {...base,projekte:data.projekte.filter(p=>p.team===e.id).map(p=>p.titel)}
  return {...base,kontakt:e.kontakt,projekte:data.projekte.filter(p=>p.person===e.name).map(p=>p.titel),
    offene_aufgaben:data.aufgaben.filter(a=>a.person===e.name && !a.fertig && a.status!=='abgelehnt').map(a=>({code:code(a),titel:a.titel}))}
}

export const ownMessages=({daten: data,ich: me})=>data.nachrichten.filter(n=>involved(n,me))
// A conversation belongs to exactly this set of people, regardless of sender and order.
// A bot can reply as a guest. Then only the named participants count.
export function round(n,me) {
  if (!Array.isArray(n.an)) return n.von===me?n.an:n.von
  return (n.bot==='gast'?n.an:[n.von,...n.an]).filter(name=>name!==me).sort()
}
export const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
export const unread=({daten: data,ich: me})=>data.nachrichten.filter(n=>n.an===me && n.von!==me && !n.gelesen.includes(me))
export function conversations(everything,origin) {
  const {ich: me}=everything, partner=new Map()
  for (const n of ownMessages(everything)) {
    const withParts=round(n,me), key=JSON.stringify(withParts), group=Array.isArray(withParts)
    const g=partner.get(key)||{mit: withParts,link:origin+'/os/nachrichten/'+(group?'gruppe-'+n.id:'mitglied-'+encodeURIComponent(withParts)),
      // For groups, MITTE OS only remembers how many messages someone has already seen.
      nachrichten:0,ungelesen:group?-(everything.profil.persoenlich?.gruppen?.[n.id]||0):0,zuletzt:0}
    g.nachrichten++
    if (group?n.von!==me:n.an===me && !n.gelesen.includes(me)) g.ungelesen++
    g.zuletzt=Math.max(g.zuletzt,n.zeit)
    partner.set(key,g)
  }
  return [...partner.values()].sort((a,b)=>b.zuletzt-a.zuletzt).map(g=>({...g,ungelesen:Math.max(0,g.ungelesen),zuletzt:instant(g.zuletzt)}))
}

export function search(everything,origin,search,selection) {
  const words=plain(search).split(/\s+/).filter(Boolean), match=[]
  const check=(area,e,texts,extra)=>{
    const content=texts.filter(Boolean), all=plain(content.join('\n'))
    if (!words.every(w=>all.includes(w))) return
    const source=content.find(t=>plain(t).includes(words[0])), place=plain(source).indexOf(words[0])
    const excerpt=source.slice(Math.max(0,place-60),place+140).replace(/\s+/g,' ').trim()
    match.push({bereich: area,...extra,auszug: excerpt,imTitel:words.every(w=>plain(title(e)??'').includes(w))})
  }
  for (const [area,collection] of Object.entries(areas)) {
    if (selection && !selection.includes(area)) continue
    for (const e of everything.daten[collection]) {
      const f=e.fassungen?.at(-1)
      check(area,e,[title(e),e.nummer && code(e),e.inhalt,e.ziel,e.grund,f?.inhalt,e.ort,e.beitrag,...(e.verlauf||[]).flatMap(s=>[s.ergebnis,s.grund]),
        ...deletions.vorhandene([...e.kommentare||[],...e.beitraege||[]]).map(b=>b.inhalt)],
        {id:e.nummer?code(e):e.id??e.name,titel:title(e),link:link(origin,area,e)})
    }
  }
  if (!selection || selection.includes('gespraeche')) for (const n of ownMessages(everything)) {
    check('gespraeche',{},[n.inhalt],{mit:round(n,everything.ich),von:n.von,zeit:instant(n.zeit)})
  }
  return match.sort((a,b)=>b.imTitel-a.imTitel).map(({imTitel: inTitle,...t})=>t)
}
