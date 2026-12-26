import {AccessToken,TrackSource} from 'livekit-server-sdk'

export function konferenzZugang(umgebung=process.env) {
  const {LIVEKIT_URL:url,LIVEKIT_API_KEY:key,LIVEKIT_API_SECRET:secret}=umgebung
  if (!url || !key || !secret || secret.length<32) return
  const lokal=/^ws:\/\/127\.0\.0\.1:\d{1,5}$/.test(url)
  if (!lokal && !/^wss:\/\/[a-z0-9-]+\.livekit\.cloud$/.test(url)) return
  return {url,key,secret,lokal}
}

export async function einlass(t,profil,zugang,jetzt=Date.now()) {
  if (!zugang || !t.kreis.includes(profil.id) || !t.zeit || t.abgesagt || t.ort.art!=='livekit' ||
      jetzt<t.zeit-15*60000 || jetzt>=t.zeit+(t.dauer+15)*60000) {
    throw Object.assign(new Error('Der Raum ist geschlossen.'),{status:403})
  }
  const karte=new AccessToken(zugang.key,zugang.secret,{
    identity:'mitglied-'+profil.id,name:profil.name,ttl:120
  })
  karte.addGrant({roomJoin:true,room:(zugang.raumPraefix??'')+'termin-'+t.id+'-'+t.folge,canPublish:true,
    canSubscribe:true,canPublishData:false,canPublishSources:[TrackSource.CAMERA,TrackSource.MICROPHONE,TrackSource.SCREEN_SHARE,TrackSource.SCREEN_SHARE_AUDIO]})
  return {url:zugang.url,token:await karte.toJwt()}
}

export function konferenzKopf(antwort,zugang) {
  const ziel=zugang?.url
  const quellen=ziel?[ziel,ziel.replace(/^ws/,'http')]:[]
  if (ziel && !zugang.lokal) quellen.push('wss://*.livekit.cloud','https://*.livekit.cloud')
  antwort.setHeader('Permissions-Policy','camera=(self), microphone=(self), display-capture=(self), geolocation=(), payment=()')
  antwort.setHeader('Content-Security-Policy',"default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; media-src 'self' blob:; connect-src 'self' "+quellen.join(' '))
}
