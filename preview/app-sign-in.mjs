import {createHash,randomBytes} from 'node:crypto'

// The app keeps the verifier. The browser only sees its S256 challenge and a
// short-lived return code, never the isolated account's credentials or ticket.
const valid=value=>typeof value==='string' && /^[\w-]{43}$/.test(value)

export function appSignIn(clock=Date.now) {
  const pending=new Map()
  function begin(params) {
    const challenge=params.get('code_challenge'),state=params.get('state')
    if (params.size!==2 || !valid(challenge) || !valid(state)) return null
    return {challenge,state}
  }
  function complete({subject,next:{challenge,state}}) {
    if (!valid(challenge) || !valid(state)) throw new Error('Invalid app return')
    const now=clock()
    for (const [k,v] of pending) if (v.until<=now) pending.delete(k)
    if (pending.size>=1024) pending.delete(pending.keys().next().value)
    const code=randomBytes(32).toString('base64url')
    pending.set(code,{subject,challenge,until:now+60_000})
    // The preview Worker only accepts relative redirects. Use a fixed app
    // link with a manual fallback on browsers that require a tap to open it.
    const nonce=randomBytes(24).toString('base64url')
    const html='<!doctype html><html lang="de"><meta charset="utf-8">'+
      '<meta name="viewport" content="width=device-width, initial-scale=1"><title>MITTE OS</title>'+
      '<a href="mitte-expo://dev-login/#state='+state+'&amp;code='+code+'">Zurück zu MITTE OS</a>'+
      '<script nonce="'+nonce+'">location.replace(document.links[0].href)</script></html>'
    return {html,nonce}
  }
  function exchange(form) {
    const code=form.get('code'),verifier=form.get('code_verifier')
    if (form.size!==2 || !valid(code) || !valid(verifier)) return null
    const record=pending.get(code)
    pending.delete(code)
    if (!record || record.until<=clock()) return null
    const digest=createHash('sha256').update(verifier).digest('base64url')
    return digest===record.challenge?record.subject:null
  }
  return {begin,complete,exchange}
}
