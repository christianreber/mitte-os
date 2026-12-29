import { z } from 'zod'

// Nur feste, grobe Zeitwerte aus dem Browser annehmen. Fehlende Server-Timing-
// Angaben sind unbekannt und dürfen nicht wie eine schnelle Antwort aussehen.
const dauer=z.int().min(0).max(300000).multipleOf(50)
const bericht=z.strictObject({
  gesamt:dauer.min(2000), html:dauer, oberflaeche:dauer, antwort:dauer,
  uebertragung:dauer, anzeige:dauer,
  htmlServer:dauer.nullable(), htmlDatenbank:dauer.nullable(),
  datenServer:dauer.nullable(), datenbank:dauer.nullable()
})

function protokoll(testbetrieb,abschnitt,zeiten) {
  console.info(JSON.stringify({vorgang:'Ladezeit',umgebung:testbetrieb?'Staging':'Produktion',abschnitt,...zeiten}))
}

export function browserzeit(testbetrieb,werte) {
  protokoll(testbetrieb,'Dashboard',bericht.parse(werte))
}

export function startmessung(url,method,pool,testbetrieb) {
  if (method!=='GET') return
  const {pathname,searchParams}=url
  let abschnitt
  if (pathname==='/' || pathname==='/api/sitzung') abschnitt='Einstieg'
  else if (['/os/','/os/start','/os/start/'].includes(pathname)) abschnitt='Seite'
  else if (pathname==='/api/stand' && searchParams.get('abgleich')==='1' &&
      !searchParams.has('seit') && !searchParams.has('posteingang')) abschnitt='Daten'
  else return

  const beginn=performance.now()
  let datenbank=0, angemeldet=false
  async function messen(aktion) {
    const ab=performance.now()
    try { return await aktion() } finally { datenbank+=performance.now()-ab }
  }
  return {
    async sitzung(lesen) {
      const profil=await messen(lesen)
      angemeldet=!!profil
      return profil
    },
    // Nur diese Transaktion umschließen. Die gemeinsame Verbindung bleibt
    // unverändert und die Aufbereitung zwischen den Abfragen zählt zum Server.
    pool:{
      async connect() {
        const db=await messen(()=>pool.connect())
        return {query:(...args)=>messen(()=>db.query(...args)),release:()=>db.release()}
      }
    },
    abschliessen(res) {
      if (!angemeldet) return
      const server=Math.round(performance.now()-beginn)
      const db=Math.round(datenbank)
      res.setHeader('Server-Timing',`mitte;dur=${server}, db;dur=${db}`)
      if (server>=1000) protokoll(testbetrieb,abschnitt,{server,datenbank:db})
    }
  }
}
