import { isDeepStrictEqual as equal } from 'node:util'

// Votes for and against are stored as names in separate lists.
export const voteFields=['zustimmung','ablehnung']

// Each person only sets or removes their own approval.
export function agreementValid(fresh,old,me) {
  const foreign=list=>list.filter(n=>n!==me)
  return equal(foreign(fresh),foreign(old)) && new Set(fresh).size===fresh.length
}

// The same rule applies in both directions. Nobody votes for and against at the same
// time.
export function votesValid(fresh,old,me) {
  return voteFields.every(field=>agreementValid(fresh?.[field]??[],old?.[field]??[],me)) &&
    !voteFields.every(field=>fresh?.[field]?.includes(me))
}

// Older interfaces do not yet know about votes against or approval of the original post.
export function supplementVotes(fresh,old,me) {
  if (!fresh || !old) return
  if (old.zustimmung) fresh.zustimmung??=old.zustimmung
  // A like from an older interface only replaces one's own vote against.
  if (old.ablehnung && fresh.ablehnung===undefined) {
    fresh.ablehnung=fresh.zustimmung?.includes(me)?old.ablehnung.filter(n=>n!==me):old.ablehnung
  }
  // After withdrawing, the server does not store an empty list.
  if (!old.ablehnung && fresh.ablehnung?.length===0) delete fresh.ablehnung
}

// For comparing the wording, the stored state of the votes counts.
export function withVotesOf(fresh,old) {
  const {ablehnung: rejection,...remainder}={...fresh,zustimmung:old.zustimmung}
  return old.ablehnung?{...remainder,ablehnung:old.ablehnung}:remainder
}

// The local service always receives all discussions at once.
export function agreementsValid(questions,previous,me) {
  const before=new Map(previous?.map(f=>[f.id,f]))
  return questions.every(f=>{
    const old=before.get(f.id), last=old?.verlauf.at(-1)
    // Reopening and approving can arrive in the same save.
    const done=(last?.ergebnis || last?.abgeschlossen) && f.verlauf.length===old.verlauf.length
    return [f,...f.beitraege].every((e,i)=>{
      const state=i?old?.beitraege[i-1]:old
      // Removing a comment removes its votes. The deletion itself is checked by the comment rules.
      if (i && e?.geloescht) return true
      supplementVotes(e,state,me)
      if (!done) return votesValid(e,state,me)
      return voteFields.every(field=>equal(e?.[field]??[],state?.[field]??[]))
    })
  })
}
