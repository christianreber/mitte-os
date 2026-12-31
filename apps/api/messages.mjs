import {poll} from './polls.mjs'
import { isDeepStrictEqual as equal } from 'node:util'
import { z } from 'zod'

const person=z.string().min(1).max(48)
// Old local direct messages do not have an ID yet.
export const message=z.strictObject({
  id:z.uuid().optional(),umfrage:poll.optional(),an:z.union([person,z.array(person).min(2)]),von:person,
  zeit:z.number().int().positive().max(8640000000000000),
  inhalt:z.string().min(1).max(100000),antwortAuf:z.uuid().optional(),anruf:z.literal('verpasst').optional(),
  // As a guest, a bot replies in a conversation without changing the people in it.
  bot:z.enum(['gast','mitglied']).optional(),gelesen:z.array(person).max(1)
})

// Only the service creates this message. Older revisions and AI apps show the text.
export const missedCall=(id,from,to,time)=>({id,an: to,von: from,zeit: time,inhalt:'Verpasster Anruf',anruf:'verpasst',gelesen:[]})

export const recipient=m=>Array.isArray(m.an)?m.an:[m.an]
export const involved=(m,me)=>m.von===me || recipient(m).includes(me)

const round=m=>[...new Set(m.bot==='gast'?recipient(m):[m.von,...recipient(m)])].sort()

// A reply always refers to a message of the same conversation.
function replyValid(m,messages) {
  if (!m.antwortAuf) return true
  const target=messages.find(n=>n.id===m.antwortAuf)
  return !!target && target.id!==m.id && !target.anruf && equal(round(target),round(m))
}

export function newMessageValid(m,me,accounts,messages=[]) {
  const to=recipient(m)
  const active=new Set(accounts.filter(k=>k.status==='aktiv').map(k=>k.name))
  return m.von===me && !m.anruf && !m.bot && !m.gelesen.length && !!m.inhalt.trim() && (!!m.id || to.length===1) &&
    new Set(to).size===to.length && to.every(n=>n!==me && active.has(n)) && replyValid(m,messages)
}

// The local preview stores one shared document. When writing back, hidden
// conversations stay unchanged in their original place.
export function localMessages(previous,entries,me,accounts) {
  const result=[]
  const ids=new Set(previous.map(m=>m.id))
  let index=0
  for (const old of previous) {
    if (!involved(old,me)) {
      result.push(old)
      continue
    }
    const m=entries[index++]
    if (!equal(m,old) && !(old.an===me && equal(m,{...old,gelesen:[me]}))) return null
    result.push(m)
  }
  for (const m of entries.slice(index)) {
    if (!message.safeParse(m).success || !newMessageValid(m,me,accounts,result) || (m.id && ids.has(m.id))) return null
    ids.add(m.id)
    result.push(m)
  }
  return result
}
