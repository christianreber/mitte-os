import { open, readFile, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, extname, isAbsolute, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { fileTypeFromBuffer } from 'file-type'
import sharp from 'sharp'
import { Hinweis } from './sitzung.mjs'

const jeDatei=10*1024*1024, zusammen=25*1024*1024
const bildarten=['image/png','image/jpeg','image/webp','image/gif','image/avif']
const videoarten=['video/mp4','video/quicktime','video/webm']

function pfad(wert) {
  const voll=wert.startsWith('~/')?join(homedir(),wert.slice(2)):wert
  if (!isAbsolute(voll)) throw new Hinweis(`Bitte gib den vollständigen Pfad an: ${wert}`)
  return voll
}
export async function datei(wert,arten) {
  const voll=pfad(wert)
  const angaben=await stat(voll).catch(()=>null)
  if (!angaben?.isFile()) throw new Hinweis(`Datei nicht gefunden: ${wert}`)
  if (!angaben.size || angaben.size>jeDatei) throw new Hinweis(`${basename(voll)} ist leer oder größer als 10 MB.`)
  const inhalt=await readFile(voll)
  // Der Inhalt zählt, nicht die Endung. So gelangt keine beliebige Datei in einen Beitrag.
  const format=(await fileTypeFromBuffer(inhalt))?.mime
  if (!arten.includes(format)) throw new Hinweis(`${basename(voll)} hat kein passendes Format. Möglich sind: ${arten.map(a=>a.split('/')[1]).join(', ')}.`)
  return {name:basename(voll,extname(voll)).replace(/[\[\]\\\r\n]/g,' ').trim(),format,inhalt}
}

export async function anhaengen(text,pfade=[],videos=false) {
  const bilder=[], verweise=[]
  let groesse=0
  for (const p of pfade) {
    const {name,format,inhalt}=await datei(p,videos?[...bildarten,...videoarten]:bildarten)
    groesse+=inhalt.length
    if (groesse>zusammen) throw new Hinweis('Zusammen dürfen die Dateien höchstens 25 MB groß sein.')
    const id=randomUUID().replaceAll('-','').slice(0,16), video=format.startsWith('video/')
    bilder.push({id,format,inhalt:inhalt.toString('base64')})
    verweise.push({ziel:(video?'video:':'bild:')+id,name:video?'Video':name||'Bild',benutzt:false})
  }
  const mitBildern=text.replace(/!\[([^\]]*)\]\(datei:(\d+)\)/g,(_,name,nummer)=>{
    const v=verweise[nummer-1]
    if (!v) throw new Hinweis(`datei:${nummer} gibt es nicht. Anzahl der übergebenen Dateien: ${verweise.length}.`)
    v.benutzt=true
    return `![${v.name==='Video'?'Video':name||v.name}](${v.ziel})`
  })
  const rest=verweise.filter(v=>!v.benutzt).map(v=>`![${v.name}](${v.ziel})`)
  return {text:[mitBildern,...rest].filter(Boolean).join('\n\n'),bilder}
}

// Lange Texte kommen in Abschnitten, damit sie in die Antwort einer KI-App passen.
const abschnitt=40000
export async function medium(verbindung,id,ziel,ab=0) {
  const antwort=await verbindung.holen('/api/bilder/'+id)
  const format=antwort.headers.get('content-type')?.split(';')[0], inhalt=Buffer.from(await antwort.arrayBuffer())
  if (ziel) {
    // Vorhandene Dateien bleiben unberührt.
    const griff=await open(pfad(ziel),'wx').catch(fehler=>{
      throw new Hinweis(fehler.code==='EEXIST'?'Diese Datei gibt es schon. Bitte nenne einen anderen Pfad.':'Unter diesem Pfad kann ich nicht speichern.')
    })
    await writeFile(griff,inhalt).finally(()=>griff.close())
    return {content:[{type:'text',text:JSON.stringify({gespeichert:pfad(ziel),format,bytes:inhalt.length})}]}
  }
  if (format==='text/markdown') {
    const zeichen=Array.from(inhalt.toString('utf8')),ende=ab+abschnitt
    return {content:[{type:'text',text:JSON.stringify({format,zeichen:zeichen.length,inhalt:zeichen.slice(ab,ende).join(''),
      ...ende<zeichen.length && {weiter_ab:ende}})}]}
  }
  if (!format?.startsWith('image/')) throw new Hinweis('PDFs und Videos lassen sich im Arbeitsbereich öffnen. Zum lokalen Speichern ist ziel nötig.')
  const klein=await sharp(inhalt).rotate().resize(1568,1568,{fit:'inside',withoutEnlargement:true}).flatten({background:'#fff'}).jpeg({quality:80}).toBuffer()
  return {content:[{type:'image',data:klein.toString('base64'),mimeType:'image/jpeg'}]}
}
