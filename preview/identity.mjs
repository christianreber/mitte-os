import {createHash,randomBytes,webcrypto} from 'node:crypto'

const token=()=>randomBytes(32).toString('base64url')
const digest=value=>createHash('sha256').update(value).digest('base64url')
const field=/^[\w-]{43}$/
const ttl=600_000

// This single-instance preview intentionally discards pending logins on restart.
// Only the public verification key is present in development.
export async function identity(publicKey,clock=Date.now) {
  const key=await webcrypto.subtle.importKey('spki',Buffer.from(publicKey,'base64url'),
    {name:'ECDSA',namedCurve:'P-256'},false,['verify'])
  const pending=new Map()
  function begin(next) {
    const now=clock()
    for (const [k,v] of pending) if (v.until<=now) pending.delete(k)
    if (pending.size>=4096) pending.delete(pending.keys().next().value)
    const state=token(),challenge=digest(state)
    pending.set(challenge,{next,until:now+ttl})
    return {state,challenge}
  }
  async function finish(state,proof) {
    if (typeof state!=='string' || typeof proof!=='string' || !field.test(state) || !/^[\w-]{80,640}\.[\w-]{86}$/.test(proof)) return null
    const challenge=digest(state),record=pending.get(challenge)
    if (!record || record.until<=clock() || record.subject) return null
    const [data,signature]=proof.split('.').map(value=>Buffer.from(value,'base64url'))
    const valid=await webcrypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,signature,data)
    if (!valid || pending.get(challenge)!==record || record.subject) return null
    let claim
    try {claim=JSON.parse(data.toString('utf8'))} catch {return null}
    const now=Math.floor(clock()/1000)
    if (claim?.iss!=='https://mitte.de' || claim.aud!=='https://dev.mitte.de' ||
        claim.challenge!==challenge || typeof claim.sub!=='string' || !field.test(claim.sub) ||
        !Number.isSafeInteger(claim.iat) || claim.iat>now+5 ||
        claim.exp!==claim.iat+60 || claim.exp<=now || record.until<=clock()) return null
    pending.delete(challenge)
    return {next:record.next,subject:claim.sub}
  }
  function invite(verified) {
    const {state,challenge}=begin(verified.next)
    pending.get(challenge).subject=verified.subject
    return state
  }
  function activate(state) {
    if (typeof state!=='string' || !field.test(state)) return null
    const id=digest(state),record=pending.get(id)
    if (!record?.subject || record.until<=clock()) return null
    pending.delete(id)
    return {subject:record.subject,next:record.next}
  }
  return {begin,finish,invite,activate}
}
