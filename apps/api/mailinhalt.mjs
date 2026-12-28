import Markdown from '../web/markdown-it/markdown-it.umd.min.js'

// Im Auszug nur lesbaren Text übernehmen. Dateikennungen, Linkziele und
// eingebettete Medien bleiben im Arbeitsbereich.
const markdown=Markdown({html:false})

// Nur sichtbaren Fließtext und ausdrücklich verlinkte Profile für Benachrichtigungen auswerten.
// Zitate, Code, Bildbeschreibungen sowie Titel und Ziele von Seitenlinks bleiben außen vor.
export function erwaehnungsquellen(inhalt) {
  const nummern=new Set()
  const texte=[]
  let zitate=0
  for (const block of markdown.parse(inhalt,{})) {
    if (block.tag==='blockquote') zitate+=block.nesting
    if (zitate || block.type!=='inline') continue
    let imLink=false
    for (const [i,teil] of block.children.entries()) {
      if (teil.type==='link_open') {
        imLink=true
        const id=/^\/os\/mitglieder\/([1-9]\d*)$/.exec(teil.attrGet('href'))?.[1]
        const titel=block.children[i+1]
        if (id && titel?.type==='text' && titel.content.startsWith('@')) nummern.add(Number(id))
      } else if (teil.type==='link_close') imLink=false
      else if (!imLink && teil.type==='text') texte.push(teil.content)
    }
  }
  return {nummern,text:texte.join('\n').toLowerCase()}
}

const kompakt=text=>String(text??'').replace(/[\s\p{Cc}]+/gu,' ').trim()
export function auszug(inhalt,name) {
  let bilder=0,videos=0,pdfs=0,texte=0
  const teile=[]
  for (const block of markdown.parse(inhalt||'',{})) {
    if (block.type==='inline') {
      let zeile='',seite=false
      for (const teil of block.children) {
        if (teil.type==='image') {
          if (teil.attrGet('src')?.startsWith('video:')) videos++
          else if (teil.attrGet('src')?.startsWith('pdf:')) pdfs++
          else if (teil.attrGet('src')?.startsWith('md:')) texte++
          else bilder++
        } else if (['text','code_inline'].includes(teil.type)) {
          // Das @ kennzeichnet einen Seitenverweis nur im Markdown. In der Mail steht der Titel allein.
          zeile+=seite?teil.content.replace(/^@/,''):teil.content
          seite=false
        } else if (teil.type==='link_open') seite=/^\/os\/(?!mitglieder\/)/.test(teil.attrGet('href'))
        else if (teil.type==='link_close') seite=false
        else if (teil.type.endsWith('break')) zeile+=' '
      }
      teile.push(zeile)
    } else if (['fence','code_block'].includes(block.type)) teile.push(block.content)
  }
  const anhang=[bilder && bilder+(bilder===1?' Bild':' Bilder'),videos && videos+(videos===1?' Video':' Videos'),pdfs && pdfs+(pdfs===1?' PDF':' PDFs'),texte && texte+(texte===1?' Markdown-Datei':' Markdown-Dateien')].filter(Boolean).join(' · ')
  let text=kompakt(teile.join(' '))
  // Bei langen Beiträgen den Satz um die Erwähnung mitnehmen.
  if (text.length>500 && name) {
    const stelle=text.toLowerCase().indexOf('@'+name.toLowerCase())
    if (stelle>400 && Array.from(text).length>500) {
      const davor=Array.from(text.slice(0,stelle)).slice(-180).join('')
      text='… '+davor.replace(/^\S{1,40}\s/u,'')+text.slice(stelle)
    }
  }
  const zeichen=Array.from(text)
  if (zeichen.length>500) text=zeichen.slice(0,499).join('').replace(/\s+\S{0,30}$/u,'')+'…'
  return {text,anhang}
}

const status={offen:'Offen',arbeit:'In Arbeit',fertig:'Erledigt',abgelehnt:'Abgelehnt'}
const prioritaeten={hoch:'Hoch',normal:'Normal',niedrig:'Niedrig'}
const phasen=['In Arbeit','Als Nächstes','Später','Abgeschlossen','Geplant']

export function aenderungen(alt,neu,projekte,teams) {
  if (!alt) return []
  const liste=[]
  function feld(key,label,wert=v=>v) {
    if (alt[key]===neu[key]) return
    liste.push([label,kompakt(wert(alt[key])),kompakt(wert(neu[key]))])
  }
  feld('status','Status',v=>status[v])
  feld('phase','Status',v=>phasen[v])
  feld('person',neu.nummer?'Zuständig':'Projektleitung',v=>v||'Noch offen')
  feld('prioritaet','Priorität',v=>prioritaeten[v])
  feld('projekt','Projekt',id=>projekte.get(id)?.titel||'Ohne Projekt')
  feld('team','Team',id=>teams.get(id)?.name||'Noch offen')
  feld('titel','Titel')
  if (alt.inhalt!==neu.inhalt || alt.ziel!==neu.ziel) liste.push(['Beschreibung aktualisiert'])
  return liste
}

export function aufgabendetails(a) {
  return {objekt:'Aufgabe MIT-'+String(a.nummer).padStart(2,'0'),titel:kompakt(a.titel),
    angaben:[['Status',status[a.status]],['Priorität',prioritaeten[a.prioritaet]]]}
}

export function projektbezug(projekt) {
  if (projekt) return {id:projekt.id,titel:kompakt(projekt.titel)}
}
