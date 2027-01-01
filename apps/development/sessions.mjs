import {createHash,randomUUID} from 'node:crypto'

export const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
const revision=/^[a-f0-9]{40}$/
const provider='OpenCode · Testmodell'
const connectionDuration=15*60*1000
const maxRequests=3
const plan='Ich ergänze vor der siebenstelligen ID „Ausgangscommit“ und prüfe das Ergebnis isoliert. Die vollständige ID bleibt zum Kopieren erhalten. Das Testmodell führt nur diese Änderung aus.'
const conflict='Der Stand hat sich geändert. Bitte neu laden.'
const denied='Kein Zugriff auf diese Session.'
const running=session=>['queued','running','stopping'].includes(session.status)

export class SessionError extends Error {
  constructor(status,message) { super(message); this.status=status }
}

function check(condition,status=400,message='Bitte prüfe deine Eingaben.') {
  if (!condition) throw new SessionError(status,message)
}

function input(value,max) {
  check(typeof value==='string' && value.trim() && value.length<=max && !value.includes('\0'))
  return value.trim()
}

function record(session,message,status=session.status) {
  session.status=status
  session.events.push({id:session.events.length+1,message})
}

function summary(session,actor) {
  const {id,baseCommit,status,updatedAt,candidateCommit}=session
  const owned=session.owner===actor
  const topic=session.prompt.replace(/\s+/g,' ')
  const label=topic.includes('Ausgangscommit')?'Ausgangscommit anzeigen':
    topic.length>60?topic.slice(0,59)+'…':topic
  const title=owned?label:'MITTE OS · Geteilte Änderung'
  return {id,title,baseCommit,status,updatedAt,candidateCommit,owned}
}

// Return an explicit projection. In particular, a review never includes the
// prompt, tool events, other invitees, owner credentials or internal flags.
function detail(session,actor,after=0) {
  const result=summary(session,actor)
  const {prompt,plan,events,sharedWith,comments,patch,tests,preview}=session
  if (result.owned) Object.assign(result,{prompt,plan,sharedWith,events:events.filter(e=>e.id>after),modelRequests:session.modelRequests??0})
  else result.events=[]
  return {...result,comments,patch,tests,preview}
}

function visible(session,actor,people) {
  return session && people.has(session.owner) && (actor===session.owner || session.sharedWith.includes(actor))
}

function validResult(result) {
  return result && revision.test(result.candidateCommit) && typeof result.patch==='string' &&
    result.patch.length>0 && result.patch.length<=100000 && Array.isArray(result.tests) && result.tests.length>0 &&
    result.tests.length<=30 && result.tests.every(line=>typeof line==='string' && line.length<=1000) &&
    (result.preview===undefined || typeof result.preview==='string' && result.preview.length<=16000)
}

// The advisory lock in openStore makes this the only writer. Serialize short
// decisions, never the worker itself. A stop and a result cannot both win.
export async function createManager({store,invites,baseCommit,runWorker,stopWorker,timeoutMs=90000,now=Date.now}) {
  check(revision.test(baseCommit) && timeoutMs>0 && timeoutMs<=90000)
  let tail=Promise.resolve(),closed=false
  const jobs=new Map(),terminations=new Map()
  function serialize(task) {
    const result=tail.then(task)
    tail=result.catch(()=>{})
    return result
  }

  // Docker may take seconds to confirm removal. Other owners must still be
  // able to read, start and stop jobs while this slot remains reserved.
  function cleanup(id) {
    if (!terminations.has(id)) {
      const confirmed=stopWorker(id).then(()=>serialize(async()=>{
        const session=await store.read(id)
        if (!running(session)) return
        record(session,'Worker beendet. Es wurden keine Ergebnisse übernommen.',session.stopReason || 'interrupted')
        await store.save(session)
      })).finally(()=>terminations.delete(id))
      terminations.set(id,confirmed)
    }
    return terminations.get(id)
  }

  // A crash between dispatch and completion must not start another paid job.
  // Keep the slot occupied (and fail startup) unless termination is confirmed.
  for (const session of await store.active()) await cleanup(session.id)
  await store.expire()

  async function stop(session,reason,message) {
    if (session.status==='stopping') return
    record(session,message,'stopping')
    session.stopReason=reason
    await store.save(session)
    jobs.get(session.id)?.controller.abort()
  }

  async function connection(actor) {
    const {revision=0,expires}=await store.connection(actor)??{}
    if (!expires) return {status:'disconnected',revision,maxRequests}
    const remainingMs=Math.max(0,Math.min(connectionDuration,expires.getTime()-now()))
    return {status:remainingMs?'connected':'expired',revision,maxRequests,expiresAt:expires.toISOString(),remainingMs}
  }

  // Persist every observed loss of access, even if a new grant arrives
  // before the next heartbeat. A disconnected viewer is still eligible.
  async function eligible() {
    const people=await invites()
    await store.revokeAbsent([...people.keys()])
    return people
  }

  // An approval belongs to a particular grant. Reconnecting, including
  // from another tab, can never authorize an existing worker again.
  async function authorized(session,people) {
    if (session.status==='stopping') return false
    const grant=await connection(session.owner)
    if (!people.has(session.owner)) await stop(session,'stopped','Pilotzugriff entzogen.')
    else if (grant.status==='expired') await stop(session,'stopped','Die Modellverbindung ist abgelaufen.')
    else if (grant.status!=='connected' || session.connectionRevision!==grant.revision) {
      await stop(session,'stopped','Die Modellverbindung wurde getrennt.')
    } else return true
    return false
  }

  async function reconcile() {
    const people=await eligible()
    for (const session of await store.active()) {
      if (!jobs.has(session.id)) cleanup(session.id).catch(()=>{ /* Retry on the next heartbeat. */ })
      else await authorized(session,people)
    }
  }
  const monitor=setInterval(()=>serialize(reconcile).catch(()=>abortAll()),1000)
  const expiry=setInterval(()=>serialize(store.expire).catch(()=>abortAll()),60000)
  function abortAll() {
    for (const job of jobs.values()) job.controller.abort()
  }

  async function execute(id,controller) {
    const {signal}=controller
    const timeout=setTimeout(()=> {
      controller.abort()
      serialize(async()=>{
        const session=await store.read(id)
        if (running(session)) await stop(session,'interrupted','Zeitlimit erreicht.')
      }).catch(()=>abortAll())
    },timeoutMs)
    try {
      const current=await serialize(async()=>{
        const session=await store.read(id)
        if (session.status!=='queued' || !await authorized(session,await eligible()) || signal.aborted) return
        record(session,'OpenCode startet in einem isolierten Worker.','running')
        await store.save(session)
        return session
      })
      if (!current) return
      signal.throwIfAborted()
      // Termination must reach the container even if the SDK never settles.
      const cancelled=new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}))
      const work=runWorker({sessionId:id,baseCommit:current.baseCommit,prompt:current.prompt,signal,
        // The adapter gets this job-specific callback, never a user ID,
        // credential or caller-selected destination. Charge before dispatch.
        authorizeModel:({signal:requestSignal})=>serialize(async()=>{
          signal.throwIfAborted()
          requestSignal.throwIfAborted()
          const session=await store.read(id)
          check(session.status==='running' && await authorized(session,await eligible()),403,denied)
          if (session.modelRequests>=maxRequests) {
            await stop(session,'stopped','Das Limit für Modellanfragen ist erreicht.')
            throw new SessionError(429,'Keine weiteren Modellanfragen möglich.')
          }
          session.modelRequests++
          await store.save(session)
          signal.throwIfAborted()
          requestSignal.throwIfAborted()
        }),
        onProgress:message=>serialize(async()=>{
          const session=await store.read(id)
          if (signal.aborted || session.status!=='running' || session.events.length>=100) return
          record(session,input(message,1000))
          await store.save(session)
        })})
      const result=await Promise.race([work,cancelled])
      if (!validResult(result)) throw new Error('Invalid worker output')
      await serialize(async()=>{
        const session=await store.read(id)
        if (session.status!=='running' || !await authorized(session,await eligible()) || signal.aborted) return
        check(session.modelRequests===maxRequests)
        const {candidateCommit,patch,tests,preview}=result
        Object.assign(session,{candidateCommit,patch,tests,preview})
        record(session,'Änderung und Prüfergebnisse liegen vor.','completed')
        await store.save(session)
      })
    } finally {
      clearTimeout(timeout)
      try {
        const pending=await serialize(async()=>{
          const session=await store.read(id)
          if (!running(session)) return false
          if (!session.stopReason) await stop(session,signal.aborted?'interrupted':'failed',
            signal.aborted?'Ausführung unterbrochen.':'Der Worker konnte den Auftrag nicht abschließen.')
          return true
        })
        if (pending) await cleanup(id)
      } finally { jobs.delete(id) }
    }
  }

  function dispatch(id) {
    const controller=new AbortController()
    const done=execute(id,controller).catch(()=>{ /* Failure is recorded in execute. Reconcile any remaining lease. */ })
    jobs.set(id,{controller,done})
  }

  async function overview(actor,people) {
    const sessions=(await store.list(actor)).filter(session=>visible(session,actor,people)).map(session=>summary(session,actor))
    const reviewers=Array.from(people,([id,name])=>({id,name})).filter(person=>person.id!==actor)
    return {sessions,viewer:{id:actor,name:people.get(actor)},reviewers,baseCommit,provider,
      connection:await connection(actor),timeoutSeconds:timeoutMs/1000}
  }

  async function handle({actor,id,body,after=0}) {
    const people=await eligible()
    check(!closed && people.has(actor),403,denied)
    if (id==='access') {
      check(!body)
      return {allowed:true}
    }
    check(!id || uuid.test(id))
    check(Number.isSafeInteger(after) && after>=0)
    if (body===undefined && !id) return overview(actor,people)
    let session=id && await store.read(id)
    if (id) check(visible(session,actor,people),404,denied)
    if (body===undefined) return detail(session,actor,after)
    check(typeof body?.operationId==='string' && uuid.test(body.operationId))
    const {operationId,action}=body
    const fingerprint=createHash('sha256').update(JSON.stringify([id,body])).digest('hex')
    const previous=await store.operation(actor,operationId)
    if (previous) {
      check(previous.fingerprint===fingerprint,409,conflict)
      if (previous.session_id===null) return overview(actor,people)
      const saved=await store.read(previous.session_id)
      check(visible(saved,actor,people),404,denied)
      return detail(saved,actor)
    }

    if (!session && (action==='connect' || action==='disconnect')) {
      check(Object.keys(body).every(key=>['operationId','action','connectionRevision'].includes(key)))
      const current=await connection(actor)
      const connect=action==='connect'
      check(body.connectionRevision===current.revision && connect===(current.status!=='connected'),409,conflict)
      await store.setConnection({actor,id:operationId,fingerprint},connect?new Date(now()+connectionDuration):null)
      for (const active of await store.active()) {
        if (active.owner===actor) await authorized(active,people)
      }
      return overview(actor,people)
    }
    if (!session) {
      check(!action && body.baseCommit===baseCommit,409,conflict)
      check((await store.list(actor)).filter(s=>s.owner===actor).length<50,429,'Das Tageslimit ist erreicht.')
      session={id:randomUUID(),baseCommit,owner:actor,prompt:input(body.prompt,2000),plan,
        status:'planned',events:[],sharedWith:[],comments:[]}
      record(session,'Plan bereit. Die Ausführung wartet auf deine Freigabe.')
    } else {
      check(session.owner===actor || action==='comment',403,denied)
      check(action==='revoke' || action==='stop' || (session.changes||0)<200,429,'Das Limit für diese Session ist erreicht.')
      session.changes=(session.changes||0)+1
      if (action==='approve') {
        check(session.status==='planned',409,conflict)
        const grant=await connection(actor)
        check(grant.status==='connected' && body.connectionRevision===grant.revision,409,
          'Bitte prüfe deine Modellverbindung und gib den Plan erneut frei.')
        const active=await store.active()
        check(!active.some(s=>s.owner===actor),409,'Du hast bereits einen aktiven Auftrag.')
        check(active.length<5,429,'Alle fünf Worker sind belegt. Versuche es später erneut.')
        session.connectionRevision=grant.revision
        session.modelRequests=0
        record(session,'Plan freigegeben.','queued')
      } else if (action==='stop') {
        check(['planned','queued','running'].includes(session.status),409,conflict)
        if (session.status==='planned') record(session,'Plan verworfen.','stopped')
        else {
          session.stopReason='stopped'
          record(session,'Abbruch angefordert.','stopping')
        }
      } else {
        check(session.status==='completed' && body.candidateCommit===session.candidateCommit,409,conflict)
        if (action==='comment') {
          session.comments.push({text:input(body.text,1000),author:people.get(actor)})
        } else if (action==='share') {
          check(body.reviewerId!==actor && people.has(body.reviewerId))
          if (!session.sharedWith.includes(body.reviewerId)) session.sharedWith.push(body.reviewerId)
        } else {
          check(action==='revoke' && session.sharedWith.includes(body.reviewerId))
          session.sharedWith=session.sharedWith.filter(person=>person!==body.reviewerId)
        }
      }
    }
    await store.save(session,{actor,id:operationId,fingerprint})
    if (action==='approve') dispatch(id)
    if (action==='stop') jobs.get(id)?.controller.abort()
    return detail(session,actor)
  }

  return {
    request:options=>serialize(()=>handle(options)),
    reconcile:()=>serialize(reconcile),
    async close() {
      closed=true
      clearInterval(monitor)
      clearInterval(expiry)
      await tail
      abortAll()
      await Promise.all([...jobs.values()].map(job=>job.done))
      await Promise.allSettled(terminations.values())
      await tail
      await store.close()
    }
  }
}
