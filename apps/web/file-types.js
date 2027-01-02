// One list for selection, check, preview, and error messages in the browser. The server
// checks independently of it, see apps/api/media.mjs. A test compares the two.
const fileTypes=(()=>{
  const mb=1024*1024
  const kinds={
    bild:{titel:'Bild',formate:['image/png','image/jpeg','image/gif','image/webp','image/avif']},
    pdf:{titel:'PDF',formate:['application/pdf'],dokument:true},
    video:{titel:'Video',formate:['video/mp4','video/webm','video/quicktime']},
    md:{titel:'Markdown',formate:['text/markdown'],endung:/\.(?:md|markdown)$/i,grenze:mb,dokument:true}
  }
  const names=Object.keys(kinds).join('|')
  // A Markdown target may be in angle brackets and carry a title.
  const title=String.raw`(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\((?:\\.|[^)\\])*\))`
  const reference=new RegExp(String.raw`!\[([^\]\n]*)\]\(\s*<?(${names}):([a-f0-9]{16})>?(?:\s+${title})?\s*\)`,'g')
  const atMost=kind=>kinds[kind].grenze||10*mb
  const fromFormat=format=>Object.keys(kinds).find(kind=>kinds[kind].formate.includes(format))
  // For .md, browsers report no format or a generic one, depending on the
  // system.
  function determine(file) {
    const byName=Object.keys(kinds).find(kind=>kinds[kind].endung?.test(file.name||''))
    return byName || (fromFormat(file.type)==='md'?undefined:fromFormat(file.type))
  }
  const uniform=(file,kind)=>kind==='md'?new Blob([file],{type:kinds.md.formate[0]}):file

  // Form the same document names and plain text excerpts for web and
  // iPhone.
  function short(markdown,content,placeholder) {
    const sections=markdown.parse(content.replace(reference,(_t,name,kind)=>{
      const {dokument: doc,titel: title}=kinds[kind]
      return doc?name||title:placeholder??title
    }),{})
    return sections.map(a=>a.children
      ? a.children.map(t=>t.type.endsWith('break')?' ':t.content).join('')
      : a.content).filter(Boolean).join(' ').trim()
  }

  async function check(file) {
    const kind=fromFormat(file.type)
    if (kind==='pdf') {
      const start=await file.slice(0,8).text(),end=await file.slice(-1024).text()
      if (!/^%PDF-[12]\.\d/.test(start) || !/startxref\s+\d+\s+%%EOF\s*$/.test(end)) throw new Error()
    } else if (kind==='md') {
      const content=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())
      if (!content.trim() || content.includes('\0')) throw new Error()
    } else if (kind==='video') {
      const header=new Uint8Array(await file.slice(0,12).arrayBuffer())
      const readable=file.type==='video/webm'
        ? [26,69,223,163].every((b,i)=>header[i]===b)
        : String.fromCharCode(...header.slice(4,8))==='ftyp'
      if (!readable) throw new Error()
    } else {
      const image=new Image()
      image.src=URL.createObjectURL(file)
      try { await image.decode() }
      finally { URL.revokeObjectURL(image.src) }
    }
  }
  return {
    arten: kinds,namen: names,verweis: reference,atMost,fromFormat,determine,uniform,pruefen: check,kurz: short,
    auswahl:[...Object.values(kinds).flatMap(a=>a.formate),'.md','.markdown'].join(','),
    hilfe:'Bitte wähle ein Bild, ein PDF, eine .md-Datei oder ein Video im Format MP4, MOV oder WebM.'
  }
})()

if (typeof module!=='undefined') module.exports=fileTypes
