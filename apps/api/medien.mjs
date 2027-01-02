import {fileTypeFromBuffer} from 'file-type'

// Dieselben Arten wie in apps/web/dateiarten.js, hier als verbindliche Prüfung.
const arten={
  bild:['image/png','image/jpeg','image/webp','image/avif','image/gif'],
  video:['video/mp4','video/webm','video/quicktime'],
  pdf:['application/pdf'],
  md:['text/markdown']
}
export const medienformate=Object.values(arten).flat()
export const medienart=format=>Object.keys(arten).find(art=>arten[art].includes(format))
export const markdownGrenze=1024*1024

// Für Textdateien gibt es keine Kennung am Dateianfang. Nur vollständig lesbares UTF-8 gilt.
function istText(puffer) {
  if (puffer.length>markdownGrenze || puffer.includes(0)) return false
  try { return !!new TextDecoder('utf-8',{fatal:true}).decode(puffer).trim() } catch { return false }
}

// Für beide Dienste gelten dieselben Dateitypen. PDFs brauchen auch einen
// abgeschlossenen Dokumentverweis. Die Vorschau zeichnet nur die Seiten.
export async function formatPasst(format,puffer) {
  if (!medienart(format)) return false
  if (format==='text/markdown') return istText(puffer)
  if (format==='application/pdf' && (
    !/^%PDF-[12]\.\d/.test(puffer.subarray(0,8).toString('latin1')) ||
    !/startxref\s+\d+\s+%%EOF\s*$/.test(puffer.subarray(-1024).toString('latin1'))
  )) return false
  const typ=await fileTypeFromBuffer(puffer).catch(()=>null)
  return typ?.mime===format
}

// Safari fordert bei Videos oft erst einen kleinen Ausschnitt an.
export function mediumSenden(req,res,format,inhalt) {
  const daten=Buffer.from(inhalt)
  const teil=mediumKopf(req,res,format,daten.length)
  res.end(teil?daten.subarray(teil.start,teil.ende+1):undefined)
}

export function mediumKopf(req,res,format,groesse) {
  let status=200,start=0,ende=groesse-1
  const art=medienart(format)
  if (['pdf','md'].includes(art)) {
    res.setHeader('Content-Disposition','attachment; filename="Dokument.'+art+'"')
    res.setHeader('Content-Security-Policy',"default-src 'none'; frame-ancestors 'none'; sandbox")
  }
  res.setHeader('Accept-Ranges','bytes')
  const bereich=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range||'')
  if (bereich && (bereich[1] || bereich[2])) {
    start=bereich[1]?Number(bereich[1]):Math.max(0,groesse-Number(bereich[2]))
    ende=bereich[1] && bereich[2]?Math.min(Number(bereich[2]),groesse-1):groesse-1
    if (start>ende) {
      res.writeHead(416,{'Content-Range':'bytes */'+groesse})
      return null
    }
    res.setHeader('Content-Range',`bytes ${start}-${ende}/${groesse}`)
    status=206
  }
  res.writeHead(status,{'Content-Type':art==='md'?format+'; charset=utf-8':format,'Content-Length':ende-start+1})
  return {start,ende}
}
