import {z} from 'zod'
import {mobileAccess} from './mobile-access.mjs'
import {mobileData} from './mobile-data.mjs'
import {assertThat} from './rules.mjs'
import {page} from './access.mjs'

const configuration='/api/v1/app-config/ios'
const signInStart='/api/v1/auth/authorize'
const returnPath='/api/v1/auth/callback'
const revocation='/api/v1/auth/revoke'
const build=z.number().int().positive().max(2147483647)
const rule=z.strictObject({
  minimumBuild:build,latestBuild:build,latestVersion:z.string().regex(/^\d{1,5}\.\d{1,5}(?:\.\d{1,5})?$/),
  updateUrl:z.string().max(512).regex(/^https:\/\/(?:apps\.apple\.com\/(?:[a-z]{2}\/)?app\/(?:[a-zA-Z0-9._%-]+\/)?id\d+|testflight\.apple\.com\/join\/[a-zA-Z0-9]+)$/)
}).refine(k=>k.latestBuild>=k.minimumBuild)

export function mobileConfiguration(value,origin) {
  const config=rule.parse(value)
  // Even a wrongly set switch must not turn the shared Staging data into the test
  // service for the iPhone.
  const url=new URL(origin)
  assertThat(url.origin===origin && url.protocol==='https:' && url.hostname!=='staging.mitte.de')
  const live=origin==='https://mitte.de'
  assertThat(live===config.updateUrl.startsWith('https://apps.apple.com/'))
  return Object.freeze(config)
}

export function isAppPath(path) {
  return path.startsWith('/api/v1/') && path!==signInStart && path!==returnPath
}

export function mobileRouter({ios,...environment}) {
  if (!ios) return null
  let config=mobileConfiguration(ios,environment.ursprung)
  // On an invalid change, running instances keep the last valid state.
  function minimum() {
    if (!Object.isFrozen(ios)) {
      try { config=mobileConfiguration(ios,environment.ursprung) } catch {}
    }
    return config.minimumBuild
  }
  const access=mobileAccess({...environment,minimum})
  async function edit(request) {
    const {req,res,url,pfad: path,method,headers,lesen: read,json,antwort: reply,html,ip}=request
    res.setHeader('Referrer-Policy','no-referrer')
    assertThat(['GET','POST','PUT'].includes(method),405)

    const limit=minimum()
    const permitted=value=>{
      assertThat(typeof value==='string' && /^[1-9]\d{0,9}$/.test(value) && build.safeParse(Number(value)).success)
      if (Number(value)>=limit) return true
      if (isAppPath(path)) {
        reply(403,JSON.stringify({code:'APP_UPDATE_REQUIRED',minimumBuild:config.minimumBuild}),'application/json; charset=utf-8')
      } else {
        html(page('Update erforderlich','<p>Aktualisiere MITTE auf deinem iPhone und starte die Anmeldung erneut.</p>'),403)
      }
      return false
    }

    if (!isAppPath(path)) {
      if (path===returnPath) {
        assertThat(method==='GET',405)
        return html(page('Zurück zur App','<p>Öffne MITTE auf dem iPhone. Falls die Anmeldung nicht abgeschlossen wurde, starte sie dort erneut.</p>'))
      }
      assertThat(path===signInStart,404)
      assertThat(method==='GET',405)
      return access.beginnen({...request,permitted})
    }

    assertThat(!headers.cookie && !headers['x-mitte-profil'],403)
    for (const name of ['authorization','x-mitte-build','idempotency-key','content-type']) {
      assertThat((req.headersDistinct[name]?.length??0)<=1)
    }
    if (path===configuration) {
      assertThat(method==='GET',405)
      return json(config)
    }
    if (path!==revocation && !permitted(headers['x-mitte-build'])) return
    if (path==='/api/v1/auth/token' || path===revocation) {
      assertThat(method==='POST',405)
      assertThat(headers['content-type']?.split(';')[0]==='application/json',415)
      const data=JSON.parse(await read(req,4096))
      if (path===revocation) {
        await access.widerrufen(data,ip)
        return reply(204)
      }
      return json(await access.tauschen(data,headers['x-mitte-build'],ip))
    }

    const profile=await access.anmelden(headers.authorization)
    if (path==='/api/v1/auth/devices') {
      assertThat(method==='GET',405)
      return json(await access.liste(profile))
    }
    const device=/^\/api\/v1\/auth\/devices\/([^/]+)\/revoke$/.exec(path)
    if (device) {
      assertThat(method==='POST',405)
      await access.entfernen(profile,device[1])
      return reply(204)
    }
    assertThat(!path.startsWith('/api/v1/auth/'),404)
    assertThat(profile.mobil.eingewilligt,412)
    return mobileData({...environment,req,res,url,pfad: path,method,headers,lesen: read,lesenAnfrage:method==='GET',json,antwort: reply,profil: profile})
  }
  return Object.assign(edit,{anmeldeziel:access.anmeldeziel,verbinden:access.verbinden})
}
