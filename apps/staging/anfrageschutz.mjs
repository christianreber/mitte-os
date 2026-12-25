import {randomUUID,timingSafeEqual} from 'node:crypto'
import {isIP} from 'node:net'
import {pruefe} from './regeln.mjs'

// Die Weiterleitung setzt diese beiden Felder selbst. Öffentliche Header
// oder die Adresse des letzten Proxys allein belegen keine Herkunft.
export function besucher(req,schluessel) {
  if (!schluessel) return req.socket.remoteAddress
  const beweis=Buffer.from(req.headers['x-mitte-herkunft']||'')
  const erwartet=Buffer.from(schluessel)
  pruefe(erwartet.length>=32 && beweis.length===erwartet.length && timingSafeEqual(beweis,erwartet),403)
  const ip=req.headers['x-mitte-besucher']
  return isIP(ip||'')?ip:req.socket.remoteAddress
}

export function protokoll(req,fehler,testbetrieb) {
  const referenz=randomUUID()
  const weg=req.url.split('?')[0]
  const vorgang=weg==='/api/stand'?(req.method==='PUT'?'Speichern':'Lesen'):
    weg.startsWith('/api/bilder/')?'Anhang':weg.startsWith('/api/bewerb')?'Bewerbung':
    weg.startsWith('/gesundheit')?'Betriebsprüfung':weg.startsWith('/oauth/') || weg==='/mcp'?'MCP':
    weg.startsWith('/api/')?'Schnittstelle':weg.startsWith('/os/')?'Arbeitsbereich':'Website oder Konto'
  const art=['StorageApiError','StorageUnknownError','TypeError','ZodError','AuthApiError','TimeoutError','AbortError'].includes(fehler.name)
    ?fehler.name:fehler.name==='error'?'Datenbank':'Fehler'
  console.error(JSON.stringify({referenz,umgebung:testbetrieb?'Staging':'Produktion',vorgang,art,status:503}))
  return referenz
}

export function wartezeiten() {
  const versuche=new Map()
  return async function versuchen(kennung,aktion) {
    const jetzt=Date.now()
    for (const [k,v] of versuche) if (jetzt>=v.bis) versuche.delete(k)
    const v=versuche.get(kennung)
    if (v?.frei>jetzt) throw Object.assign(new Error('Wartezeit'),{status:429,sekunden:Math.ceil((v.frei-jetzt)/1000)})
    try {
      const antwort=await aktion()
      versuche.delete(kennung)
      return antwort
    } catch (e) {
      if (e.status===401 && versuche.size<10000) {
        const n=(versuche.get(kennung)?.n||0)+1
        const zeit=Date.now()
        versuche.set(kennung,{n,bis:zeit+600000,frei:zeit+(n<3?0:Math.min(60000,2000*2**(n-3)))})
      }
      throw e
    }
  }
}
