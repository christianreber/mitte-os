import {z} from 'zod'
import {mobilZugang} from './mobil-zugang.mjs'
import {abgleich} from './mobil-abgleich.mjs'
import {mobilDaten} from './mobil-daten.mjs'
import {pruefe} from './regeln.mjs'
import {seite} from './zugang.mjs'

const konfiguration='/api/v1/app-config/ios'
const anmeldestart='/api/v1/auth/authorize'
const rueckweg='/api/v1/auth/callback'
const widerruf='/api/v1/auth/revoke'
const build=z.number().int().positive().max(2147483647)
const regel=z.strictObject({
  minimumBuild:build,latestBuild:build,latestVersion:z.string().regex(/^\d{1,5}\.\d{1,5}(?:\.\d{1,5})?$/),
  updateUrl:z.string().max(512).regex(/^https:\/\/(?:apps\.apple\.com\/(?:[a-z]{2}\/)?app\/(?:[a-zA-Z0-9._%-]+\/)?id\d+|testflight\.apple\.com\/join\/[a-zA-Z0-9]+)$/)
}).refine(k=>k.latestBuild>=k.minimumBuild)

export function mobilKonfiguration(wert,ursprung) {
  const konfig=regel.parse(wert)
  // Selbst ein falsch gesetzter Schalter darf den gemeinsamen Staging-Datenbestand
  // nicht zum Testdienst für das iPhone machen.
  const url=new URL(ursprung)
  pruefe(url.origin===ursprung && url.protocol==='https:' && url.hostname!=='staging.mitte.de')
  const live=ursprung==='https://mitte.de'
  pruefe(live===konfig.updateUrl.startsWith('https://apps.apple.com/'))
  return Object.freeze(konfig)
}

export function istAppPfad(pfad) {
  return pfad.startsWith('/api/v1/') && pfad!==anmeldestart && pfad!==rueckweg
}

export function mobilRouter({ios,...umgebung}) {
  if (!ios) return null
  let konfig=mobilKonfiguration(ios,umgebung.ursprung)
  // Bei einer ungültigen Änderung behalten laufende Instanzen den letzten gültigen Stand.
  function minimum() {
    if (!Object.isFrozen(ios)) {
      try { konfig=mobilKonfiguration(ios,umgebung.ursprung) } catch {}
    }
    return konfig.minimumBuild
  }
  const zugang=mobilZugang({...umgebung,minimum})
  const synchronisieren=abgleich(umgebung)
  async function bearbeiten(anfrage) {
    const {req,res,url,pfad,method,headers,lesen,json,antwort,html,ip}=anfrage
    res.setHeader('Referrer-Policy','no-referrer')
    pruefe(['GET','POST','PUT'].includes(method),405)

    const grenze=minimum()
    const zulaessig=wert=>{
      pruefe(typeof wert==='string' && /^[1-9]\d{0,9}$/.test(wert) && build.safeParse(Number(wert)).success)
      if (Number(wert)>=grenze) return true
      if (istAppPfad(pfad)) {
        antwort(403,JSON.stringify({code:'APP_UPDATE_REQUIRED',minimumBuild:konfig.minimumBuild}),'application/json; charset=utf-8')
      } else {
        html(seite('Update erforderlich','<p>Aktualisiere MITTE auf deinem iPhone und starte die Anmeldung erneut.</p>'),403)
      }
      return false
    }

    if (!istAppPfad(pfad)) {
      if (pfad===rueckweg) {
        pruefe(method==='GET',405)
        return html(seite('Zurück zur App','<p>Öffne MITTE auf dem iPhone. Falls die Anmeldung nicht abgeschlossen wurde, starte sie dort erneut.</p>'))
      }
      pruefe(pfad===anmeldestart,404)
      pruefe(method==='GET',405)
      return zugang.beginnen({...anfrage,zulaessig})
    }

    pruefe(!headers.cookie && !headers['x-mitte-profil'],403)
    for (const name of ['authorization','x-mitte-build','idempotency-key','content-type']) {
      pruefe((req.headersDistinct[name]?.length??0)<=1)
    }
    if (pfad===konfiguration) {
      pruefe(method==='GET',405)
      return json(konfig)
    }
    if (pfad!==widerruf && !zulaessig(headers['x-mitte-build'])) return
    if (pfad==='/api/v1/auth/token' || pfad===widerruf) {
      pruefe(method==='POST',405)
      pruefe(headers['content-type']?.split(';')[0]==='application/json',415)
      const daten=JSON.parse(await lesen(req,4096))
      if (pfad===widerruf) {
        await zugang.widerrufen(daten,ip)
        return antwort(204)
      }
      return json(await zugang.tauschen(daten,headers['x-mitte-build'],ip))
    }

    const profil=await zugang.anmelden(headers.authorization)
    if (pfad==='/api/v1/auth/devices') {
      pruefe(method==='GET',405)
      return json(await zugang.liste(profil))
    }
    const geraet=/^\/api\/v1\/auth\/devices\/([^/]+)\/revoke$/.exec(pfad)
    if (geraet) {
      pruefe(method==='POST',405)
      await zugang.entfernen(profil,geraet[1])
      return antwort(204)
    }
    pruefe(!pfad.startsWith('/api/v1/auth/'),404)
    pruefe(profil.mobil.eingewilligt,412)
    if (pfad==='/api/v1/sync') {
      pruefe(method==='GET',405)
      return synchronisieren({url,res,profil,json,push:umgebung.push,erneuern:()=>zugang.anmelden(headers.authorization)})
    }
    if (pfad==='/api/v1/push') {
      pruefe(method==='PUT',405)
      pruefe(umgebung.push,404)
      pruefe(headers['content-type']?.split(';')[0]==='application/json',415)
      await umgebung.push.anmelden(profil,JSON.parse(await lesen(req,1024)))
      return antwort(204)
    }
    return mobilDaten({...umgebung,req,res,url,pfad,method,headers,lesen,lesenAnfrage:method==='GET',json,antwort,profil})
  }
  return Object.assign(bearbeiten,{anmeldeziel:zugang.anmeldeziel,verbinden:zugang.verbinden})
}
