import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { Notice, runtime } from './session.mjs'

// Password and code go from the terminal directly to MITTE OS. Agents see neither.
export function terminal() {
  if (!process.stdin.isTTY) throw new Notice('Bitte führe die Anmeldung selbst in einem Terminal aus. Passwort und Code gehören nicht in den Chat.')
  return async(question,secret=false)=>{
    let still=false
    const output=new Writable({write(part,_,done) {
      if (!still) process.stdout.write(part)
      done()
    }})
    const input=createInterface({input:process.stdin,output:output,terminal:true})
    input.on('SIGINT',()=>{
      process.stdout.write('\n')
      process.exit(130)
    })
    const reply=input.question(question)
    still=secret
    const value=await reply
    input.close()
    if (secret) process.stdout.write('\n')
    return value
  }
}

function cookies(reply) {
  return reply.headers.getSetCookie().map(z=>z.split(';')[0]).filter(z=>!z.endsWith('='))
}
const statusMessage=html=>/role="alert"[^>]*>([^<]+)</.exec(html)?.[1].trim()

export async function signIn(origin,store,questions,say=()=>{}) {
  const fetchData=(path,fields,cookie='')=>fetch(origin+path,{
    method:fields?'POST':'GET',redirect:'manual',signal:AbortSignal.timeout(30000),
    headers:{origin:origin,...cookie && {cookie:cookie}},body:fields && new URLSearchParams(fields)
  }).catch(()=>{ throw new Notice(origin+' ist nicht erreichbar.') })
  const backUp=cookie=>store.schreiben({keks: cookie,bis:Date.now()+runtime})

  const mail=(await questions('E-Mail: ')).trim()
  const password=await questions('Passwort (Eingabe bleibt unsichtbar): ',true)
  const first=await fetchData('/anmelden',{mail,passwort: password,weiter:'/os/'})
  if (first.status!==303) throw new Notice(statusMessage(await first.text()) || 'Die Anmeldung ist fehlgeschlagen (Status '+first.status+').')
  // The local prototype has no second factor.
  const local=cookies(first).find(k=>k.startsWith('mitte_os_'))
  if (local) return backUp(local)
  const preliminary=cookies(first).find(k=>/^(__Host-)?mitte-anmeldung=/.test(k))
  if (!preliminary) throw new Notice('MITTE OS hat unerwartet geantwortet. Bitte versuche es später erneut.')
  if ((await (await fetchData('/zweiter-faktor',null,preliminary)).text()).includes('class="einrichtung"')) {
    throw new Notice('Richte den zweiten Faktor bitte zuerst im Browser ein: '+origin+'/anmelden')
  }
  while (true) {
    const code=(await questions('Code aus deiner Authenticator-App: ')).replace(/\s/g,'')
    const second=await fetchData('/zweiter-faktor',{code},preliminary)
    const session=cookies(second).find(k=>/^(__Host-)?mitte-sitzung=/.test(k))
    if (second.status===303 && session) return backUp(session)
    const html=await second.text()
    if (!html.includes('einmalcode')) throw new Notice(statusMessage(html) || 'Die Anmeldung ist abgelaufen. Bitte beginne erneut.')
    say(statusMessage(html) || 'Der Code stimmt nicht.')
  }
}

export async function signOut(origin,store) {
  const session=store.lesen()
  store.loeschen()
  if (!session) return false
  const reply=await fetch(origin+'/abmelden',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(30000),
    headers:{origin:origin,cookie:session.keks},body:new URLSearchParams()}).catch(()=>null)
  if (!reply || reply.status>=400) throw new Notice('Die Sitzung ist auf diesem Gerät gelöscht, konnte aber bei MITTE OS nicht beendet werden. Dort läuft sie 31 Tage nach der letzten Nutzung ab. Im Browser kannst du sie unter „Sicherheit“ sofort beenden.')
  return true
}
