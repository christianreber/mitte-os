import {randomUUID} from 'node:crypto'
import {RoomServiceClient} from 'livekit-server-sdk'
import {zugangskarte} from './konferenz.mjs'

const klingeldauer=45000
// Die Raumseite der anrufenden Person fragt alle zwei Sekunden nach. Schließt sie ihren
// Tab schon beim Laden, soll es nicht bis zum Ende weiterklingeln.
const ruffrist=15000
// Auch im Hintergrund meldet sich eine verbundene Raumseite mindestens einmal pro Minute.
const verbindungsfrist=120000
const nachlauf=60000
const wartezeit=25000

export const anrufpfad=/^\/api\/anrufe(?:\/([a-f0-9-]{36})(?:\/(einlass|beenden))?)?$/

function pruefe(ok,status) {
  if (!ok) throw Object.assign(new Error('Anruf nicht verfügbar.'),{status})
}

// Direkte Anrufe zwischen zwei Mitgliedern. Wie der Wartebereich leben sie nur im
// Arbeitsspeicher der einzelnen Webinstanz. Nur ein unbeantworteter Anruf hinterlässt
// über „verpasst“ eine Nachricht im Chat.
export function anrufe(zugang,person,dienst,verpasst) {
  if (!zugang) return
  const live=dienst??new RoomServiceClient(zugang.url.replace(/^ws/,'http'),zugang.key,zugang.secret,{requestTimeout:4})
  const alle=new Map(),wartende=new Map()
  let geschlossen=false
  const raum=a=>'anruf-'+a.id
  const beteiligt=(a,konto)=>a.von.id===konto || a.an.id===konto
  const laufend=konto=>[...alle.values()].find(a=>a.status!=='beendet' && beteiligt(a,konto))
  const klingelt=konto=>[...alle.values()].find(a=>a.status==='klingelt' && a.an.id===konto)

  function wecken(konto) {
    for (const fertig of [...wartende.get(konto)??[]]) fertig()
  }
  function frist(a,dauer,ablauf) {
    clearTimeout(a.uhr)
    a.uhr=setTimeout(ablauf,dauer).unref()
  }
  function schliessen(a,grund) {
    if (a.status==='beendet') return
    a.status='beendet'
    a.grund=grund
    frist(a,nachlauf,()=>alle.delete(a.id))
    wecken(a.an.id)
    if (grund==='verpasst') Promise.resolve().then(()=>verpasst?.(a.von.id,a.an.id,Date.now())).catch(()=>
      console.warn('Ein verpasster Anruf konnte nicht im Chat vermerkt werden.'))
    // Wer noch verbunden ist, erfährt das Ende sofort über den Videodienst.
    live.deleteRoom(raum(a)).catch(fehler=>{
      if (fehler.code!=='not_found') console.warn('Das sofortige Ende des Anrufs konnte nicht bestätigt werden.')
    })
  }
  function lebt(a,konto) {
    if (a.status==='verbunden') frist(a,verbindungsfrist,()=>schliessen(a,'aufgelegt'))
    if (a.status==='klingelt' && a.von.id===konto) {
      frist(a,Math.max(0,Math.min(ruffrist,a.beginn+klingeldauer-Date.now())),()=>schliessen(a,'verpasst'))
    }
  }
  function holen(id,konto) {
    const a=alle.get(id)
    pruefe(a && beteiligt(a,konto),404)
    return a
  }
  const sicht=a=>({id:a.id,von:a.von.id,an:a.an.id,beginn:a.beginn,status:a.status,...(a.grund?{grund:a.grund}:{})})

  async function starten(profil,an) {
    pruefe(!profil.freigabe,403)
    pruefe(Number.isSafeInteger(an) && an>0 && an!==profil.id,400)
    const ziel=await person(an)
    pruefe(ziel,404)
    // Rufen sich zwei Personen gleichzeitig an, treffen sie sich im ersten Anruf.
    const entgegen=klingelt(profil.id)
    if (entgegen?.von.id===an) return {id:entgegen.id,status:'klingelt'}
    if (laufend(profil.id)) return {status:'belegt'}
    if (laufend(an)) return {status:'besetzt'}
    pruefe(!geschlossen && alle.size<500,429)
    const a={id:randomUUID(),von:{id:profil.id,name:profil.name},an:{id:an,name:ziel.name},beginn:Date.now(),status:'klingelt'}
    alle.set(a.id,a)
    lebt(a,profil.id)
    wecken(an)
    return {id:a.id,status:a.status}
  }

  // Die Antwort kommt sofort, wenn der Browser einen anderen Stand kennt, sonst erst
  // bei einer Änderung. So klingelt es ohne Verzögerung und ohne ständige Abfragen.
  function eingehend(konto,bekannt,abbruch) {
    const stand=()=>{
      const a=klingelt(konto)
      return {anruf:a?{id:a.id,von:a.von.id,name:a.von.name}:null}
    }
    if (geschlossen || abbruch?.aborted || (stand().anruf?.id??'')!==(bekannt??'')) return Promise.resolve(stand())
    return new Promise(resolve=>{
      const liste=wartende.get(konto)??new Set()
      wartende.set(konto,liste)
      function fertig() {
        clearTimeout(uhr)
        abbruch?.removeEventListener('abort',fertig)
        liste.delete(fertig)
        if (!liste.size && wartende.get(konto)===liste) wartende.delete(konto)
        resolve(stand())
      }
      const uhr=setTimeout(fertig,wartezeit).unref()
      abbruch?.addEventListener('abort',fertig,{once:true})
      liste.add(fertig)
      // Mehrere Geräte sind üblich, beliebig viele offene Anfragen nicht.
      if (liste.size>12) liste.values().next().value()
    })
  }

  async function einlass(id,profil) {
    pruefe(!profil.freigabe,403)
    const a=holen(id,profil.id)
    pruefe(a.status!=='beendet',409)
    if (a.status==='klingelt' && a.an.id===profil.id) {
      a.status='verbunden'
      wecken(a.an.id)
    }
    lebt(a,profil.id)
    return zugangskarte(raum(a),profil,zugang,120)
  }
  function stand(id,konto) {
    const a=holen(id,konto)
    lebt(a,konto)
    return sicht(a)
  }
  function beenden(id,konto) {
    const a=holen(id,konto)
    schliessen(a,a.status==='verbunden'?'aufgelegt':a.an.id===konto?'abgelehnt':'verpasst')
    return sicht(a)
  }
  // Beim Beenden des Dienstes dürfen offene Anfragen das Herunterfahren nicht aufhalten.
  function stoppen() {
    geschlossen=true
    for (const konto of [...wartende.keys()]) wecken(konto)
  }
  const personen=(id,konto)=>{
    const a=alle.get(id)
    return a && beteiligt(a,konto)?[a.von.id,a.an.id]:undefined
  }
  return {starten,eingehend,einlass,stand,beenden,personen,stoppen}
}
