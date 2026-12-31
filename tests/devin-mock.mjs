// Mock of the documented Devin API. Only on this machine, without access to Devin.
import {createServer} from 'node:http'
import {once} from 'node:events'

export const testKey='cog_only_for_tests'

export async function devinMock(t,{org='org-test',key=testKey}={}) {
  const sessions=new Map(),requests=[],faults=[]
  let count=0
  const server=createServer(async(req,res)=>{
    const chunks=[]
    for await (const chunk of req) chunks.push(chunk)
    const data=chunks.length?JSON.parse(Buffer.concat(chunks)):undefined
    const url=new URL(req.url,'http://127.0.0.1')
    const answer=(status,value,header={})=>{
      res.writeHead(status,{'Content-Type':'application/json',...header})
      res.end(JSON.stringify(value))
    }
    const request={method:req.method,path:url.pathname,search:url.searchParams,data}
    requests.push(request)
    if (req.headers.authorization!=='Bearer '+key) return answer(401,{detail:'invalid'})
    const i=faults.findIndex(s=>s.method===req.method && (!s.path || s.path.test(url.pathname)))
    const fault=i<0?null:faults.splice(i,1)[0]
    if (fault?.before) return fault.status?answer(fault.status,{detail:'faulty'},fault.header):req.socket.destroy()
    // A lost response: the service has already carried out the request.
    const send=fault?()=>req.socket.destroy():answer

    const v3=url.pathname.startsWith('/v3/')
    if (url.pathname==='/v3/self') return send(200,{principal_type:'service_user',service_user_id:'su-test',service_user_name:'Test',org_id:org})
    const base=v3?'/v3/organizations/'+org+'/sessions':'/v1/sessions'
    if (!url.pathname.startsWith(base)) return answer(403,{detail:'wrong organization'})
    const [,id,part]=url.pathname.slice(base.length).split('/')
    const view=s=>v3?{session_id:s.id,url:s.url,status:s.status,status_detail:s.detail,tags:s.tags,pull_requests:s.prs.map(pr_url=>({pr_url,pr_state:'open'}))}:
      {session_id:s.id,url:s.url,status_enum:s.status,pull_request:s.prs[0]?{url:s.prs[0]}:null,
        messages:s.messages.map(m=>({event_id:m.event_id,message:m.message,timestamp:'2026-01-01T00:00:00Z',type:m.source==='devin'?'devin_message':'user_message'}))}
    if (!id && req.method==='GET') {
      const tags=url.searchParams.getAll('tags')
      return send(200,{items:[...sessions.values()].filter(s=>tags.every(tag=>s.tags.includes(tag))).map(view),has_next_page:false,end_cursor:null})
    }
    if (!id) {
      const same=data.idempotent && [...sessions.values()].find(s=>s.prompt===data.prompt)
      const s=same || {id:(v3?'':'devin-')+'session'+(++count),prompt:data.prompt,tags:data.tags??[],status:v3?'running':'working',detail:'working',prs:[],messages:[]}
      s.url='https://app.devin.ai/sessions/'+s.id
      if (!same) {
        s.messages.push({event_id:s.id+'-start',source:'user',message:data.prompt,created_at:1})
        sessions.set(s.id,s)
      }
      return send(200,view(s))
    }
    const s=sessions.get(v3?id.replace(/^devin-/,''):id)
    if (!s || v3 && !id.startsWith('devin-')) return answer(404,{detail:'not found'})
    if (req.method==='DELETE') { s.ended=true; s.archived=url.searchParams.get('archive')==='true'; return send(200,view(s)) }
    if (part==='archive') { s.archived=true; return send(200,view(s)) }
    if (part==='message' || part==='messages' && req.method==='POST') {
      if (['exit','error'].includes(s.status)) return answer(404,{detail:'over'})
      s.messages.push({event_id:s.id+'-'+s.messages.length,source:'user',message:data.message,created_at:1})
      return send(200,v3?view(s):{detail:null})
    }
    if (part==='messages') {
      const after=url.searchParams.get('after')
      const from=after?Number(after):0, until=Math.min(s.messages.length,from+(s.pageSize??Number(url.searchParams.get('first')||100)))
      return send(200,{items:s.messages.slice(from,until),end_cursor:until?String(until):null,has_next_page:until<s.messages.length})
    }
    return send(200,view(s))
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>new Promise(resolve=>{ server.close(resolve); server.closeAllConnections() }))
  const latest=()=>[...sessions.values()].at(-1)
  return {requests,sessions,faults,latest,
    env:{DEVIN_API_KEY:key,...key.startsWith('cog_') && {DEVIN_ORG_ID:org},DEVIN_API_BASE_URL:'http://127.0.0.1:'+server.address().port},
    reply(text,{id,detail,status,pr}={}) {
      const s=latest()
      s.messages.push({event_id:id??s.id+'-'+s.messages.length,source:'devin',message:text,created_at:1})
      if (detail) s.detail=detail
      if (status) s.status=status
      if (pr) s.prs.push(pr)
    },
    sent:()=>requests.filter(a=>a.method==='POST' && !a.path.endsWith('/archive')).map(a=>a.data.prompt??a.data.message)}
}
