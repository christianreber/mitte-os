import { open, readFile, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, extname, isAbsolute, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { fileTypeFromBuffer } from 'file-type'
import sharp from 'sharp'
import { Notice } from './session.mjs'

const perFile=10*1024*1024, together=25*1024*1024
const imageKinds=['image/png','image/jpeg','image/webp','image/gif','image/avif']
const videoKinds=['video/mp4','video/quicktime','video/webm']

function path(value) {
  const full=value.startsWith('~/')?join(homedir(),value.slice(2)):value
  if (!isAbsolute(full)) throw new Notice(`Bitte gib den vollständigen Pfad an: ${value}`)
  return full
}
export async function file(value,kinds) {
  const full=path(value)
  const details=await stat(full).catch(()=>null)
  if (!details?.isFile()) throw new Notice(`Datei nicht gefunden: ${value}`)
  if (!details.size || details.size>perFile) throw new Notice(`${basename(full)} ist leer oder größer als 10 MB.`)
  const content=await readFile(full)
  // The content counts, not the extension. This way no arbitrary file gets into a post.
  const format=(await fileTypeFromBuffer(content))?.mime
  if (!kinds.includes(format)) throw new Notice(`${basename(full)} hat kein passendes Format. Möglich sind: ${kinds.map(a=>a.split('/')[1]).join(', ')}.`)
  return {name:basename(full,extname(full)).replace(/[\[\]\\\r\n]/g,' ').trim(),format,inhalt: content}
}

export async function append(text,paths=[],videos=false) {
  const images=[], references=[]
  let size=0
  for (const p of paths) {
    const {name,format,inhalt: content}=await file(p,videos?[...imageKinds,...videoKinds]:imageKinds)
    size+=content.length
    if (size>together) throw new Notice('Zusammen dürfen die Dateien höchstens 25 MB groß sein.')
    const id=randomUUID().replaceAll('-','').slice(0,16), video=format.startsWith('video/')
    images.push({id,format,inhalt:content.toString('base64')})
    references.push({ziel:(video?'video:':'bild:')+id,name:video?'Video':name||'Bild',benutzt:false})
  }
  const withImages=text.replace(/!\[([^\]]*)\]\(datei:(\d+)\)/g,(_,name,number)=>{
    const v=references[number-1]
    if (!v) throw new Notice(`datei:${number} gibt es nicht. Anzahl der übergebenen Dateien: ${references.length}.`)
    v.benutzt=true
    return `![${v.name==='Video'?'Video':name||v.name}](${v.ziel})`
  })
  const remainder=references.filter(v=>!v.benutzt).map(v=>`![${v.name}](${v.ziel})`)
  return {text:[withImages,...remainder].filter(Boolean).join('\n\n'),bilder: images}
}

// Long texts come in sections so that they fit into an AI app's response.
const section=40000
export async function medium(connection,id,target,from=0) {
  const reply=await connection.holen('/api/bilder/'+id)
  const format=reply.headers.get('content-type')?.split(';')[0], content=Buffer.from(await reply.arrayBuffer())
  if (target) {
    // Existing files stay untouched.
    const handle=await open(path(target),'wx').catch(error=>{
      throw new Notice(error.code==='EEXIST'?'Diese Datei gibt es schon. Bitte nenne einen anderen Pfad.':'Unter diesem Pfad kann ich nicht speichern.')
    })
    await writeFile(handle,content).finally(()=>handle.close())
    return {content:[{type:'text',text:JSON.stringify({gespeichert:path(target),format,bytes:content.length})}]}
  }
  if (format==='text/markdown') {
    const sign=Array.from(content.toString('utf8')),end=from+section
    return {content:[{type:'text',text:JSON.stringify({format,zeichen:sign.length,inhalt:sign.slice(from,end).join(''),
      ...end<sign.length && {weiter_ab:end}})}]}
  }
  if (!format?.startsWith('image/')) throw new Notice('PDFs und Videos lassen sich im Arbeitsbereich öffnen. Zum lokalen Speichern ist ziel nötig.')
  const small=await sharp(content).rotate().resize(1568,1568,{fit:'inside',withoutEnlargement:true}).flatten({background:'#fff'}).jpeg({quality:80}).toBuffer()
  return {content:[{type:'image',data:small.toString('base64'),mimeType:'image/jpeg'}]}
}
