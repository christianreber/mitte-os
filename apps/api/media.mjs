import {fileTypeFromBuffer} from 'file-type'

// The same types as in apps/web/file-types.js, here as a binding check.
const kinds={
  bild:['image/png','image/jpeg','image/webp','image/avif','image/gif'],
  video:['video/mp4','video/webm','video/quicktime'],
  pdf:['application/pdf'],
  md:['text/markdown']
}
export const mediaFormats=Object.values(kinds).flat()
export const mediaKind=format=>Object.keys(kinds).find(kind=>kinds[kind].includes(format))
export const markdownLimit=1024*1024

// Text files have no signature at the start of the file. Only fully readable UTF-8 is
// accepted.
function isText(buffer) {
  if (buffer.length>markdownLimit || buffer.includes(0)) return false
  try { return !!new TextDecoder('utf-8',{fatal:true}).decode(buffer).trim() } catch { return false }
}

// The same file types apply to both services. PDFs also need a complete
// document reference. The preview only draws the pages.
export async function formatMatches(format,buffer) {
  if (!mediaKind(format)) return false
  if (format==='text/markdown') return isText(buffer)
  if (format==='application/pdf' && (
    !/^%PDF-[12]\.\d/.test(buffer.subarray(0,8).toString('latin1')) ||
    !/startxref\s+\d+\s+%%EOF\s*$/.test(buffer.subarray(-1024).toString('latin1'))
  )) return false
  const type=await fileTypeFromBuffer(buffer).catch(()=>null)
  return type?.mime===format
}

// For videos, Safari often requests just a small range first.
export function sendMedium(req,res,format,content) {
  const data=Buffer.from(content)
  const part=mediumHead(req,res,format,data.length)
  res.end(part?data.subarray(part.start,part.end+1):undefined)
}

export function mediumHead(req,res,format,size) {
  let status=200,start=0,end=size-1
  const kind=mediaKind(format)
  if (['pdf','md'].includes(kind)) {
    res.setHeader('Content-Disposition','attachment; filename="Dokument.'+kind+'"')
    res.setHeader('Content-Security-Policy',"default-src 'none'; frame-ancestors 'none'; sandbox")
  }
  res.setHeader('Accept-Ranges','bytes')
  const area=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range||'')
  if (area && (area[1] || area[2])) {
    start=area[1]?Number(area[1]):Math.max(0,size-Number(area[2]))
    end=area[1] && area[2]?Math.min(Number(area[2]),size-1):size-1
    if (start>end) {
      res.writeHead(416,{'Content-Range':'bytes */'+size})
      return null
    }
    res.setHeader('Content-Range',`bytes ${start}-${end}/${size}`)
    status=206
  }
  res.writeHead(status,{'Content-Type':kind==='md'?format+'; charset=utf-8':format,'Content-Length':end-start+1})
  return {start,end}
}
