// Die Tonwiedergabe hat bereits einen Puffer. Beim erneuten Teilen startet die
// Bildspur dagegen jedes Mal ohne Vorlauf. Höchstens zwei Bildintervalle abwarten,
// überholte Bilder verwerfen und das letzte Bild auch bei unbewegten Folien senden.
const bildrate=30
function bildfolge() {
  let beenden
  return {
    name:'MITTE Bildschirmfreigabe',
    async init({track,localTrack}) {
      const ziel=new MediaStreamTrackGenerator({kind:'video'})
      this.processedTrack=ziel
      beenden=()=>ziel.stop()
      const quelle=new MediaStreamTrackProcessor({track,maxBufferSize:2})
      const leser=quelle.readable.getReader(),schreiber=ziel.writable.getWriter()
      const bilder=[]
      let aktiv=true,sendet=false,uhr
      function leeren() {
        clearTimeout(uhr)
        for (const {bild} of bilder) bild.close()
        bilder.length=0
      }
      beenden=()=>{
        if (!aktiv) return
        aktiv=false
        track.removeEventListener('mute',leeren)
        leeren()
        void leser.cancel().catch(()=>{})
        void schreiber.abort().catch(()=>{})
        ziel.stop()
      }
      const zurueck=()=>{
        if (!aktiv) return
        beenden()
        if (track.readyState==='live' && localTrack.getProcessor()===this) void localTrack.stopProcessor().catch(()=>{})
      }
      async function senden() {
        if (!aktiv || sendet || !bilder.length) return
        clearTimeout(uhr)
        const jetzt=performance.now()
        while (bilder.length>1 && bilder[1].ab<=jetzt) bilder.shift().bild.close()
        const rest=bilder[0].ab-jetzt
        if (rest>1) {
          uhr=setTimeout(senden,rest)
          return
        }
        const {bild}=bilder.shift()
        sendet=true
        try { await schreiber.write(bild) }
        catch { zurueck() }
        finally { bild.close(); sendet=false }
        void senden()
      }
      async function empfangen() {
        while (aktiv) {
          const {value:bild,done}=await leser.read()
          if (done) return zurueck()
          if (!aktiv || track.muted) { bild.close(); continue }
          bilder.push({bild,ab:performance.now()+2000/bildrate})
          // Auch beim Teilen eines anderen Tabs weiterlaufen, wenn der Browser Timer drosselt.
          void senden()
          if (bilder.length>4) bilder.shift().bild.close()
        }
      }
      track.addEventListener('mute',leeren)
      void empfangen().catch(zurueck)
    },
    async destroy() { beenden?.() },
    async restart(optionen) { beenden?.(); await this.init(optionen) }
  }
}

export async function bildschirmTeilen(ich,mitAufnahme) {
  const starten=!ich.isScreenShareEnabled
  if (!starten || !mitAufnahme) return ich.setScreenShareEnabled(starten)
  const info=await ich.setScreenShareEnabled(true,undefined,{
    screenShareEncoding:{maxFramerate:bildrate,maxBitrate:1_600_000},
    simulcast:false,degradationPreference:'maintain-framerate'
  })
  const spur=info?.track
  if (!spur?.setProcessor || !globalThis.MediaStreamTrackProcessor || !globalThis.MediaStreamTrackGenerator) return
  const puffer=bildfolge()
  try { await spur.setProcessor(puffer,false) }
  catch {
    // Die native Freigabe bleibt auch ohne Unterstützung für Einzelbilder benutzbar.
    await puffer.destroy()
    if (spur.getProcessor()===puffer) await spur.stopProcessor().catch(()=>{})
  }
}
