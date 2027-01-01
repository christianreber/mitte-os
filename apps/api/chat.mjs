import {createHash} from 'node:crypto'
import {z} from 'zod'
import {reactionEmojis} from '../expo/src/domain/chat.ts'

export const chatPath=/^\/api\/chat(?:\/(reaktion|schreibt))?$/

const message=z.uuid()
const reaction=z.strictObject({nachricht: message,zeichen:z.enum(reactionEmojis),aktiv:z.boolean()})
const typingReport=z.strictObject({nachricht: message,aktiv:z.boolean()})

function check(ok,status) {
  if (!ok) throw Object.assign(new Error('Gespräch nicht verfügbar.'),{status})
}

// Holds one request per open conversation until something changes. Who is typing is only
// kept in memory and expires on its own. Reactions are stored in the database.
// After 25 seconds at the latest the state is read again, so changes that arrived through
// the second service on the same database appear as well.
export function chat({circle,read,set},{waitTime=25000,typingTime=6000}={}) {
  const rooms=new Map(),requests=new Map()
  let closed=false
  const keyOf=accounts=>[...new Set(accounts)].sort((a,b)=>a-b).join(',')

  function roomOf(accounts) {
    const key=keyOf(accounts)
    if (!rooms.has(key)) rooms.set(key,{key,state:0,users:0,waiting:new Set(),typing:new Map()})
    return rooms.get(key)
  }
  function cleanUp(room) {
    if (!room.users && !room.typing.size && rooms.get(room.key)===room) rooms.delete(room.key)
  }
  function wake(room) {
    room.state++
    for (const done of [...room.waiting]) done()
  }
  function stopTyping(room,account) {
    if (!room.typing.has(account)) return
    clearTimeout(room.typing.get(account))
    room.typing.delete(account)
    wake(room)
    cleanUp(room)
  }
  async function view(room,accounts,me) {
    const {verlauf: history,reaktionen: reactions}=await read(accounts)
    const content={verlauf: history,reaktionen: reactions,schreiben:[...room.typing.keys()].filter(k=>k!==me)}
    return {stand:createHash('sha256').update(JSON.stringify(content)).digest('hex').slice(0,16),...content}
  }
  function wait(room,before,duration,abort) {
    if (room.state!==before || abort.aborted || closed) return
    return new Promise(resolve=>{
      const done=()=>{
        clearTimeout(timer)
        room.waiting.delete(done)
        abort.removeEventListener('abort',done)
        resolve()
      }
      const timer=setTimeout(done,duration)
      room.waiting.add(done)
      abort.addEventListener('abort',done,{once:true})
    })
  }

  // Membership always follows from the message in the database, never from the request.
  async function follow(profile,id,known,abort) {
    check(!profile.freigabe,403)
    const accounts=await circle(profile,message.parse(id))
    check((requests.get(profile.id)??0)<12,429)
    requests.set(profile.id,(requests.get(profile.id)??0)+1)
    const room=roomOf(accounts),end=Date.now()+waitTime
    room.users++
    try {
      while (true) {
        const before=room.state
        const now=await view(room,accounts,profile.id)
        const rest=end-Date.now()
        if (now.stand!==known || rest<=0 || abort.aborted || closed) return now
        await wait(room,before,rest,abort)
      }
    } finally {
      room.users--
      cleanUp(room)
      const open=requests.get(profile.id)-1
      if (open) requests.set(profile.id,open)
      else requests.delete(profile.id)
    }
  }

  async function react(profile,input) {
    check(!profile.freigabe,403)
    const command=reaction.parse(input)
    const accounts=await circle(profile,command.nachricht)
    await set(profile,command)
    const room=roomOf(accounts)
    wake(room)
    try { return await view(room,accounts,profile.id) } finally { cleanUp(room) }
  }

  async function reportTyping(profile,input) {
    check(!profile.freigabe,403)
    const command=typingReport.parse(input)
    const room=roomOf(await circle(profile,command.nachricht))
    if (!command.aktiv || closed) {
      stopTyping(room,profile.id)
      return cleanUp(room)
    }
    const fresh=!room.typing.has(profile.id)
    clearTimeout(room.typing.get(profile.id))
    room.typing.set(profile.id,setTimeout(()=>stopTyping(room,profile.id),typingTime).unref())
    if (fresh) wake(room)
  }

  // After sending or reading, everyone involved learns about it at once.
  function changed(accounts,from) {
    const room=rooms.get(keyOf(accounts))
    if (!room) return
    stopTyping(room,from)
    wake(room)
  }
  function stop() {
    closed=true
    for (const room of rooms.values()) {
      for (const timer of room.typing.values()) clearTimeout(timer)
      room.typing.clear()
      wake(room)
    }
  }
  return {follow,react,reportTyping,changed,stop,roomCount:()=>rooms.size}
}
