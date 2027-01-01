import { readFileSync } from 'node:fs'
import { createContext, runInContext } from 'node:vm'
import { randomUUID } from 'node:crypto'

// Die Tests verwenden dieselben Beispieldaten, Verweise und Formulare wie die Webanwendung.
export function arbeitsbereich() {
  const leer={addEventListener() {}}
  const location=new URL('http://127.0.0.1/os/')
  const history={replaceState(_,titel,ziel) { location.href=location.origin+ziel }}
  const kontext=createContext({
    crypto:{randomUUID}, URLSearchParams, location, history, window:leer,
    document:{...leer,querySelector:()=>leer}, starten() {}
  })
  const ausfuehren=code=>runInContext(code,kontext)
  for (const name of ['beispiele','zugang','lesestand','geloescht','gemeinsam','bewerbungen','markdown-it/markdown-it.umd.min','dateiarten','dokumentvorschau','beitraege','verweise','persoenlich','neuerungen','start','arbeit','releaseplanung','feedback','wortsuche','befehle','navigation','anrufe','umfragen','abstimmungen','termine','umfrageanhaenge','auftragswunsch','agenten','bearbeiten','dokumentation','bildzeichen','meldungen','mitte']) {
    const datei=new URL('../apps/web/'+name+'.js',import.meta.url)
    runInContext(readFileSync(datei,'utf8'),kontext,{filename:name+'.js'})
  }
  ausfuehren(`
    daten=ausgangslage()
    ;({projekte,fragen,aufgaben}=daten)
    kontenLaden(daten,{id:1,name:'Kim Beispiel',verwaltung:true},[
      {konto:1,name:'Kim Beispiel',status:'aktiv',verwaltung:true,ort:''}
    ])
    vorbereiten()
  `)
  function oeffnen(ziel) {
    location.href=location.origin+'/os/'+ziel
    return JSON.parse(ausfuehren(`
      adresseBereinigen()
      seiteBestimmen()
      JSON.stringify(navigationspfad())
    `))
  }
  return {oeffnen,ausfuehren,daten:JSON.parse(ausfuehren('JSON.stringify(daten)'))}
}
