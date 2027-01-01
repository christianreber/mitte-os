import {randomUUID} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'

const integrationID='openai'
const methodID='chatgpt-headless'
const devicePage='https://auth.openai.com/codex/device'
const failure=()=>new Error('Device login unavailable')
function requireLogin(ok) {
  if (!ok) throw failure()
}

// Bound callbacks even when a transport ignores its AbortSignal. Never
// propagate an SDK error, response body or cancellation reason to the caller.
async function bounded(signal,task) {
  signal.throwIfAborted()
  const cancel=Promise.withResolvers()
  const abort=()=>cancel.reject(failure())
  signal.addEventListener('abort',abort,{once:true})
  try { return await Promise.race([task(),cancel.promise]) }
  finally { signal.removeEventListener('abort',abort) }
}

async function connections(entry,signal) {
  const response=await entry.scope.client.integration.get(entry.input,{signal})
  signal.throwIfAborted()
  const {data,location}=response
  requireLogin(location.directory===entry.input.location.directory && data.id===integrationID &&
    data.experimental?.status===undefined && Array.isArray(data.connections))
  const methods=data.methods.filter(method=>method.id===methodID)
  requireLogin(methods.length===1 && methods[0].type==='oauth' && methods[0].form===undefined)
  return data.connections
}

async function verify(entry,signal) {
  const entries=await connections(entry,signal)
  const [connection]=entries
  requireLogin(entries.length===1 && connection.type==='credential' && connection.method==='oauth' &&
    connection.label===entry.label && connection.status===undefined && connection.experimental?.identity===undefined &&
    typeof connection.id==='string' && /^cred_[a-zA-Z0-9]{26}$/.test(connection.id))
  return connection.id
}

/**
 * Trusted service only. The caller derives owner from its own authenticated
 * principal. openOwner synchronously leases a fresh private OpenCode 2.7.0
 * server, @opencode/client instance and credential store. destroy must stop
 * that server and erase the store, including any late authorization.
 * A project directory alone cannot isolate OpenCode credentials.
 */
export function createDeviceLogin({openOwner,authorize,present,timeoutMs=300000}) {
  requireLogin([openOwner,authorize,present].every(fn=>typeof fn==='function') &&
    Number.isInteger(timeoutMs) && timeoutMs>0 && timeoutMs<=300000)
  const owners=new Map()
  const used=new WeakSet()

  async function allowed(owner,signal) {
    signal.throwIfAborted()
    const principal=await authorize(owner,{signal})
    signal.throwIfAborted()
    requireLogin(principal?.owner===owner && principal.realm==='personal')
  }

  async function release(entry) {
    const {scope,credentialID,attemptID,input}=entry
    if (!scope) return
    const signal=AbortSignal.timeout(3000)
    try {
      if (credentialID) await bounded(signal,()=>scope.client.credential.remove({credentialID},{signal}))
      else if (attemptID) await bounded(signal,()=>scope.client.integration.oauth.cancel({...input,attemptID},{signal}))
    } catch { /* Erase the entire isolated runtime even if the SDK failed. */ }
    const limit=AbortSignal.timeout(5000)
    await bounded(limit,()=>scope.destroy({signal:limit}))
  }

  async function close(entry) {
    if (!entry.closing) {
      entry.closing=Promise.resolve().then(()=>release(entry)).then(()=>owners.delete(entry.owner),()=>false)
      entry.controller.abort()
    }
    // A failed teardown keeps this owner blocked until the runtime is retired.
    return entry.closing
  }

  async function signIn(owner,{confirmed,signal:caller}={}) {
    requireLogin(typeof owner==='string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(owner) &&
      confirmed===true && !owners.has(owner))
    const controller=new AbortController()
    const signal=caller?AbortSignal.any([controller.signal,caller]):controller.signal
    const entry={owner,controller,label:'MITTE OS '+randomUUID()}
    owners.set(owner,entry)
    let timer=setTimeout(()=>controller.abort(),timeoutMs)
    const deadline=Date.now()+timeoutMs
    try {
      await bounded(signal,async()=>{
        await allowed(owner,signal)
        const scope=openOwner(owner)
        requireLogin(scope.owner===owner && typeof scope.destroy==='function' && !used.has(scope.client))
        const {client,directory}=scope
        used.add(client)
        entry.scope={client,destroy:scope.destroy.bind(scope)}
        requireLogin(typeof directory==='string' && directory.startsWith('/'))
        const location={directory}
        entry.input={integrationID,location}
        requireLogin((await client.server.info({signal})).version==='2.7.0')
        signal.throwIfAborted()
        requireLogin((await connections(entry,signal)).length===0)
        await allowed(owner,signal)
        const oauth=client.integration.oauth
        const response=await oauth.connect({...entry.input,methodID,label:entry.label},{signal})
        signal.throwIfAborted()
        const {attemptID,mode,url,instructions,notice,time,paste}=response.data
        requireLogin(response.location.directory===directory && typeof attemptID==='string' && /^con_[a-zA-Z0-9]{26}$/.test(attemptID))
        entry.attemptID=attemptID
        requireLogin(mode==='auto' && paste===undefined && url===devicePage &&
          typeof instructions==='string' && instructions.trim() && instructions.length<=1024 &&
          (notice===undefined || typeof notice==='string' && notice.length<=2048) &&
          Number.isSafeInteger(time.created) && time.created<=Date.now() && Number.isSafeInteger(time.expires))
        const expiresAt=Math.min(deadline,time.expires)
        requireLogin(Date.now()<expiresAt)
        clearTimeout(timer)
        timer=setTimeout(()=>controller.abort(),expiresAt-Date.now())
        await allowed(owner,signal)
        // This is the only private, one-shot display of the device instructions.
        await present(owner,{url,instructions,notice,expiresAt},{signal})
        for (;;) {
          await allowed(owner,signal)
          const status=await oauth.status({...entry.input,attemptID},{signal})
          signal.throwIfAborted()
          requireLogin(status.location.directory===directory && status.data.time.created===time.created &&
            status.data.time.expires===time.expires && Date.now()<expiresAt)
          if (status.data.status==='complete') break
          requireLogin(status.data.status==='pending')
          await delay(1000,undefined,{signal})
        }
        const id=await verify(entry,signal)
        await allowed(owner,signal)
        requireLogin(Date.now()<expiresAt)
        entry.credentialID=id
        delete entry.attemptID
      })
      signal.throwIfAborted()
      return {status:'connected'}
    } catch {
      await close(entry)
      throw failure()
    } finally { clearTimeout(timer) }
  }

  async function check(owner) {
    const entry=owners.get(owner)
    if (!entry?.credentialID || entry.closing) return false
    const signal=AbortSignal.any([entry.controller.signal,AbortSignal.timeout(5000)])
    try {
      await bounded(signal,async()=>{
        await allowed(owner,signal)
        requireLogin(await verify(entry,signal)===entry.credentialID)
        await allowed(owner,signal)
      })
      return !signal.aborted
    } catch {
      await close(entry)
      return false
    }
  }

  async function disconnect(owner) {
    const entry=owners.get(owner)
    if (entry) requireLogin(await close(entry))
    return {status:'disconnected',providerRevoked:false}
  }
  return {signIn,check,disconnect}
}
