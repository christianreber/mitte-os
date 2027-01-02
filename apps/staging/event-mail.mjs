import {createHmac,randomUUID,timingSafeEqual} from 'node:crypto'
import {z} from 'zod'
import {calendar,setParticipation,eventLetter} from '../api/events.mjs'
import {assertThat} from './rules.mjs'
import {transaction} from './data.mjs'

const replyMissing=(t,id)=>t.zeiten.some((z,i)=>z>Date.now() && !t.antworten[id]?.[i])

// Only the latest invitation per event counts. Events without an explicit send job stay
// silent even after activation.
export function planEventMail(event,active,old) {
  delete event.post
  delete event.statusAb
  delete event.kalenderstand
  if (!active) return
  if (event.zeit && !event.abgesagt) event.kalenderstand=event.geaendert
  const onlyGuests=old && !event.abgesagt && old.zeit===event.zeit && old.folge===event.folge &&
    old.vorschlagsversion===event.vorschlagsversion
  // After changed proposals, write only to guests who still owe a response.
  const search=old && !event.zeit && !event.abgesagt
  const isOpen=event.kreis.filter(id=>(event.zeit || id!==event.von) &&
    (!search || onlyGuests || replyMissing(event,id)) &&
    (!onlyGuests || id===event.von || !old.kreis.includes(id) || old.post?.offen.includes(id)))
  // Anyone still waiting for the first invitation continues to
  // receive it.
  const timeChange=search?isOpen.filter(id=>old.kreis.includes(id) &&
    (!old.post?.offen.includes(id) || old.post.zeitwechsel?.includes(id))):[]
  // Cancellations contain only the previously known time, never new event data.
  const cancel={...old?.post?.absagen}
  for (const id of event.kreis) delete cancel[id]
  if (old?.zeit) for (const id of old.kreis) {
    if (!event.kreis.includes(id)) cancel[id]={zeit:old.zeit,folge:event.kalenderNr??event.folge}
  }
  isOpen.push(...Object.keys(cancel).map(Number))
  if (isOpen.length) event.post={offen: isOpen,ab:Date.now(),versuch:0,absagen: cancel,...onlyGuests && event.zeit && {aktualisierung:true},
    ...timeChange.length && {zeitwechsel: timeChange}}
}

// Batch responses in quick succession only for the organizer. A send already claimed
// must not delete responses that arrive later.
export function planReplyMail(fresh,old,account) {
  if (!old.kalenderstand || fresh.teilnahmen?.[account]?.wahl===old.teilnahmen?.[account]?.wahl) return
  fresh.statusAb??=Date.now()+30000
}

export function withoutMail({post: mails,statusAb: statusFrom,live,ausgeblendet: hidden,...event}) {
  return event
}

// The individual reply address stays stable across reschedules and cancellations.
// Delivery to this address alone does not authorize changing an event.
export function calendarRoute(t,account,mail,secret,base) {
  if (!t.zeit || !secret || secret.length<32) return
  const domain=base.startsWith('http://127.0.0.1:')?'antwort.example.org':'antwort.mitte.de'
  const identifier=createHmac('sha256',secret).update(JSON.stringify(['termin',t.id,account,mail.toLowerCase()])).digest('hex').slice(0,48)
  return (base==='https://mitte.de'?'l-':'t-')+identifier+'@'+domain
}

const feedback=z.strictObject({
  art:z.literal('termin'),id:z.uuid(),von:z.email(),ziel:z.email(),folge:z.number().int().nonnegative(),
  wahl:z.enum(['ja','vielleicht','nein']),zeit:z.number().int(),stand:z.number().int().positive()
})

export async function calendarMail(pool,mails,secret,base) {
  assertThat(secret?.length>=32 && typeof mails?.daten==='string' && typeof mails.signatur==='string' &&
    /^[a-f0-9]{64}$/.test(mails.signatur),403)
  const expected=createHmac('sha256',secret).update(mails.daten).digest()
  assertThat(timingSafeEqual(expected,Buffer.from(mails.signatur,'hex')),403)
  const m=feedback.parse(JSON.parse(mails.daten))
  const now=Date.now()
  assertThat(Math.abs(now-m.zeit)<300000 && m.stand<=now+300000,403)
  await transaction(pool,async db=>{
    const {rows:[line]}=await db.query('SELECT inhalt FROM mitte.termin WHERE id=$1 FOR UPDATE',[m.id])
    const t=line?.inhalt
    assertThat(t && !!t.live===(base==='https://mitte.de'),404)
    const {rows:[guest]}=await db.query('SELECT id FROM mitte.konto WHERE mail=$1 AND aktiv AND uid IS NOT NULL AND id=ANY($2::int[])',[m.von,t.kreis])
    assertThat(guest && calendarRoute(t,guest.id,m.von,secret,base)===m.ziel,403)
    // Repeated, outdated, and late deliveries are already done.
    if (t.von===guest.id || !t.zeit || t.abgesagt || m.folge!==(t.einladungen?.[guest.id]??t.folge) || t.zeit+t.dauer*60000<=now ||
        m.stand<Math.floor((t.terminstand??t.geaendert)/1000)*1000) return
    // The personal consequence was checked above. People invited later have their own
    // number.
    const fresh=setParticipation(t,guest.id,m.wahl,t.folge,now,m.stand)
    planReplyMail(fresh,t,guest.id)
    if (fresh!==t) await db.query('UPDATE mitte.termin SET inhalt=$2 WHERE id=$1',[t.id,fresh])
  })
}

async function claim(pool,live) {
  return transaction(pool,async db=>{
    const {rows:[line]}=await db.query(`SELECT inhalt FROM mitte.termin
      WHERE (inhalt ? 'post' OR inhalt ? 'statusAb') AND COALESCE((inhalt->>'live')::boolean,false)=$2
        AND COALESCE(inhalt#>>'{post,ab}',inhalt->>'statusAb')::bigint<=$1
      ORDER BY COALESCE(inhalt#>>'{post,ab}',inhalt->>'statusAb')::bigint LIMIT 1 FOR UPDATE SKIP LOCKED`,[Date.now(),live])
    if (!line) return
    const t=line.inhalt
    t.post??={offen:[t.von],aktualisierung:true,versuch:0}
    const mails=t.post
    const [target]=mails.offen
    if (target===t.von && t.statusAb!==undefined) {
      delete t.statusAb
      // The same UID and SEQUENCE, but a new timestamp for the status change.
      t.kalenderstand=Math.max(Date.now(),t.kalenderstand+1000)
    }
    mails.kennung=randomUUID()
    mails.ab=Date.now()+180000
    mails.versuch++
    await db.query('UPDATE mitte.termin SET inhalt=$2 WHERE id=$1',[t.id,t])
    const {rows:[guest]}=await db.query(`SELECT g.mail,v.name
      FROM mitte.konto g JOIN mitte.konto v ON v.id=$2
      WHERE g.id=$1 AND g.aktiv AND g.uid IS NOT NULL AND v.uid IS NOT NULL AND (v.aktiv OR $3)
      AND COALESCE(g.persoenlich#>'{mail,termin}','true'::jsonb)='true'::jsonb`,[target,t.von,!!t.abgesagt])
    const removed=mails.absagen?.[target]
    if (removed && !t.kreis.includes(target)) {
      return {t:{...t,...removed,abgesagt:true},ziel: target,gast: guest,entfernt:true}
    }
    const people=guest && target===t.von && t.zeit && !t.abgesagt
      ?(await db.query('SELECT id,name,mail FROM mitte.konto WHERE id=ANY($1::int[]) AND aktiv AND uid IS NOT NULL',[t.kreis])).rows:[]
    return {t,ziel: target,personen: people,gast:t.kreis.includes(target) && (t.zeit || target!==t.von) && guest}
  })
}

export function eventMail(pool,delivery,base,secret) {
  let run,again
  async function clear() {
    do {
      again=false
      if (!delivery.productive()) return
      const entry=await claim(pool,base==='https://mitte.de')
      if (!entry) continue
      again=true
      const {t,gast: guest,ziel: target}=entry
      const mails=t.post
      let failed=false
      const current=t.abgesagt || (t.zeit?t.zeit+t.dauer*60000:t.zeiten.at(-1))>Date.now()
      // The guest may already have answered everything since it was
      // queued.
      const timeChange=mails.zeitwechsel?.includes(target)
      if (guest && current && (!timeChange || replyMissing(t,target)) && delivery.erlaubt(guest.mail)) {
        try {
          const letter=eventLetter(t,base,guest.name,false,target===t.von,entry.entfernt,target===t.von && mails.aktualisierung,timeChange)
          const reply=calendarRoute(t,target,guest.mail,secret,base)
          await delivery.senden(guest.mail,letter.titel,letter.text,letter.html,{
            hinweis:true,antwort: reply,kalender:t.zeit?calendar(t,base,guest.mail,target,reply,false,entry.personen):undefined
          })
        } catch (error) {
          failed=true
          const status=error?.$metadata?.httpStatusCode
          console.error('Terminmail konnte nicht zugestellt werden.',mails.versuch,
            Number.isInteger(status)?'SES '+status:'Kein Statuscode')
        }
      }
      mails.ab=Date.now()
      if (failed && mails.versuch<5) mails.ab+=30000*mails.versuch
      else {
        mails.offen.shift()
        if (mails.absagen) delete mails.absagen[target]
        mails.versuch=0
      }
      // Overwrite neither parallel responses nor a new event revision.
      await pool.query(`UPDATE mitte.termin SET inhalt=CASE WHEN $3::jsonb IS NULL
        THEN inhalt-'post' ELSE jsonb_set(inhalt,'{post}',$3::jsonb) END
        WHERE id=$1 AND inhalt#>>'{post,kennung}'=$2`,
        [t.id,mails.kennung,mails.offen.length?JSON.stringify(mails):null])
    } while (again)
  }
  function trigger() {
    again=true
    run??=clear().catch(()=>console.error('Terminpost vorübergehend nicht erreichbar.')).finally(()=>{run=null})
    return run
  }
  trigger.warten=()=>run
  return trigger
}
