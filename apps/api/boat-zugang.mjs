import { createHash, randomBytes } from 'node:crypto'
import { laufzeit } from './boat.mjs'

const rechte='account.read environment.read sandbox.read sandbox.create sandbox.delete-own agent.prompt exec network.write host'
const oauth='https://boat.dev/api/boat/oauth2/'
const zufall=()=>randomBytes(32).toString('base64url')
const wer=p=>p.id+'/'+(p.generation??0)
const reserve=(laufzeit+60)*1000

// Die Freigabe gehört genau einem MITTE-Konto. Keine Weitergabe an Browser,
// MCP, VM oder Datenbank. Nach Ablauf ist eine neue Anmeldung nötig.
export function boatZugang({client=process.env.MITTE_BOAT_CLIENT_ID,geheimnis=process.env.MITTE_BOAT_CLIENT_SECRET,
    abrufen=fetch,lokal}={}) {
  const verbindungen=new Map(),anfragen=new Map()
  function finden(profil) {
    const v=verbindungen.get(wer(profil))
    if (v && v.bis>Date.now()+reserve) return v
    if (lokal?.konto===profil.id && lokal.token) return lokal
  }
  function stand(profil) {
    const v=finden(profil)
    return {eingerichtet:!!(client && geheimnis || v),verbunden:!!v,trennbar:!!v && v!==lokal}
  }
  function anmelden(profil,ursprung) {
    if (!client || !geheimnis) return
    const ziel=ursprung+'/api/agenten/rueckkehr'
    const id=wer(profil)
    const alt=anfragen.get(id)
    if (alt && !alt.tauscht && alt.ziel===ziel && alt.sitzung===profil.kennung && alt.bis>Date.now()+60000) return alt.link
    const state=zufall(),pruefwert=zufall()
    const a={state,pruefwert,ziel,sitzung:profil.kennung,bis:Date.now()+600000}
    anfragen.set(id,a)
    setTimeout(()=>{ if (anfragen.get(id)===a) anfragen.delete(id) },600000).unref()
    a.link=oauth+'authorize?'+new URLSearchParams({response_type:'code',client_id:client,redirect_uri:ziel,
      scope:rechte,state,code_challenge:createHash('sha256').update(pruefwert).digest('base64url'),code_challenge_method:'S256'})
    return a.link
  }
  async function senden(weg,werte) {
    return abrufen(oauth+weg,{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),body:new URLSearchParams(werte)})
  }
  async function trennen(profil,beenden) {
    const id=wer(profil),v=verbindungen.get(id)
    anfragen.delete(id)
    verbindungen.delete(id)
    await beenden?.()
    if (!v) return true
    clearTimeout(v.uhr)
    return senden('revoke',{token:v.widerruf}).then(a=>a.ok,()=>false)
  }
  async function verbinden(profil,url,pruefen) {
    const id=wer(profil),a=anfragen.get(id),p=url.searchParams
    if (!a || a.state!==p.get('state') || a.sitzung!==profil.kennung || a.bis<=Date.now() ||
        p.get('iss')!=='https://boat.dev' || a.ziel!==url.origin+url.pathname) return false
    if (a.tauscht) return false
    a.tauscht=true
    if (!p.get('code') || p.has('error')) return false
    const antwort=await senden('token',{client_id:client,client_secret:geheimnis,redirect_uri:a.ziel,code_verifier:a.pruefwert,
      grant_type:'authorization_code',code:p.get('code')})
    if (!antwort.ok) return false
    const {access_token:token,refresh_token:widerruf,scope,expires_in:sekunden}=await antwort.json()
    const geltung=Math.min(3600,sekunden)*1000
    try {
      await pruefen()
      if (anfragen.get(id)!==a || !token || !widerruf || !(geltung>reserve) ||
          !rechte.split(' ').every(r=>scope?.split(' ').includes(r))) throw new Error()
    } catch {
      if (widerruf) await senden('revoke',{token:widerruf}).catch(()=>{})
      return false
    }
    anfragen.delete(id)
    const alt=verbindungen.get(id)
    if (alt) clearTimeout(alt.uhr)
    const v={token,widerruf,bis:Date.now()+geltung}
    v.uhr=setTimeout(()=>{ if (verbindungen.get(id)===v) verbindungen.delete(id) },geltung).unref()
    verbindungen.set(id,v)
    return true
  }
  const gueltig=(profil,v)=>v===lokal || (v===verbindungen.get(wer(profil)) && v.bis>Date.now())
  return {stand,finden,gueltig,anmelden,verbinden,trennen}
}
