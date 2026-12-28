import { S3Client, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3'
import { AudioCodec, EgressClient, EgressStatus, EncodedFileType, EncodingOptions, FileOutput, Output,
  RoomServiceClient, S3Upload, StartEgressRequest, StorageConfig, TemplateSource, VideoCodec } from 'livekit-server-sdk'

const region='eu-central-1'
const namen=['SPEICHER','ID','SCHLUESSEL','SCHREIB_ID','SCHREIB_SCHLUESSEL'].map(n=>'MITTE_AUFNAHME_'+n)

// Ohne diese Zugänge bleibt die Funktion ausgeschaltet. LiveKit erhält ausschließlich
// das getrennte Schreibrecht, nie den Zugang zum Lesen oder Löschen.
export function aufnahmeZugang(env) {
  if (!namen.some(n=>env[n])) return
  if (!namen.every(n=>env[n]) || env.MITTE_AUFNAHME_ID===env.MITTE_AUFNAHME_SCHREIB_ID) {
    throw new Error('Zugänge für Aufnahmen prüfen.')
  }
  const [bucket,accessKeyId,secretAccessKey,accessKey,secret]=namen.map(n=>env[n])
  return {speicher:aufnahmespeicher({bucket,accessKeyId,secretAccessKey}),ziel:{bucket,accessKey,secret,region}}
}

export function aufnahmespeicher({bucket:Bucket,...credentials},client=new S3Client({region,credentials,
  requestHandler:{connectionTimeout:5000,requestTimeout:30000}})) {
  const holen=(Key,Range,abortSignal)=>client.send(new GetObjectCommand({Bucket,Key,Range}),{abortSignal})
  return {
    // Der Webdienst reicht den Datenstrom weiter, ohne die Datei in den Arbeitsspeicher zu laden.
    async strom(datei,bereich,abbruch) {
      try {
        const r=await holen(datei,bereich,abbruch)
        return {inhalt:r.Body,laenge:r.ContentLength,bereich:r.ContentRange}
      } catch (fehler) {
        const status=fehler.$metadata?.httpStatusCode
        if (status===404 || status===416) return {status}
        throw fehler
      }
    },
    // Ein einzelnes Byte genügt, um die Größe ohne ein weiteres Zugriffsrecht zu erfahren.
    async groesse(datei) {
      try {
        const r=await holen(datei,'bytes=0-0')
        r.Body?.destroy?.()
        return Number(r.ContentRange?.split('/')[1]) || 0
      } catch (fehler) {
        // Ein gesperrter Zugriff (403) belegt nicht, dass die Datei fehlt.
        if ([404,416].includes(fehler.$metadata?.httpStatusCode)) return 0
        throw fehler
      }
    },
    async loeschen(datei) { await client.send(new DeleteObjectCommand({Bucket,Key:datei})) }
  }
}

export function aufnahmedienst(zugang,ziel) {
  const adresse=zugang.url.replace(/^ws/,'http')
  const zugriff=[adresse,zugang.key,zugang.secret,{requestTimeout:8}]
  const raeume=new RoomServiceClient(...zugriff),egress=new EgressClient(...zugriff)
  const beendet=e=>[EgressStatus.EGRESS_COMPLETE,EgressStatus.EGRESS_FAILED,EgressStatus.EGRESS_ABORTED,EgressStatus.EGRESS_LIMIT_REACHED].includes(e.status)
  return {
    async anwesende(raum) {
      const liste=await raeume.listParticipants(raum).catch(fehler=>{
        if (fehler.code==='not_found') return []
        throw fehler
      })
      return liste.map(p=>Number(/^mitglied-(\d+)$/.exec(p.identity)?.[1])).filter(Boolean)
    },
    // Der Inhalt ist nur ein Anstoß. Den Stand holt jeder Browser selbst vom Dienst.
    melden:raum=>raeume.sendData(raum,new Uint8Array([1]),0,{topic:'mitte.aufnahme'}),
    async starten(raum,datei) {
      const encoding={width:1280,height:720,framerate:30,videoCodec:VideoCodec.H264_MAIN,videoBitrate:1200,
        audioCodec:AudioCodec.AAC,audioFrequency:48_000,audioBitrate:96}
      const info=await egress.startEgress(new StartEgressRequest({
        roomName:raum,
        source:{case:'template',value:new TemplateSource({layout:'grid'})},
        encoding:{case:'advanced',value:new EncodingOptions(encoding)},
        outputs:[new Output({config:{case:'file',value:new FileOutput({filepath:datei,disableManifest:true,
          fileType:EncodedFileType.MP4})}})],
        storage:new StorageConfig({provider:{case:'s3',value:new S3Upload(ziel)}})
      }))
      return {id:info.egressId,laeuft:info.status===EgressStatus.EGRESS_ACTIVE}
    },
    async stand(id) {
      const [e]=await egress.listEgress({egressId:id}).catch(fehler=>{
        if (fehler.code==='not_found') return []
        throw fehler
      })
      // LiveKit hält abgeschlossene Vorgänge nur eine Zeit lang vor.
      if (!e) return {unbekannt:true}
      if (e.status===EgressStatus.EGRESS_ACTIVE) return {beendet:false,laeuft:true}
      if (e.status===EgressStatus.EGRESS_ENDING) return {beendet:false,stoppt:true}
      // Bei einem einzelnen MP4-Ziel liefert LiveKit Cloud teils nur das Einzelergebnis.
      const datei=e.fileResults[0]??(e.result.case==='file'?e.result.value:undefined)
      const gut=[EgressStatus.EGRESS_COMPLETE,EgressStatus.EGRESS_LIMIT_REACHED].includes(e.status)
      return {beendet:beendet(e),...gut && datei?.size>0n && {
        datei:{dauer:Math.round(Number(datei.duration)/1e9),groesse:Number(datei.size)}}}
    },
    async beenden(id) { await egress.stopEgress(id) },
    async offene(raum) { return (await egress.listEgress({roomName:raum,active:true})).map(e=>e.egressId) }
  }
}
