import {timingSafeEqual} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import {SessionError,uuid} from './sessions.mjs'

export function readInvites(path) {
  // Re-read on each decision and during the worker heartbeat. An atomic file
  // replacement revokes pilot access even when the owner has closed the app.
  return async()=>{
    try {
      const entries=Object.entries(JSON.parse(await readFile(path,'utf8')))
      if (entries.length<=20 && entries.every(([id,name])=>uuid.test(id) && typeof name==='string' && name.trim() && name.length<=80)) {
        return new Map(entries)
      }
    } catch { /* Missing or malformed configuration closes access. */ }
    return new Map()
  }
}

async function parseBody(req) {
  if (req.headers['content-type']?.split(';')[0]!=='application/json') throw new SessionError(415,'JSON erwartet.')
  let size=0
  const parts=[]
  for await (const part of req) {
    size+=part.length
    if (size>65536) throw new SessionError(413,'Zu viele Daten.')
    parts.push(part)
  }
  try {
    const body=JSON.parse(Buffer.concat(parts).toString())
    if (body && typeof body==='object' && !Array.isArray(body)) return body
  } catch { /* Never echo untrusted input. */ }
  throw new SessionError(400,'Ungültige Eingabe.')
}

export function managerServer(manager,token) {
  if (!/^[\w-]{32,128}$/.test(token??'')) throw new Error('Missing private service credential')
  const expected=Buffer.from('Bearer '+token)
  return createServer({requestTimeout:10000},async(req,res)=>{
    const reply=(status,data)=>{
      res.writeHead(status,{'content-type':'application/json','cache-control':'private, no-store'})
      res.end(JSON.stringify(data))
    }
    const supplied=Buffer.from(req.headers.authorization||'')
    if (supplied.length!==expected.length || !timingSafeEqual(expected,supplied)) return reply(401,{})
    const actor=req.headers['x-development-actor']
    if (typeof actor!=='string' || !uuid.test(actor)) return reply(403,{})
    const match=/^\/api\/entwicklung(?:\/(access|[a-f0-9-]{36}))?(?:\?(?:after=(\d{1,15})|image=(mobile|desktop)))?$/.exec(req.url)
    if (!match) return reply(404,{})
    const [,id,cursor,image]=match
    if (image && (!id || id==='access')) return reply(404,{})
    if (req.method!=='GET' && (req.method!=='POST' || cursor || image || id==='access')) return reply(405,{})
    try {
      const body=req.method==='POST'?await parseBody(req):undefined
      reply(200,await manager.request({actor,id,body,image,after:Number(cursor||0)}))
    } catch (error) {
      if (error instanceof SessionError) return reply(error.status,{error:error.message})
      reply(503,{error:'Dienst vorübergehend nicht verfügbar.'})
    }
  })
}
