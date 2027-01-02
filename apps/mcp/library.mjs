import { readFile } from 'node:fs/promises'
import { Notice } from './session.mjs'
import { plain } from './presentation.mjs'

const sources='https://raw.githubusercontent.com/christianreber/mitte.de/main/bibliothek/quellen.json'
const copy=new URL('../../sources/mitte.de/bibliothek/quellen.json',import.meta.url)
const statistics='https://mitte.de/statistik/aufrufe.csv'
const suggestion='https://github.com/christianreber/mitte.de/issues/new'

export function library(fetchData=fetch) {
  let remember=null
  const text=async url=>{
    const reply=await fetchData(url,{signal:AbortSignal.timeout(15000)})
    if (!reply.ok) throw new Error('Status '+reply.status)
    return reply.text()
  }
  async function load() {
    if (remember?.bis>Date.now()) return remember
    try { remember={liste:JSON.parse(await text(sources)),bis:Date.now()+3600000} } catch {
      // Without network, the bundled revision helps. It may be older.
      const local=await readFile(copy,'utf8').catch(()=>{ throw new Notice('Die Bibliothek ist gerade nicht erreichbar.') })
      remember={liste:JSON.parse(local),bis:Date.now()+60000,hinweis:'Offline-Fassung aus dem Repository, vielleicht nicht aktuell.'}
    }
    return remember
  }
  return {
    async suchen({suche: search='',thema: topic,format,sprache: language,ab: from=0,anzahl: count=15}) {
      const {liste: list,hinweis: notice}=await load(), words=plain(search).split(/\s+/).filter(Boolean)
      const match=list.filter(q=>(!topic || q.themen.includes(plain(topic))) && (!format || plain(q.format)===plain(format)) &&
        (!language || plain(q.sprache)===plain(language)) &&
        words.every(w=>plain([q.titel,q.quelle,q.einordnung,q.format,...q.themen].join('\n')).includes(w)))
      const values=field=>[...new Set(list.flatMap(q=>q[field]))].sort()
      return {gesamt:match.length,hinweis: notice,eintraege:match.slice(from,from+count).map(({titel: title,quelle: source,sprache: language,format,themen: topics,einordnung: classification,datum: date,url,fundstelle: matchPosition,zweitlink: secondLink})=>
        ({titel: title,quelle: source,sprache: language,format,themen: topics,einordnung: classification,datum: date,url,fundstelle: matchPosition,zweitlink: secondLink})),
      ...from+count<match.length && {weiter_ab:from+count},
      ...!match.length && {moeglich:{themen:values('themen'),formate:values('format'),sprachen:values('sprache')}}}
    },
    async suggest({url,was: what}) {
      const {liste: list}=await load(), without=u=>u.replace(/^https?:\/\/(www\.)?/,'').replace(/\/$/,'')
      const existing=list.find(q=>[q.url,q.zweitlink].filter(Boolean).some(u=>without(u)===without(url)))
      if (existing) return {bereits_vorhanden:existing.titel}
      const content=`### Link zur Quelle\n\n${url}\n\n### Was erfahren wir dort?\n\n${what}\n`
      return {hinweis:'Noch nichts gesendet. Die Person öffnet den Link, prüft den Text und reicht ihn auf GitHub selbst ein. Der Vorschlag ist öffentlich.',
        link:suggestion+'?title='+encodeURIComponent('[Bibliothek] Quelle vorschlagen')+'&body='+encodeURIComponent(content)}
    },
    async visits(days=14) {
      const lines=(await text(statistics).catch(()=>{ throw new Notice('Die Statistik ist gerade nicht erreichbar.') })).trim().split(/\r?\n/).map(z=>z.split(','))
      const fields=lines.shift()
      if (fields[0]!=='datum_utc') throw new Notice('Die Statistik hat ein unbekanntes Format.')
      return {hinweis:'Seitenaufrufe je Tag (UTC), keine einzelnen Personen.',tage:lines.slice(-days).map(z=>Object.fromEntries(z.map((w,i)=>[fields[i],/^\d+$/.test(w)?Number(w):w])))}
    }
  }
}
