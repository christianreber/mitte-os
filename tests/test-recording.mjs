import {Readable} from 'node:stream'

// Replaces LiveKit and S3 in the test. No network traffic or real recordings are
// produced.
export function testRecording() {
  const files=new Map(),operations=new Map(),rooms=new Map()
  let nr=0
  const u={dateien: files,vorgaenge: operations,raeume: rooms,gemeldet:0,stoerung:false,
    inhalt:Buffer.from('Erfundene Aufnahme mit genug Zeichen.')}
  u.anwesend=(room,...accounts)=>rooms.set(room,new Set(accounts))
  // LiveKit delivers the file only after the operation has
  // ended.
  u.abschliessen=(good=true)=>{
    for (const v of operations.values()) if (!v.fertig) {
      v.fertig=true
      v.gut=good
      if (good) files.set(v.datei,u.inhalt)
    }
  }
  u.dienst={
    async anwesende(room){return [...rooms.get(room)??[]]},
    async melden(){u.gemeldet++},
    async starten(room,file){
      if (u.stoerung) throw Error('Kontingent erschöpft')
      const id='EG_'+ ++nr
      operations.set(id,{raum: room,datei: file,fertig:false})
      return {id,laeuft:!u.wartet}
    },
    async stand(id){
      const v=operations.get(id)
      if (!v) return {unbekannt:true}
      if (!v.fertig) return v.angehalten?{beendet:false,stoppt:true}:{beendet:false,laeuft:!u.wartet}
      return {beendet:v.fertig,...v.gut && {datei:{dauer:125,groesse:u.inhalt.length}}}
    },
    async beenden(id){operations.get(id).angehalten=true},
    async offene(room){return [...operations].filter(([,v])=>v.raum===room && !v.fertig).map(([id])=>id)}
  }
  u.speicher={
    async strom(file,area){
      const everything=files.get(file)
      if (!everything) return {status:404}
      const [,from,end]=/^bytes=(\d*)-(\d*)$/.exec(area??'')??[]
      const start=from?Number(from):end?everything.length-Number(end):0,closing=from && end?Math.min(Number(end),everything.length-1):everything.length-1
      if (start>=everything.length) return {status:416}
      const part=everything.subarray(start,closing+1)
      return {inhalt:Readable.from([part]),laenge:part.length,...area && {bereich:`bytes ${start}-${closing}/${everything.length}`}}
    },
    async groesse(file){return files.get(file)?.length??0},
    async loeschen(file){files.delete(file)}
  }
  return u
}
