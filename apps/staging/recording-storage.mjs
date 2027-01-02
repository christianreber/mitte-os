import { S3Client, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3'
import { AudioCodec, EgressClient, EgressStatus, EncodedFileType, EncodingOptions, FileOutput, Output,
  RoomServiceClient, S3Upload, StartEgressRequest, StorageConfig, TemplateSource, VideoCodec } from 'livekit-server-sdk'

const region='eu-central-1'
const names=['SPEICHER','ID','SCHLUESSEL','SCHREIB_ID','SCHREIB_SCHLUESSEL'].map(n=>'MITTE_AUFNAHME_'+n)

// Without these credentials, the feature stays disabled. LiveKit only receives the
// separate write permission, never access to read or delete.
export function recordingAccess(env) {
  if (!names.some(n=>env[n])) return
  if (!names.every(n=>env[n]) || env.MITTE_AUFNAHME_ID===env.MITTE_AUFNAHME_SCHREIB_ID) {
    throw new Error('Zugänge für Aufnahmen prüfen.')
  }
  const [bucket,accessKeyId,secretAccessKey,accessKey,secret]=names.map(n=>env[n])
  return {speicher:recordingStorage({bucket,accessKeyId,secretAccessKey}),ziel:{bucket,accessKey,secret,region}}
}

export function recordingStorage({bucket:Bucket,...credentials},client=new S3Client({region,credentials,
  requestHandler:{connectionTimeout:5000,requestTimeout:30000}})) {
  const fetchData=(Key,Range,abortSignal)=>client.send(new GetObjectCommand({Bucket,Key,Range}),{abortSignal})
  return {
    // The web service passes the data stream through without loading the file into memory.
    async strom(file,area,abort) {
      try {
        const r=await fetchData(file,area,abort)
        return {inhalt:r.Body,laenge:r.ContentLength,bereich:r.ContentRange}
      } catch (error) {
        const status=error.$metadata?.httpStatusCode
        if (status===404 || status===416) return {status}
        throw error
      }
    },
    // A single byte is enough to learn the size without another access permission.
    async groesse(file) {
      try {
        const r=await fetchData(file,'bytes=0-0')
        r.Body?.destroy?.()
        return Number(r.ContentRange?.split('/')[1]) || 0
      } catch (error) {
        // A forbidden access (403) does not prove that the file is
        // missing.
        if ([404,416].includes(error.$metadata?.httpStatusCode)) return 0
        throw error
      }
    },
    async loeschen(file) { await client.send(new DeleteObjectCommand({Bucket,Key:file})) }
  }
}

export function recordingService(access,target) {
  const address=access.url.replace(/^ws/,'http')
  const permission=[address,access.key,access.secret,{requestTimeout:8}]
  const rooms=new RoomServiceClient(...permission),egress=new EgressClient(...permission)
  const ended=e=>[EgressStatus.EGRESS_COMPLETE,EgressStatus.EGRESS_FAILED,EgressStatus.EGRESS_ABORTED,EgressStatus.EGRESS_LIMIT_REACHED].includes(e.status)
  return {
    async anwesende(room) {
      const list=await rooms.listParticipants(room).catch(error=>{
        if (error.code==='not_found') return []
        throw error
      })
      return list.map(p=>Number(/^mitglied-(\d+)$/.exec(p.identity)?.[1])).filter(Boolean)
    },
    // The content is only a nudge. Each browser fetches the state from the service
    // itself.
    melden:room=>rooms.sendData(room,new Uint8Array([1]),0,{topic:'mitte.aufnahme'}),
    async starten(room,file) {
      const encoding={width:1280,height:720,framerate:30,videoCodec:VideoCodec.H264_MAIN,videoBitrate:1200,
        audioCodec:AudioCodec.AAC,audioFrequency:48_000,audioBitrate:96}
      const info=await egress.startEgress(new StartEgressRequest({
        roomName:room,
        source:{case:'template',value:new TemplateSource({layout:'grid'})},
        encoding:{case:'advanced',value:new EncodingOptions(encoding)},
        outputs:[new Output({config:{case:'file',value:new FileOutput({filepath:file,disableManifest:true,
          fileType:EncodedFileType.MP4})}})],
        storage:new StorageConfig({provider:{case:'s3',value:new S3Upload(target)}})
      }))
      return {id:info.egressId,laeuft:info.status===EgressStatus.EGRESS_ACTIVE}
    },
    async stand(id) {
      const [e]=await egress.listEgress({egressId:id}).catch(error=>{
        if (error.code==='not_found') return []
        throw error
      })
      // LiveKit only keeps completed operations for a while.
      if (!e) return {unbekannt:true}
      if (e.status===EgressStatus.EGRESS_ACTIVE) return {beendet:false,laeuft:true}
      if (e.status===EgressStatus.EGRESS_ENDING) return {beendet:false,stoppt:true}
      // With a single MP4 target, LiveKit Cloud sometimes returns only the single
      // result.
      const file=e.fileResults[0]??(e.result.case==='file'?e.result.value:undefined)
      const good=[EgressStatus.EGRESS_COMPLETE,EgressStatus.EGRESS_LIMIT_REACHED].includes(e.status)
      return {beendet:ended(e),...good && file?.size>0n && {
        datei:{dauer:Math.round(Number(file.duration)/1e9),groesse:Number(file.size)}}}
    },
    async beenden(id) { await egress.stopEgress(id) },
    async offene(room) { return (await egress.listEgress({roomName:room,active:true})).map(e=>e.egressId) }
  }
}
