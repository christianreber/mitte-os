import {randomUUID} from 'node:crypto'
import {RoomServiceClient} from 'livekit-server-sdk'
import {accessCard} from './conference.mjs'

const ringDuration=45000
// The caller's room page polls every two seconds. If the caller closes the tab while it
// is still loading, it should not keep ringing until the end.
const callDeadline=15000
// Even in the background, a connected room page reports in at least once a minute.
const connectionDeadline=120000
const followUp=60000
const waitTime=25000

export const callPath=/^\/api\/anrufe(?:\/([a-f0-9-]{36})(?:\/(einlass|beenden))?)?$/

function assertThat(ok,status) {
  if (!ok) throw Object.assign(new Error('Anruf nicht verfügbar.'),{status})
}

// Direct calls between two members. Like the waiting area, they only live in the
// memory of the single web instance. Only an unanswered call leaves a message in the
// chat via "verpasst".
export function calls(access,person,service,missed) {
  if (!access) return
  const live=service??new RoomServiceClient(access.url.replace(/^ws/,'http'),access.key,access.secret,{requestTimeout:4})
  const all=new Map(),waiting=new Map()
  let closed=false
  const room=a=>'anruf-'+a.id
  const involved=(a,account)=>a.von.id===account || a.an.id===account
  const running=account=>[...all.values()].find(a=>a.status!=='beendet' && involved(a,account))
  const ringing=account=>[...all.values()].find(a=>a.status==='klingelt' && a.an.id===account)

  function wake(account) {
    for (const done of [...waiting.get(account)??[]]) done()
  }
  function deadline(a,duration,expiry) {
    clearTimeout(a.uhr)
    a.uhr=setTimeout(expiry,duration).unref()
  }
  function closeEntry(a,reason) {
    if (a.status==='beendet') return
    a.status='beendet'
    a.grund=reason
    deadline(a,followUp,()=>all.delete(a.id))
    wake(a.an.id)
    if (reason==='verpasst') Promise.resolve().then(()=>missed?.(a.von.id,a.an.id,Date.now())).catch(()=>
      console.warn('Ein verpasster Anruf konnte nicht im Chat vermerkt werden.'))
    // Anyone still connected learns of the end immediately through the
    // video service.
    live.deleteRoom(room(a)).catch(error=>{
      if (error.code!=='not_found') console.warn('Das sofortige Ende des Anrufs konnte nicht bestätigt werden.')
    })
  }
  function alive(a,account) {
    if (a.status==='verbunden') deadline(a,connectionDeadline,()=>closeEntry(a,'aufgelegt'))
    if (a.status==='klingelt' && a.von.id===account) {
      deadline(a,Math.max(0,Math.min(callDeadline,a.beginn+ringDuration-Date.now())),()=>closeEntry(a,'verpasst'))
    }
  }
  function fetchData(id,account) {
    const a=all.get(id)
    assertThat(a && involved(a,account),404)
    return a
  }
  const view=a=>({id:a.id,von:a.von.id,an:a.an.id,beginn:a.beginn,status:a.status,...(a.grund?{grund:a.grund}:{})})

  async function launch(profile,to) {
    assertThat(!profile.freigabe,403)
    assertThat(Number.isSafeInteger(to) && to>0 && to!==profile.id,400)
    const target=await person(to)
    assertThat(target,404)
    // If two people call each other at the same time, they meet in the first
    // call.
    const toward=ringing(profile.id)
    if (toward?.von.id===to) return {id:toward.id,status:'klingelt'}
    if (running(profile.id)) return {status:'belegt'}
    if (running(to)) return {status:'besetzt'}
    assertThat(!closed && all.size<500,429)
    const a={id:randomUUID(),von:{id:profile.id,name:profile.name},an:{id:to,name:target.name},beginn:Date.now(),status:'klingelt'}
    all.set(a.id,a)
    alive(a,profile.id)
    wake(to)
    return {id:a.id,status:a.status}
  }

  // The response comes immediately if the browser knows a different state, otherwise
  // only on a change. This way it rings without delay and without constant polling.
  function incoming(account,known,abort) {
    const state=()=>{
      const a=ringing(account)
      return {anruf:a?{id:a.id,von:a.von.id,name:a.von.name}:null}
    }
    if (closed || abort?.aborted || (state().anruf?.id??'')!==(known??'')) return Promise.resolve(state())
    return new Promise(resolve=>{
      const list=waiting.get(account)??new Set()
      waiting.set(account,list)
      function done() {
        clearTimeout(clock)
        abort?.removeEventListener('abort',done)
        list.delete(done)
        if (!list.size && waiting.get(account)===list) waiting.delete(account)
        resolve(state())
      }
      const clock=setTimeout(done,waitTime).unref()
      abort?.addEventListener('abort',done,{once:true})
      list.add(done)
      // Multiple devices are common, an unlimited number of open requests
      // is not.
      if (list.size>12) list.values().next().value()
    })
  }

  async function admission(id,profile) {
    assertThat(!profile.freigabe,403)
    const a=fetchData(id,profile.id)
    assertThat(a.status!=='beendet',409)
    if (a.status==='klingelt' && a.an.id===profile.id) {
      a.status='verbunden'
      wake(a.an.id)
    }
    alive(a,profile.id)
    return accessCard(room(a),profile,access,120)
  }
  function state(id,account) {
    const a=fetchData(id,account)
    alive(a,account)
    return view(a)
  }
  function finish(id,account) {
    const a=fetchData(id,account)
    closeEntry(a,a.status==='verbunden'?'aufgelegt':a.an.id===account?'abgelehnt':'verpasst')
    return view(a)
  }
  // When the service stops, open requests must not delay the shutdown.
  function stop() {
    closed=true
    for (const account of [...waiting.keys()]) wake(account)
  }
  const people=(id,account)=>{
    const a=all.get(id)
    return a && involved(a,account)?[a.von.id,a.an.id]:undefined
  }
  return {starten: launch,incoming,einlass: admission,stand: state,beenden: finish,personen: people,stoppen: stop}
}
