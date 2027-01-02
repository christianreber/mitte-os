import {randomUUID,timingSafeEqual} from 'node:crypto'
import {isIP} from 'node:net'
import {assertThat} from './rules.mjs'

// The forwarding sets these two fields itself. Public headers or the
// address of the last proxy alone do not prove origin.
export function visitor(req,key) {
  if (!key) return req.socket.remoteAddress
  const proof=Buffer.from(req.headers['x-mitte-herkunft']||'')
  const expected=Buffer.from(key)
  assertThat(expected.length>=32 && proof.length===expected.length && timingSafeEqual(proof,expected),403)
  const ip=req.headers['x-mitte-besucher']
  return isIP(ip||'')?ip:req.socket.remoteAddress
}

export function log(req,error,testMode) {
  const reference=randomUUID()
  const route=req.url.split('?')[0]
  const operation=route==='/api/stand'?(req.method==='PUT'?'Speichern':'Lesen'):
    route.startsWith('/api/bilder/')?'Anhang':route.startsWith('/api/bewerb')?'Bewerbung':
    route.startsWith('/gesundheit')?'Betriebsprüfung':route.startsWith('/oauth/') || route==='/mcp'?'MCP':
    route.startsWith('/api/')?'Schnittstelle':route.startsWith('/os/')?'Arbeitsbereich':'Website oder Konto'
  const kind=['StorageApiError','StorageUnknownError','TypeError','ZodError','AuthApiError','TimeoutError','AbortError'].includes(error.name)
    ?error.name:error.name==='error'?'Datenbank':'Fehler'
  console.error(JSON.stringify({referenz: reference,umgebung:testMode?'Staging':'Produktion',vorgang: operation,art: kind,status:503}))
  return reference
}

export function waitTimes() {
  const attempts=new Map()
  return async function attempt(identifier,action) {
    const now=Date.now()
    for (const [k,v] of attempts) if (now>=v.bis) attempts.delete(k)
    const v=attempts.get(identifier)
    if (v?.frei>now) throw Object.assign(new Error('Wartezeit'),{status:429,sekunden:Math.ceil((v.frei-now)/1000)})
    try {
      const reply=await action()
      attempts.delete(identifier)
      return reply
    } catch (e) {
      if (e.status===401 && attempts.size<10000) {
        const n=(attempts.get(identifier)?.n||0)+1
        const time=Date.now()
        attempts.set(identifier,{n,bis:time+600000,frei:time+(n<3?0:Math.min(60000,2000*2**(n-3)))})
      }
      throw e
    }
  }
}
