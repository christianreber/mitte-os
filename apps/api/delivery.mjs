import { randomUUID } from 'node:crypto'
import { SESv2Client, SendEmailCommand, GetAccountCommand } from '@aws-sdk/client-sesv2'
import { z } from 'zod'
import MailComposer from 'nodemailer/lib/mail-composer'
import { previewSource, wordmark } from './wordmark.mjs'

// The calendar invitation is also a separate part of the message so that calendar programs can reply directly.
export function calendarMail(mail,subject,text,html,calendar,reply,sender='MITTE <updates@mitte.de>') {
  return new MailComposer({
    disableFileAccess:true,disableUrlAccess:true,from:sender,to:mail,replyTo:reply,subject:subject,text,
    html,
    icalEvent:{method:calendar.includes('\r\nMETHOD:CANCEL\r\n')?'CANCEL':'REQUEST',filename:'mitte.ics',content:calendar}
  }).compile().build()
}

// The approval applies to both confirmation codes and notifications.
export function sesDelivery(environment,createClient=options=>new SESv2Client(options)) {
  const {MITTE_SES_ID:accessKeyId,MITTE_SES_SCHLUESSEL:secretAccessKey,MITTE_SES_TESTADRESSEN:list}=environment
  const targets=new Set((list||'').split(',').map(mail=>mail.trim().toLowerCase()))
  if (!accessKeyId || !secretAccessKey || [...targets].some(mail=>!z.email().safeParse(mail).success)) {
    throw new Error('Für den SES-Test fehlen die Zugangsdaten oder gültige Testadressen.')
  }
  const client=createClient({
    region:'eu-central-1',credentials:{accessKeyId,secretAccessKey},maxAttempts:1,
    requestHandler:{connectionTimeout:5000,requestTimeout:15000,throwOnRequestTimeout:true}
  })
  // The recipient list stays active until SES explicitly approves production in Frankfurt.
  const automatic=environment.MITTE_SES_MODUS==='automatisch'
  let productiveUntil=0
  const productive=()=>Date.now()<productiveUntil
  const allowed=mail=>z.email().safeParse(mail).success && (productive() || targets.has(mail))
  async function check() {
    if (!automatic) return
    try {
      const account=await client.send(new GetAccountCommand({}))
      const lock=account.SuppressionAttributes?.SuppressedReasons||[]
      const ready=account.ProductionAccessEnabled && account.SendingEnabled &&
        lock.includes('BOUNCE') && lock.includes('COMPLAINT')
      productiveUntil=ready?Date.now()+15*60*1000:0
      console.log(ready?'SES für Kontomails bereit':'SES bleibt auf Testadressen beschränkt')
    } catch {
      console.error('SES-Freigabe konnte nicht geprüft werden.')
    }
  }
  const content=Data=>({Data,Charset:'UTF-8'})
  async function send(mail,subject,text,html,{hinweis: notice=false,foto: photo,fotos: photos=[],antwort: reply,kalender: calendar}={}) {
    if (reply && !(calendar?/^[tl]-[a-f0-9]{48}@antwort\.mitte\.de$/:/^b-[a-f0-9]{48}@antwort\.mitte\.de$/).test(reply)) throw new Error('Ungültige Antwortadresse.')
    if (!allowed(mail)) throw new Error('Diese Adresse ist für den Versandtest nicht freigegeben.')
    const title=(environment.MITTE_TESTVERSAND==='aktiv'?'[MITTE Staging] ':productive()?'':'[MITTE Test] ')+subject
    const address=reply??(notice?'nicht-antworten@mitte.de':'christian@mitte.de')
    const header={FromEmailAddress:'MITTE <updates@mitte.de>',ReplyToAddresses:[address],Destination:{ToAddresses:[mail]}}
    if (calendar) {
      const Data=await calendarMail(mail,title,text,html,calendar,address)
      await client.send(new SendEmailCommand({...header,Content:{Raw:{Data}}}))
      return
    }
    const images=[]
    // Some mail programs resolve image references across several messages. Each
    // Content-ID therefore applies to exactly one image in one sent mail.
    function embed(id,type,data,source='cid:'+id+'@mitte.de') {
      const placeholder=`src="${source}"`
      if (!html?.includes(placeholder)) return
      const identifier=id+'-'+randomUUID()+'@mitte.de'
      html=html.replaceAll(placeholder,`src="cid:${identifier}"`)
      images.push({FileName:id+(type==='image/png'?'.png':'.jpg'),ContentType:type,RawContent:data,
        ContentDisposition:'INLINE',ContentId:identifier,ContentTransferEncoding:'BASE64'})
    }
    embed('wortmarke','image/png',wordmark,previewSource)
    if (photo) embed('profil','image/jpeg',photo)
    else photos.forEach((image,i)=>embed('profil-'+(i+1),'image/jpeg',image))
    const letter={Subject:content(title),Body:{Text:content(text),...(html?{Html:content(html)}:{})}}
    if (images.length) letter.Attachments=images
    await client.send(new SendEmailCommand({...header,Content:{Simple:letter}}))
  }
  return {erlaubt: allowed,senden: send,pruefen: check,productive}
}
