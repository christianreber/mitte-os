import {mailTemplate,footer} from './mail-template.mjs'
import {randomUUID} from 'node:crypto'
import {z} from 'zod'
import {involved,recipient} from './messages.mjs'

const account=z.number().int().positive()
const time=z.number().int().positive().max(8640000000000)
const line=z.string().trim().min(1).max(160).regex(/^[^\p{Cc}]+$/u)
const distinct=list=>new Set(list).size===list.length
const place=z.discriminatedUnion('art',[
  z.strictObject({art:z.literal('livekit')}),
  z.strictObject({art:z.literal('adresse'),wert:line}),
  z.strictObject({art:z.literal('link'),wert:z.string().max(1000).refine(s=>{
    if (!/^https:\/\//i.test(s) || /[\s\p{Cc}]/u.test(s) || !URL.canParse(s)) return false
    const target=new URL(s)
    return target.protocol==='https:' && !target.username && !target.password
  })})
])
const source=z.strictObject({art:z.enum(['frage','aufgabe','wissen','chat']),id:z.string().regex(/^[a-z0-9-]{1,80}$/)})
const guestAccounts=z.array(account).max(500)
const guestList=guestAccounts.min(1).refine(distinct)
const suggestions=z.array(time).min(1).max(12).refine(distinct)
const plan=z.strictObject({
  vorgang:z.uuid().optional(),titel:line,quelle:source.optional(),ort: place,dauer:z.number().int().min(5).max(480),
  zeiten:suggestions,
  gaeste:guestList,
  alle:z.boolean().optional(),fest:z.boolean().optional()
})
const state={version:z.number().int().nonnegative()}
const choice=z.enum(['ja','vielleicht','nein'])
const replies=z.array(choice.nullable()).min(1).max(12)
const change=z.union([
  z.strictObject({aktion:z.literal('antwort'),...state,zeit: time,wahl: choice,vorher:choice.nullable()}),
  z.strictObject({aktion:z.literal('antwort'),...state,werte:replies,vorher:replies.nullable().optional()}),
  z.strictObject({aktion:z.literal('vorschlaege'),...state,zeiten:suggestions,gaeste:guestList.optional()}),
  z.strictObject({aktion:z.literal('teilnahme'),...state,folge:z.number().int().nonnegative(),
    wahl: choice,vorher:time.nullable()}),
  z.strictObject({aktion:z.literal('festlegen'),...state,zeit:time,ort: place,gaeste:guestAccounts.refine(distinct).optional()}),
  z.strictObject({aktion:z.literal('gaeste'),...state,gaeste:guestList}),
  z.strictObject({aktion:z.literal('ausblenden'),...state}),
  z.strictObject({aktion:z.literal('absagen'),...state})
])

function assertThat(ok,status=400) {
  if (!ok) throw Object.assign(new Error('Termin konnte nicht verarbeitet werden.'),{status})
}
function checkGuests({gaeste: guests,quelle: source,alle: all},me,data,members) {
  const active=new Map(members.filter(k=>k.status==='aktiv').map(k=>[k.konto,k.name]))
  assertThat(!guests.includes(me.id) && guests.every(k=>active.has(k)))
  if (all) assertThat(me.verwaltung && guests.length===active.size-1,403)
  if (active.size>2 && guests.length===active.size-1 && source?.art!=='chat') assertThat(me.verwaltung,403)
  if (source) {
    const field={frage:'fragen',aufgabe:'aufgaben',wissen:'dokumente',chat:'nachrichten'}[source.art]
    const entry=data?.[field]?.find(e=>e.id===source.id)
    assertThat(entry,404)
    if (source.art==='chat') {
      assertThat(!all && involved(entry,me.name),403)
      const round=[entry.von,...recipient(entry)]
      assertThat(guests.every(k=>round.includes(active.get(k))),403)
    }
  }
}

export function newEvent(input,me,data,members,now=Date.now()) {
  const p=plan.safeParse(input)
  assertThat(p.success)
  const {zeiten: times,gaeste: guests,titel: title,ort: place,dauer: duration,quelle: source}=p.data
  assertThat(!p.data.fest || times.length===1)
  assertThat(times.every(t=>t>now && t%60000===0))
  checkGuests(p.data,me,data,members)
  return {id:p.data.vorgang??randomUUID(),titel: title,quelle: source,ort: place,dauer: duration,zeiten:times.sort((a,b)=>a-b),
    ...p.data.fest && {zeit:times[0]},von:me.id,kreis:[me.id,...guests],antworten:{},version:0,folge:0,erstellt:now,geaendert:now}
}

// Availability during scheduling and committed attendance are separate decisions.
export function setParticipation(t,account,choice,sequence,now=Date.now(),stamp=now) {
  assertThat(t.kreis.includes(account),404)
  assertThat(account!==t.von,403)
  assertThat(t.zeit && !t.abgesagt && t.zeit+t.dauer*60000>now && t.folge===sequence,409)
  const old=t.teilnahmen?.[account]
  if (old && stamp<=old.stand) return t
  return {...t,version:t.version+1,teilnahmen:{...t.teilnahmen,[account]:{wahl: choice,stand:stamp}}}
}

export function changeEvent(t,input,account,now=Date.now(),context) {
  assertThat(t.kreis.includes(account),404)
  const command=change.safeParse(input)
  assertThat(command.success)
  const b=command.data
  if (b.aktion==='ausblenden') {
    const end=t.zeit?t.zeit+t.dauer*60000:t.zeiten.at(-1)
    assertThat(b.version===t.version && (t.abgesagt || now>=end),409)
    // Personal list changes leave the calendar sequence and pending mail untouched.
    return {...t,ausgeblendet:[...new Set([...(t.ausgeblendet??[]),account])]}
  }
  if (b.aktion==='teilnahme') {
    const old=t.teilnahmen?.[account]
    assertThat(b.version<=t.version && (b.vorher===(old?.stand??null) || old?.wahl===b.wahl),409)
    const refreshed=setParticipation(t,account,b.wahl,b.folge,now,Math.max(now,(old?.stand??0)+1))
    return old?.wahl===b.wahl?t:refreshed
  }
  assertThat(!t.abgesagt && b.version<=t.version,409)
  const fresh={...t,erstellt:t.erstellt??t.geaendert,version:t.version+1}
  if (b.aktion==='antwort') {
    // Older clients send positions. After a time change they are no longer unambiguous.
    assertThat(!t.zeit && b.version>=(t.vorschlagsversion??0) && t.zeiten.some(z=>z>now),409)
    const own=t.antworten[account]??null
    if (b.zeit) {
      const i=t.zeiten.indexOf(b.zeit)
      assertThat(i>=0 && b.zeit>now,409)
      const previous=own?.[i]??null
      if (previous===b.wahl) return t
      assertThat(b.vorher===previous,409)
      const values=t.zeiten.map((_,j)=>j===i?b.wahl:own?.[j]??null)
      return {...fresh,antworten:{...t.antworten,[account]:values}}
    }
    assertThat(b.version===t.version || JSON.stringify(b.vorher)===JSON.stringify(own),409)
    assertThat(b.werte.length===t.zeiten.length)
    assertThat(t.zeiten.every((z,i)=>z<=now || b.werte[i]!==null))
    fresh.antworten={...t.antworten,[account]:t.zeiten.map((z,i)=>z<=now?own?.[i]??null:b.werte[i])}
    return fresh
  }
  assertThat(b.version===t.version,409)
  assertThat(t.von===account,403)
  assertThat(!t.zeit || t.zeit+t.dauer*60000>now,409)
  if (b.gaeste) {
    assertThat(context?.profil.id===account,403)
    assertThat(t.zeit || b.gaeste.length)
    checkGuests({gaeste:b.gaeste,quelle:t.quelle?.art==='chat'?t.quelle:undefined},
      context.profil,context.daten,context.mitglieder)
    fresh.kreis=[account,...b.gaeste]
    for (const field of ['antworten','teilnahmen','einladungen']) {
      if (t[field]) fresh[field]=Object.fromEntries(Object.entries(t[field]).filter(([k])=>fresh.kreis.includes(Number(k))))
    }
  }
  const other=fresh.kreis.length!==t.kreis.length || fresh.kreis.some(k=>!t.kreis.includes(k))
  if (b.aktion==='vorschlaege') {
    assertThat(!t.zeit && t.zeiten.at(-1)>now,409)
    const times=b.zeiten.sort((a,b)=>a-b)
    assertThat(t.zeiten.every(z=>z>now || times.includes(z)),409)
    assertThat(times.every(z=>z%60000===0 && (z>now || t.zeiten.includes(z))) && times.at(-1)>now)
    assertThat(times.length!==t.zeiten.length || times.some((z,i)=>z!==t.zeiten[i]),409)
    // Responses belong to a time slot, even if a new row is inserted before it.
    const positions=times.map(z=>t.zeiten.indexOf(z))
    const replies={}
    for (const [k,old] of Object.entries(fresh.antworten)) {
      const values=positions.map(i=>old[i]??null)
      if (values.some(Boolean)) replies[k]=values
    }
    return {...fresh,zeiten: times,antworten: replies,vorschlagsversion:fresh.version,geaendert:now}
  }
  if (b.aktion==='gaeste') {
    assertThat(!t.zeit && t.zeiten.at(-1)>now && other,409)
    return {...fresh,geaendert:now}
  }
  if (b.aktion==='absagen') fresh.abgesagt=true
  else {
    // When only the guests change, the room and the other calendar invitations remain valid.
    if (b.zeit===t.zeit && b.ort.art===t.ort.art && b.ort.wert===t.ort.wert) {
      assertThat(other,409)
      fresh.kalenderNr=(t.kalenderNr??t.folge)+1
      fresh.terminstand=t.terminstand??t.geaendert
      fresh.einladungen??={}
      for (const k of b.gaeste) if (!t.kreis.includes(k)) fresh.einladungen[k]=fresh.kalenderNr
      return {...fresh,geaendert:now}
    }
    assertThat(b.zeit>now && b.zeit%60000===0)
    assertThat(t.zeit || t.zeiten.includes(b.zeit))
    if (t.zeit!==b.zeit) delete fresh.teilnahmen
    fresh.zeit=b.zeit
    fresh.ort=b.ort
  }
  if (t.zeit) fresh.folge=(t.kalenderNr??t.folge)+1
  delete fresh.kalenderNr
  delete fresh.terminstand
  delete fresh.einladungen
  fresh.geaendert=now
  return fresh
}

// Private invitations belong neither in the shared workspace nor in the MCP response.
export function localEvents(db) {
  db.exec('CREATE TABLE IF NOT EXISTS termine(id TEXT PRIMARY KEY, inhalt TEXT NOT NULL)')
  const read=db.prepare('SELECT inhalt FROM termine WHERE id=?')
  const list=db.prepare('SELECT inhalt FROM termine')
  const save=db.prepare('INSERT OR REPLACE INTO termine VALUES (?,?)')
  function fetchData(id,account) {
    const line=read.get(id)
    const t=line && JSON.parse(line.inhalt)
    assertThat(t?.kreis.includes(account),404)
    return t
  }
  const visible=({ausgeblendet: hidden,...event})=>event
  return {holen:(id,account)=>visible(fetchData(id,account)),
    raum:id=>JSON.parse(read.get(id)?.inhalt??'null'),
    liste:account=>list.all().map(z=>JSON.parse(z.inhalt)).filter(t=>t.kreis.includes(account) && !t.ausgeblendet?.includes(account)).map(visible),
    schreiben(id,command,profile,data,members) {
      db.exec('BEGIN IMMEDIATE')
      try {
        const t=id?changeEvent(fetchData(id,profile.id),command,profile.id,Date.now(),{profil: profile,daten: data,mitglieder: members}):newEvent(command,profile,data,members)
        if (!id && read.get(t.id)) {
          const old=fetchData(t.id,profile.id)
          assertThat(old.von===profile.id,409)
          db.exec('COMMIT')
          return visible(old)
        }
        save.run(t.id,JSON.stringify(t))
        db.exec('COMMIT')
        return visible(t)
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    }
  }
}

export function eventLetter(t,base,organisator,preview=false,own=false,removed=false,update=false,timeChange=false) {
  const title=update?'Gästeliste aktualisiert':t.abgesagt?'Abgesagt':!t.zeit?(timeChange?'Zeiten geändert':'Termin finden'):t.folge?'Termin geändert':own?'Dein Termin':'Einladung'
  const video=t.zeit && !t.abgesagt && t.ort.art==='livekit'
  const target=base+'/os/termine'+(removed?'':'/'+t.id)
  const reply=t.zeit && !own && !t.abgesagt
  const time=ms=>new Date(ms).toLocaleString('de-DE',{dateStyle:'full',timeStyle:'short',timeZone:'Europe/Berlin'})
  const who=own?'Du hast':organisator+' hat'
  const introduction=update?'Die Gästeliste oder eine Antwort hat sich geändert. Die Uhrzeit bleibt gleich.':removed?'Deine Einladung zu diesem Termin wurde zurückgezogen.':t.abgesagt?who+' das Treffen abgesagt.':t.zeit
    ?who+(t.folge?' den Termin geändert.':' den Termin festgelegt.'):timeChange?organisator+' hat die Zeitvorschläge geändert. Antworten auf unveränderte Zeiten bleiben erhalten. Zu mindestens einer Zeit fehlt deine Antwort noch.':organisator+' möchte wissen, wann du Zeit hast.'
  const paragraphs=t.abgesagt?[]:[
    ...t.zeit?[time(t.zeit)]:t.zeiten.map(time),
    t.dauer+' Minuten · Berliner Zeit',
    t.ort.art==='livekit'?'MITTE Video · Der Raum öffnet 15 Minuten vor Beginn.':t.ort.wert,
    ...own && t.zeit && !update?['Du hast bereits zugesagt. Fehlt der Eintrag in deinem Kalender? Öffne den Termin und wähle „In Kalender eintragen“.']:[],
    ...reply?['Alle Eingeladenen sehen deine Antwort in MITTE OS. Bei aktivierten Terminmails erhält die Organisation auch eine Kalenderaktualisierung.']:[]
  ]
  const label=removed?'Alle Termine':reply?'Zu- oder absagen':t.zeit||t.abgesagt?'Termin ansehen':'Verfügbarkeit angeben'
  const extra=video?{ziel:base+'/os/konferenz/'+t.id,label:'Zum Videoanruf'}:null
  const end=footer(base,preview?'Vorschau. Diese E-Mail wurde nicht versendet.':
    own?'Du erhältst diese Nachricht, weil du das Treffen in MITTE OS organisierst.':
    'Du erhältst diese Nachricht als Gast eines Treffens in MITTE OS.')
  return {titel:(removed?'Einladung zurückgezogen':title)+' · '+t.titel,
    text:[t.titel,introduction,...paragraphs,label+' → '+target,...extra?[extra.label+' → '+extra.ziel]:[],end.text].join('\n\n'),
    html:mailTemplate({titel: title,textlogo:!!t.zeit,rubrik:title,ueberschrift:t.titel,einleitung: introduction,absaetze: paragraphs,aktion:{ziel: target,label},zusatz: extra,ende: end})}
}

export function eventPreview(t,base,organisator,account) {
  return eventLetter(t,base,organisator,true,t.von===account && !!t.zeit).html
}

const date=ms=>new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g,'')
const value=s=>s.replace(/[\\;,]/g,'\\$&').replace(/\r?\n/g,'\\n')
// Calendar lines may be at most 75 bytes long, even with umlauts.
function fold(s) {
  let line='',done=''
  for (const sign of s) {
    if (Buffer.byteLength(line+sign)>75) { done+=line+'\r\n'; line=' ' }
    line+=sign
  }
  return done+line
}
// The organizer's personal invitation also lists the current guests. An
// importable copy without an invitation remains free of attendee addresses.
function participantRow(t,id,mail,name,reply=false) {
  const status=t.von===id?'ACCEPTED':({ja:'ACCEPTED',nein:'DECLINED',vielleicht:'TENTATIVE'})[t.teilnahmen?.[id]?.wahl]??'NEEDS-ACTION'
  const request=reply && !t.abgesagt && status==='NEEDS-ACTION'
  const display=name?';CN="'+name.replace(/[\p{Cc}"]/gu,' ').trim()+'"':''
  return 'ATTENDEE'+display+';ROLE=REQ-PARTICIPANT;PARTSTAT='+status+';RSVP='+(request?'TRUE':'FALSE')+':mailto:'+mail
}

export function calendar(t,base,mail,account,replyAddress,entry=false,people=[]) {
  assertThat(t.zeit,409)
  const target=base+'/os/termine/'+t.id
  const place=t.ort.art==='livekit'?base+'/os/konferenz/'+t.id:t.ort.wert
  const cancellation=t.abgesagt
  assertThat(z.email().safeParse(mail).success && (!replyAddress || z.email().safeParse(replyAddress).success))
  const own=t.von===account
  const participant=[participantRow(t,account,mail,null,!!replyAddress)]
  if (own && !cancellation && !entry) {
    const guests=new Map(people.map(p=>[p.id,p]))
    for (const id of t.kreis) {
      const guest=guests.get(id)
      if (id!==account && guest && z.email().safeParse(guest.mail).success) {
        participant.push(participantRow(t,id,guest.mail,guest.name))
      }
    }
  }
  return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//MITTE//Termine//DE',
    ...entry?[]:['METHOD:'+(cancellation?'CANCEL':'REQUEST')],'BEGIN:VEVENT','UID:'+t.id+'@mitte.de','CLASS:PRIVATE',
    'SEQUENCE:'+(t.einladungen?.[account]??t.folge),'DTSTAMP:'+date(own?(t.kalenderstand??t.geaendert):t.geaendert),'DTSTART:'+date(t.zeit),
    'DTEND:'+date(t.zeit+t.dauer*60000),'SUMMARY:'+value(t.titel),
    ...entry?[]:['ORGANIZER;CN=MITTE:mailto:'+(replyAddress??'updates@mitte.de'),...participant],
    'STATUS:'+(cancellation?'CANCELLED':'CONFIRMED'),
    ...cancellation?[]:['LOCATION:'+value(place),'DESCRIPTION:'+value('Termindetails und Antworten in MITTE OS → '+target)],
    'END:VEVENT','END:VCALENDAR',''].map(fold).join('\r\n')
}
