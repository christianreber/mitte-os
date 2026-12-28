// Eine Liste für Auswahl, Prüfung, Vorschau und Fehlermeldungen im Browser.
// Der Server prüft unabhängig davon, siehe apps/api/medien.mjs. Ein Test vergleicht beide.
const dateiarten=(()=>{
  const mb=1024*1024
  const arten={
    bild:{titel:'Bild',formate:['image/png','image/jpeg','image/gif','image/webp','image/avif']},
    pdf:{titel:'PDF',formate:['application/pdf'],dokument:true},
    video:{titel:'Video',formate:['video/mp4','video/webm','video/quicktime']},
    md:{titel:'Markdown',formate:['text/markdown'],endung:/\.(?:md|markdown)$/i,grenze:mb,dokument:true}
  }
  const namen=Object.keys(arten).join('|')
  // Ein Markdown-Ziel darf in spitzen Klammern stehen und einen Titel tragen.
  const titel=String.raw`(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\((?:\\.|[^)\\])*\))`
  const verweis=new RegExp(String.raw`!\[([^\]\n]*)\]\(\s*<?(${namen}):([a-f0-9]{16})>?(?:\s+${titel})?\s*\)`,'g')
  const hoechstens=art=>arten[art].grenze||10*mb
  const vonFormat=format=>Object.keys(arten).find(art=>arten[art].formate.includes(format))
  // Für .md melden Browser je nach System kein oder ein allgemeines Format.
  function bestimmen(datei) {
    const nachName=Object.keys(arten).find(art=>arten[art].endung?.test(datei.name||''))
    return nachName || (vonFormat(datei.type)==='md'?undefined:vonFormat(datei.type))
  }
  const einheitlich=(datei,art)=>art==='md'?new Blob([datei],{type:arten.md.formate[0]}):datei

  async function pruefen(datei) {
    const art=vonFormat(datei.type)
    if (art==='pdf') {
      const anfang=await datei.slice(0,8).text(),ende=await datei.slice(-1024).text()
      if (!/^%PDF-[12]\.\d/.test(anfang) || !/startxref\s+\d+\s+%%EOF\s*$/.test(ende)) throw new Error()
    } else if (art==='md') {
      const inhalt=new TextDecoder('utf-8',{fatal:true}).decode(await datei.arrayBuffer())
      if (!inhalt.trim() || inhalt.includes('\0')) throw new Error()
    } else if (art==='video') {
      const kopf=new Uint8Array(await datei.slice(0,12).arrayBuffer())
      const lesbar=datei.type==='video/webm'
        ? [26,69,223,163].every((b,i)=>kopf[i]===b)
        : String.fromCharCode(...kopf.slice(4,8))==='ftyp'
      if (!lesbar) throw new Error()
    } else {
      const bild=new Image()
      bild.src=URL.createObjectURL(datei)
      try { await bild.decode() }
      finally { URL.revokeObjectURL(bild.src) }
    }
  }
  return {
    arten,namen,verweis,hoechstens,vonFormat,bestimmen,einheitlich,pruefen,
    auswahl:[...Object.values(arten).flatMap(a=>a.formate),'.md','.markdown'].join(','),
    hilfe:'Bitte wähle ein Bild, ein PDF, eine .md-Datei oder ein Video im Format MP4, MOV oder WebM.'
  }
})()
