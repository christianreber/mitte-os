// Nachbau der dokumentierten Devin-Schnittstelle. Nur auf diesem Rechner, ohne Zugang zu Devin.
import {createServer} from 'node:http'
import {once} from 'node:events'

export const testschluessel='cog_nur_fuer_tests'

export async function devinNachbau(t,{org='org-test',schluessel=testschluessel}={}) {
  const sitzungen=new Map(),anfragen=[],stoerungen=[]
  let nr=0
  const server=createServer(async(req,res)=>{
    const teile=[]
    for await (const teil of req) teile.push(teil)
    const daten=teile.length?JSON.parse(Buffer.concat(teile)):undefined
    const url=new URL(req.url,'http://127.0.0.1')
    const antwort=(status,wert,kopf={})=>{
      res.writeHead(status,{'Content-Type':'application/json',...kopf})
      res.end(JSON.stringify(wert))
    }
    const anfrage={method:req.method,pfad:url.pathname,suche:url.searchParams,daten}
    anfragen.push(anfrage)
    if (req.headers.authorization!=='Bearer '+schluessel) return antwort(401,{detail:'ungültig'})
    const i=stoerungen.findIndex(s=>s.method===req.method && (!s.pfad || s.pfad.test(url.pathname)))
    const stoerung=i<0?null:stoerungen.splice(i,1)[0]
    if (stoerung?.vorher) return stoerung.status?antwort(stoerung.status,{detail:'gestört'},stoerung.kopf):req.socket.destroy()
    // Eine verlorene Antwort: Der Dienst hat die Anfrage bereits ausgeführt.
    const senden=stoerung?()=>req.socket.destroy():antwort

    const v3=url.pathname.startsWith('/v3/')
    if (url.pathname==='/v3/self') return senden(200,{principal_type:'service_user',service_user_id:'su-test',service_user_name:'Test',org_id:org})
    const basis=v3?'/v3/organizations/'+org+'/sessions':'/v1/sessions'
    if (!url.pathname.startsWith(basis)) return antwort(403,{detail:'falsche Organisation'})
    const [,id,teil]=url.pathname.slice(basis.length).split('/')
    const ansicht=s=>v3?{session_id:s.id,url:s.url,status:s.status,status_detail:s.detail,tags:s.tags,pull_requests:s.prs.map(pr_url=>({pr_url,pr_state:'open'}))}:
      {session_id:s.id,url:s.url,status_enum:s.status,pull_request:s.prs[0]?{url:s.prs[0]}:null,
        messages:s.nachrichten.map(m=>({event_id:m.event_id,message:m.message,timestamp:'2026-01-01T00:00:00Z',type:m.source==='devin'?'devin_message':'user_message'}))}
    if (!id && req.method==='GET') {
      const tags=url.searchParams.getAll('tags')
      return senden(200,{items:[...sitzungen.values()].filter(s=>tags.every(tag=>s.tags.includes(tag))).map(ansicht),has_next_page:false,end_cursor:null})
    }
    if (!id) {
      const gleich=daten.idempotent && [...sitzungen.values()].find(s=>s.prompt===daten.prompt)
      const s=gleich || {id:(v3?'':'devin-')+'sitzung'+(++nr),prompt:daten.prompt,tags:daten.tags??[],status:v3?'running':'working',detail:'working',prs:[],nachrichten:[]}
      s.url='https://app.devin.ai/sessions/'+s.id
      if (!gleich) {
        s.nachrichten.push({event_id:s.id+'-anfang',source:'user',message:daten.prompt,created_at:1})
        sitzungen.set(s.id,s)
      }
      return senden(200,ansicht(s))
    }
    const s=sitzungen.get(v3?id.replace(/^devin-/,''):id)
    if (!s || v3 && !id.startsWith('devin-')) return antwort(404,{detail:'nicht gefunden'})
    if (req.method==='DELETE') { s.beendet=true; s.archiviert=url.searchParams.get('archive')==='true'; return senden(200,ansicht(s)) }
    if (teil==='archive') { s.archiviert=true; return senden(200,ansicht(s)) }
    if (teil==='message' || teil==='messages' && req.method==='POST') {
      if (['exit','error'].includes(s.status)) return antwort(404,{detail:'beendet'})
      s.nachrichten.push({event_id:s.id+'-'+s.nachrichten.length,source:'user',message:daten.message,created_at:1})
      return senden(200,v3?ansicht(s):{detail:null})
    }
    if (teil==='messages') {
      const nach=url.searchParams.get('after')
      const ab=nach?Number(nach):0, ende=Math.min(s.nachrichten.length,ab+(s.seite??Number(url.searchParams.get('first')||100)))
      return senden(200,{items:s.nachrichten.slice(ab,ende),end_cursor:ende?String(ende):null,has_next_page:ende<s.nachrichten.length})
    }
    return senden(200,ansicht(s))
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>new Promise(resolve=>{ server.close(resolve); server.closeAllConnections() }))
  const letzte=()=>[...sitzungen.values()].at(-1)
  return {anfragen,sitzungen,stoerungen,letzte,
    env:{DEVIN_API_KEY:schluessel,...schluessel.startsWith('cog_') && {DEVIN_ORG_ID:org},DEVIN_API_BASE_URL:'http://127.0.0.1:'+server.address().port},
    antworten(text,{id,detail,status,pr}={}) {
      const s=letzte()
      s.nachrichten.push({event_id:id??s.id+'-'+s.nachrichten.length,source:'devin',message:text,created_at:1})
      if (detail) s.detail=detail
      if (status) s.status=status
      if (pr) s.prs.push(pr)
    },
    gesendet:()=>anfragen.filter(a=>a.method==='POST' && !a.pfad.endsWith('/archive')).map(a=>a.daten.prompt??a.daten.message)}
}
