import Markdown from '../web/markdown-it/markdown-it.umd.min.js'

// Only take readable text into the excerpt. File IDs, link targets, and
// embedded media stay in the workspace.
const markdown=Markdown({html:false})

// Only evaluate visible body text and explicitly linked profiles for notifications. Quotes,
// code, image descriptions, and titles and targets of page links are left out.
export function mentionSources(content) {
  const numbers=new Set()
  const texts=[]
  let quotes=0
  for (const block of markdown.parse(content,{})) {
    if (block.tag==='blockquote') quotes+=block.nesting
    if (quotes || block.type!=='inline') continue
    let inLink=false
    for (const [i,part] of block.children.entries()) {
      if (part.type==='link_open') {
        inLink=true
        const id=/^\/os\/mitglieder\/([1-9]\d*)$/.exec(part.attrGet('href'))?.[1]
        const title=block.children[i+1]
        if (id && title?.type==='text' && title.content.startsWith('@')) numbers.add(Number(id))
      } else if (part.type==='link_close') inLink=false
      else if (!inLink && part.type==='text') texts.push(part.content)
    }
  }
  return {nummern: numbers,text:texts.join('\n').toLowerCase()}
}

const compact=text=>String(text??'').replace(/[\s\p{Cc}]+/gu,' ').trim()
export function excerpt(content,name) {
  let images=0,videos=0,pdfs=0,texts=0
  const parts=[]
  for (const block of markdown.parse(content||'',{})) {
    if (block.type==='inline') {
      let line='',page=false
      for (const part of block.children) {
        if (part.type==='image') {
          if (part.attrGet('src')?.startsWith('video:')) videos++
          else if (part.attrGet('src')?.startsWith('pdf:')) pdfs++
          else if (part.attrGet('src')?.startsWith('md:')) texts++
          else images++
        } else if (['text','code_inline'].includes(part.type)) {
          // The @ marks a page reference only in Markdown. In the mail the title stands alone.
          line+=page?part.content.replace(/^@/,''):part.content
          page=false
        } else if (part.type==='link_open') page=/^\/os\/(?!mitglieder\/)/.test(part.attrGet('href'))
        else if (part.type==='link_close') page=false
        else if (part.type.endsWith('break')) line+=' '
      }
      parts.push(line)
    } else if (['fence','code_block'].includes(block.type)) parts.push(block.content)
  }
  const attachment=[images && images+(images===1?' Bild':' Bilder'),videos && videos+(videos===1?' Video':' Videos'),pdfs && pdfs+(pdfs===1?' PDF':' PDFs'),texts && texts+(texts===1?' Markdown-Datei':' Markdown-Dateien')].filter(Boolean).join(' · ')
  let text=compact(parts.join(' '))
  // For long posts, include the sentence around the mention.
  if (text.length>500 && name) {
    const place=text.toLowerCase().indexOf('@'+name.toLowerCase())
    if (place>400 && Array.from(text).length>500) {
      const before=Array.from(text.slice(0,place)).slice(-180).join('')
      text='… '+before.replace(/^\S{1,40}\s/u,'')+text.slice(place)
    }
  }
  const sign=Array.from(text)
  if (sign.length>500) text=sign.slice(0,499).join('').replace(/\s+\S{0,30}$/u,'')+'…'
  return {text,anhang: attachment}
}

const status={offen:'Offen',arbeit:'In Arbeit',fertig:'Erledigt',abgelehnt:'Abgelehnt'}
const priorities={hoch:'Hoch',normal:'Normal',niedrig:'Niedrig'}
const phases=['In Arbeit','Als Nächstes','Später','Abgeschlossen','Geplant']

export function changes(old,fresh,projects,teams) {
  if (!old) return []
  const list=[]
  function field(key,label,value=v=>v) {
    if (old[key]===fresh[key]) return
    list.push([label,compact(value(old[key])),compact(value(fresh[key]))])
  }
  field('status','Status',v=>status[v])
  field('phase','Status',v=>phases[v])
  field('person',fresh.nummer?'Zuständig':'Projektleitung',v=>v||'Noch offen')
  field('prioritaet','Priorität',v=>priorities[v])
  field('projekt','Projekt',id=>projects.get(id)?.titel||'Ohne Projekt')
  field('team','Team',id=>teams.get(id)?.name||'Noch offen')
  field('titel','Titel')
  if (old.inhalt!==fresh.inhalt || old.ziel!==fresh.ziel) list.push(['Beschreibung aktualisiert'])
  return list
}

export function taskDetails(a) {
  return {objekt:'Aufgabe MIT-'+String(a.nummer).padStart(2,'0'),titel:compact(a.titel),
    angaben:[['Status',status[a.status]],['Priorität',priorities[a.prioritaet]]]}
}

export function projectReference(project) {
  if (project) return {id:project.id,titel:compact(project.titel)}
}
