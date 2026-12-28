import {Readable} from 'node:stream'

// Ersetzt LiveKit und S3 im Test. Es entstehen weder Netzverkehr noch echte Aufnahmen.
export function testaufnahme() {
  const dateien=new Map(),vorgaenge=new Map(),raeume=new Map()
  let nr=0
  const u={dateien,vorgaenge,raeume,gemeldet:0,stoerung:false,
    inhalt:Buffer.from('Erfundene Aufnahme mit genug Zeichen.')}
  u.anwesend=(raum,...konten)=>raeume.set(raum,new Set(konten))
  // LiveKit liefert die Datei erst nach dem Ende des Vorgangs.
  u.abschliessen=(gut=true)=>{
    for (const v of vorgaenge.values()) if (!v.fertig) {
      v.fertig=true
      v.gut=gut
      if (gut) dateien.set(v.datei,u.inhalt)
    }
  }
  u.dienst={
    async anwesende(raum){return [...raeume.get(raum)??[]]},
    async melden(){u.gemeldet++},
    async starten(raum,datei){
      if (u.stoerung) throw Error('Kontingent erschöpft')
      const id='EG_'+ ++nr
      vorgaenge.set(id,{raum,datei,fertig:false})
      return {id,laeuft:!u.wartet}
    },
    async stand(id){
      const v=vorgaenge.get(id)
      if (!v) return {unbekannt:true}
      if (!v.fertig) return v.angehalten?{beendet:false,stoppt:true}:{beendet:false,laeuft:!u.wartet}
      return {beendet:v.fertig,...v.gut && {datei:{dauer:125,groesse:u.inhalt.length}}}
    },
    async beenden(id){vorgaenge.get(id).angehalten=true},
    async offene(raum){return [...vorgaenge].filter(([,v])=>v.raum===raum && !v.fertig).map(([id])=>id)}
  }
  u.speicher={
    async strom(datei,bereich){
      const alles=dateien.get(datei)
      if (!alles) return {status:404}
      const [,von,ende]=/^bytes=(\d*)-(\d*)$/.exec(bereich??'')??[]
      const start=von?Number(von):ende?alles.length-Number(ende):0,schluss=von && ende?Math.min(Number(ende),alles.length-1):alles.length-1
      if (start>=alles.length) return {status:416}
      const teil=alles.subarray(start,schluss+1)
      return {inhalt:Readable.from([teil]),laenge:teil.length,...bereich && {bereich:`bytes ${start}-${schluss}/${alles.length}`}}
    },
    async groesse(datei){return dateien.get(datei)?.length??0},
    async loeschen(datei){dateien.delete(datei)}
  }
  return u
}
