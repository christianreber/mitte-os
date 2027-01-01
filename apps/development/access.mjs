import {createHmac,randomUUID,timingSafeEqual} from 'node:crypto'
import {once} from 'node:events'
import {createServer} from 'node:http'
import {effective} from '../staging/consent.mjs'
import {uuid} from './sessions.mjs'

const endpoint='/development/access'
const signature='x-development-signature'
const deadline=1000
const validKey=key=>typeof key==='string' && /^[\w-]{32,128}$/.test(key)

// An unrelated process reusing a closed loopback port must neither learn the
// service key nor be able to grant access. Bind each answer to a fresh request.
function sign(key,direction,text) {
  return createHmac('sha256',key).update(direction+'\n').update(text).digest('base64url')
}

function authentic(expected,received) {
  const value=Buffer.from(received??'')
  return value.length===expected.length && timingSafeEqual(Buffer.from(expected),value)
}

async function read(stream) {
  const parts=[]
  let size=0
  for await (const chunk of stream) {
    size+=chunk.length
    if (size>1024) throw new Error('Invalid access response')
    parts.push(chunk)
  }
  return Buffer.concat(parts).toString('utf8')
}

// The fixture supervisor owns this listener independently of the web server.
// Only synthetic UUIDs cross the boundary. Login sessions do not affect jobs.
export async function startAccess(pool,key) {
  const {database,host}=pool.options
  if (!validKey(key) || !host?.startsWith('/') || !/^mitte_test_[a-f0-9]{32}$/.test(database)) {
    throw new Error('Expected an isolated preview database and private access key')
  }
  const {rows:[db]}=await pool.query("SELECT current_database() AS name,current_setting('listen_addresses') AS listen")
  if (db.name!==database || db.listen) throw new Error('Expected a socket-only preview database')
  const server=createServer({requestTimeout:3000},async(req,res)=>{
    res.setHeader('cache-control','private, no-store')
    const deny=status=>res.writeHead(status).end()
    if (req.method!=='POST' || req.url!==endpoint) return deny(404)
    try {
      const body=await read(req)
      if (!authentic(sign(key,'request',body),req.headers[signature])) return deny(403)
      const {challenge,actors}=JSON.parse(body)
      if (!uuid.test(challenge) || !Array.isArray(actors) || actors.length>20 ||
          !actors.every(id=>typeof id==='string' && uuid.test(id))) return deny(400)
      const {rows}=await pool.query(`SELECT uid,teilnahme->'meinungen'->-1 AS decision
        FROM mitte.konto WHERE uid=ANY($1::uuid[]) AND aktiv AND mail LIKE '%@example.org'`,[actors])
      const allowed=rows.filter(row=>effective(row.decision)).map(row=>row.uid)
      const answer=JSON.stringify({challenge,allowed})
      res.writeHead(200,{'content-type':'application/json',[signature]:sign(key,'response',answer)})
      res.end(answer)
    } catch { deny(503) }
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  return server
}

// No positive cache. Losing the authority also withdraws running jobs at the
// next heartbeat. A response that missed its deadline cannot authorize a save.
export function liveInvites(readInvites,{origin,token}) {
  const port=/^http:\/\/127\.0\.0\.1:([1-9]\d{0,4})$/.exec(origin)?.[1]
  if (!port || Number(port)>65535 || !validKey(token)) throw new Error('Expected a private access authority')
  return async()=>{
    try {
      const people=await readInvites()
      if (!people.size) return new Map()
      const challenge=randomUUID()
      const body=JSON.stringify({challenge,actors:[...people.keys()]})
      const start=performance.now()
      const response=await fetch(origin+endpoint,{
        method:'POST',body,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(deadline),
        headers:{'content-type':'application/json',[signature]:sign(token,'request',body)}
      })
      if (response.status!==200) {
        await response.body?.cancel()
        return new Map()
      }
      const text=await read(response.body)
      if (performance.now()-start>=deadline || !authentic(sign(token,'response',text),response.headers.get(signature))) return new Map()
      const answer=JSON.parse(text)
      if (answer.challenge!==challenge || !Array.isArray(answer.allowed) ||
          !answer.allowed.every(id=>people.has(id))) return new Map()
      return new Map([...people].filter(([id])=>answer.allowed.includes(id)))
    } catch { return new Map() }
  }
}
