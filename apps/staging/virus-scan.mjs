import { createHash, randomUUID } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { S3Client, PutObjectCommand, GetObjectTaggingCommand, DeleteObjectCommand } from '@aws-sdk/client-s3'

// Only the GuardDuty service may set the scan tag. The web service reads no file back
// but stores only its checked buffer.
export function guardDuty(env) {
  const {MITTE_PRUEFUNG_ID:accessKeyId,MITTE_PRUEFUNG_SCHLUESSEL:secretAccessKey,
    MITTE_PRUEFUNG_SPEICHER:Bucket,MITTE_PRUEFUNG_KONTO:ExpectedBucketOwner}=env
  if (![accessKeyId,secretAccessKey,Bucket,ExpectedBucketOwner].some(Boolean)) return null
  if (!accessKeyId || !secretAccessKey || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(Bucket||'') ||
      !/^\d{12}$/.test(ExpectedBucketOwner||'') || Bucket===env.MITTE_SICHERUNG_SPEICHER ||
      [env.MITTE_SICHERUNG_ID,env.MITTE_SES_ID,env.MITTE_TESTVERSAND_ID].includes(accessKeyId)) {
    throw new Error('Getrennten Zugang für die Virenprüfung prüfen.')
  }
  const client=new S3Client({region:'eu-central-1',credentials:{accessKeyId,secretAccessKey},
    ignoreConfiguredEndpointUrls:true,maxAttempts:2,
    requestHandler:{connectionTimeout:3000,requestTimeout:12000,throwOnRequestTimeout:true}})
  return job(client,{Bucket,ExpectedBucketOwner})
}

export function job(client,target,pause=wait) {
  return async (Body,signal)=>{
    const object={...target,Key:'eingang/'+randomUUID()}
    const ChecksumSHA256=createHash('sha256').update(Body).digest('base64')
    const options={abortSignal:signal}
    const reply=await client.send(new PutObjectCommand({...object,Body,ChecksumSHA256,
      ContentType:'application/octet-stream',ServerSideEncryption:'AES256',IfNoneMatch:'*'}),options)
    // If the response to the write is lost, S3 cleans up via lifecycle.
    try {
      if (reply.VersionId || reply.ChecksumSHA256!==ChecksumSHA256) throw new Error('Prüfkopie nicht bestätigt.')
      let distance=350
      while (true) {
        await pause(distance,undefined,{signal})
        const {TagSet}=await client.send(new GetObjectTaggingCommand(object),options)
        const markers=TagSet.filter(day=>day.Key==='GuardDutyMalwareScanStatus')
        if (markers.length) return markers.length===1 ? markers[0].Value : null
        distance=Math.min(2500,distance*2)
      }
    } finally {
      // The cleanup gets its own deadline even after the check has expired.
      try {
        await client.send(new DeleteObjectCommand(object),{abortSignal:AbortSignal.timeout(4000)})
      } catch {
        console.warn('Temporäre Prüfkopie konnte nicht sofort entfernt werden. Löschregel prüfen.')
      }
    }
  }
}

export class CheckError extends Error {
  constructor(reason) {
    super('Datei nicht freigegeben')
    this.grund=reason
  }
}

// A shared time limit, at most four running checks per post. Before the first
// permanent upload, all files without exception must be clean.
export async function approve(files,check,deadline=30000) {
  const isOpen=files.filter(b=>!b.format.startsWith('image/'))
  if (!isOpen.length) return
  if (!check) throw new CheckError('fehlt')
  const abort=new AbortController()
  const signal=AbortSignal.any([abort.signal,AbortSignal.timeout(deadline)])
  async function next() {
    while (isOpen.length) {
      signal.throwIfAborted()
      const file=isOpen.shift()
      const result=await check(file.puffer,signal)
      signal.throwIfAborted()
      if (result==='THREATS_FOUND') throw new CheckError('fund')
      if (result==='UNSUPPORTED') throw new CheckError('format')
      if (result!=='NO_THREATS_FOUND') throw new CheckError('unterbrochen')
    }
  }
  const running=Array.from({length:Math.min(4,isOpen.length)},next)
  try {
    await Promise.all(running)
  } catch (error) {
    abort.abort()
    await Promise.allSettled(running)
    throw error instanceof CheckError?error:new CheckError('unterbrochen')
  }
}
