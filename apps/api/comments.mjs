import { isDeepStrictEqual as equal } from 'node:util'
import { withVotesOf } from './agreement.mjs'
import deletions from '../web/deleted.js'

// As with direct links, the first reply counts as 1. Posts are only appended.
export function replyReferenceValid(post,index) {
  const nr=post.antwortAuf
  return nr===undefined || (Number.isSafeInteger(nr) && nr>0 && nr<=index)
}

// Author and time stay unchanged on every correction. The
// votes are checked independently of that.
export function commentValid(old,fresh,me) {
  if (equal(old,fresh)) return true
  return !old.geloescht && old.person===me && typeof fresh?.inhalt==='string' && !!fresh.inhalt.trim() &&
    fresh.inhalt.length<=100000 && fresh.inhalt!==old.inhalt &&
    equal(fresh,{...old,inhalt:fresh.inhalt,bearbeitet:true})
}

// Every member deletes their own comments, only admins delete all others. AI apps with
// web approval may not delete anything. Only the position of the comment remains.
export function deletionValid(old,fresh,profile) {
  return !old.geloescht && fresh?.geloescht===true && !profile.freigabe &&
    (profile.verwaltung===true || old.person===profile.name) && equal(fresh,deletions.leeren(old))
}

// The correction leaves votes, replies, and earlier decisions untouched.
export function openingPostValid(old,fresh,me) {
  if (!old) return fresh.bearbeitet===undefined
  if (fresh.person!==old.person || fresh.projekt!==old.projekt || fresh.vorstellung!==old.vorstellung) return false
  if (fresh.titel===old.titel && fresh.grund===old.grund) return fresh.bearbeitet===old.bearbeitet
  if (old.umfrage || old.beitraege.some(b=>b.umfrage)) return false
  const end=old.verlauf.at(-1)
  return old.person===me && !end?.abgeschlossen && !end?.ergebnis &&
    typeof fresh.titel==='string' && !!fresh.titel.trim() && fresh.titel.length<=160 &&
    typeof fresh.grund==='string' && fresh.grund.length<=100000 && (!old.vorstellung || !!fresh.grund.trim()) &&
    equal(fresh,{...old,titel:fresh.titel,grund:fresh.grund,bearbeitet:true})
}

// The local preview also stores older sample data as a complete list.
export function localCommentsValid(old,fresh,me,administration=false) {
  if (fresh.fragen?.some(f=>!f.beitraege.every(replyReferenceValid))) return false
  if (!old) return true
  const previousQuestions=new Map(old.fragen?.map(f=>[f.id,f]))
  for (const f of fresh.fragen||[]) {
    if (!openingPostValid(previousQuestions.get(f.id),f,me)) return false
  }
  for (const area of ['fragen','aufgaben','feedback','dokumente']) {
    const discussion=area==='fragen'
    const field=discussion?'beitraege':'kommentare'
    const current=new Map(fresh[area]?.map(e=>[e.id,e]))
    for (const previous of old[area]||[]) {
      const now=current.get(previous.id)
      const end=discussion && previous.verlauf.at(-1)
      const to=end?.abgeschlossen || end?.ergebnis
      const before=previous[field]||[], afterwards=now?.[field]||[]
      if (before.length>afterwards.length || (to && before.length!==afterwards.length)) return false
      for (const [i,k] of before.entries()) {
        const n=afterwards[i]
        if (equal(k,n)) continue
        if (n?.geloescht) {
          if ((to && !administration) || !deletionValid(k,n,{name:me,verwaltung: administration})) return false
          continue
        }
        if (to) return false
        if (!commentValid(k,discussion?withVotesOf(n,k):n,me)) return false
      }
      if (afterwards.slice(before.length).some(k=>k?.person!==me || k.geloescht)) return false
    }
  }
  return true
}
