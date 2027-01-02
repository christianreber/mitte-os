import {createHmac} from 'node:crypto'
import {GetObjectCommand,S3Client} from '@aws-sdk/client-s3'
import PostalMime from 'postal-mime'

const limit=2*1024*1024

// Only the event of the receipt rule provides the verified recipient and the check results.
function inbox({mail,receipt}={},local=false) {
  if (!mail || receipt?.recipients?.length!==1 || !/^[a-zA-Z0-9_-]{1,128}$/.test(mail.messageId||'')) return
  const ok=kind=>receipt[kind+'Verdict']?.status==='PASS'
  if (!ok('spam') || !ok('virus') || !ok('dmarc') || !(ok('dkim') || ok('spf'))) return
  const target=receipt.recipients[0]
  if (/^[btl]-[a-f0-9]{48}@antwort\.mitte\.de$/.test(target) ||
    local && /^t-[a-f0-9]{48}@antwort\.example\.org$/.test(target)) return target
}

export async function receiver(ses,raw,key,local=false) {
  const target=inbox(ses,local)
  if (!target || raw.length>limit) return
  if (!key || key.length<32) throw Error('Empfangsschlüssel fehlt.')
  const letter=await PostalMime.parse(raw)
  const header=kind=>letter.headers.filter(f=>f.key===kind).map(f=>f.value)
  if (!letter.from?.address || header('from').length!==1) return
  if (!target.startsWith('b-')) {
    const {calendarReply}=await import('./calendar-reply.mjs')
    const reply=calendarReply(letter,target)
    if (!reply) return
    // DTSTAMP only has seconds. Within the same second, the immutable SES receipt orders the
    // response relative to a click in the browser, also on redelivery.
    const arrived=Date.parse(ses.mail.timestamp)
    if (Math.floor(arrived/1000)*1000===reply.stand) reply.stand=arrived
    const data=JSON.stringify({...reply,zeit:Date.now()})
    return {daten: data,signatur:createHmac('sha256',key).update(data).digest('hex')}
  }
  const token=target.slice(2,50)
  if (header('auto-submitted').some(w=>w.trim().toLowerCase()!=='no') ||
    header('list-id').length || header('precedence').some(w=>/bulk|list|junk/i.test(w))) return
  // Do not pass on attachments, quoted reply links, or full message headers.
  const text=(letter.text||'').replace(/\r/g,'').split(/^(?:>|On .+wrote:|Am .+schrieb .*:|[- ]+Original (?:Message|Nachricht)[- ]+|Von: .+@)/im,1)[0]
    .replace(/[0-9a-f]{48}/gi,'[privater Link]').trim()
  if (!text || text.length>20000) return
  const data=JSON.stringify({zeit:Date.now(),id:ses.mail.messageId,token,text,von:letter.from.address})
  return {daten: data,signatur:createHmac('sha256',key).update(data).digest('hex')}
}

// Separate entry point for AWS Lambda. The web service needs no read access to the inbox.
export async function handler(event) {
  const s3=new S3Client({region:'eu-central-1'})
  const results=[]
  try {
    for (const {ses} of event.Records) {
      const target=inbox(ses)
      if (!target) continue
      const event=!target.startsWith('b-')
      const test=target.startsWith('t-')
      const secret=test?process.env.MITTE_TERMINPOST_GEHEIMNIS:
        event?process.env.MITTE_LIVE_TERMINPOST_GEHEIMNIS:process.env.MITTE_POST_GEHEIMNIS
      if (!secret) continue
      const {Body,ContentLength}=await s3.send(new GetObjectCommand({
        Bucket:process.env.MITTE_POST_EIMER,Key:'eingang/'+ses.mail.messageId
      }))
      if (!ContentLength || ContentLength>limit) { Body.destroy(); continue }
      const mails=await receiver(ses,await Body.transformToByteArray(),secret)
      if (!mails) continue
      const place=test?'https://staging.mitte.de':'https://mitte.de'
      const path=event?'/api/termine/kalenderantwort':'/api/bewerben/post'
      const r=await fetch(place+path,{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),
        headers:{'Content-Type':'application/json',Origin:place},body:JSON.stringify(mails)})
      if (!r.ok && ![400,403,404].includes(r.status)) throw Error('Übergabe an MITTE fehlgeschlagen.')
      results.push(r.status)
    }
    // For the function test, return only response codes, no contents or addresses.
    return results
  } finally { s3.destroy() }
}
