// One hostname, one preview service. No route on the live or staging domains.
const site='https://dev.mitte.de'
const target='https://mitte-os-expo-vorschau.onrender.com'

export default {
  async fetch(request) {
    const url=new URL(request.url)
    const method=request.method
    if (url.hostname!=='dev.mitte.de') return new Response(null,{status:404})
    if (url.origin!==site) return new Response(null,{status:403})
    const read=method==='GET' || method==='HEAD'
    if (!read && !['POST','PUT'].includes(method)) return new Response(null,{status:405})
    const origin=request.headers.get('Origin')
    const callback=url.pathname==='/__preview/finish'
    if (callback) {
      if (method!=='POST' || url.search || origin!=='https://mitte.de') return new Response(null,{status:403})
    } else if ((!read || origin!==null) && origin!==site) return new Response(null,{status:403})
    const headers=new Headers()
    for (const key of ['accept','user-agent','content-type','x-mitte-profil','range','if-none-match']) {
      const value=request.headers.get(key)
      if (value) headers.set(key,value)
    }
    const cookies=(request.headers.get('Cookie')??'').split(/;\s*/).filter(value=>
      value.startsWith('__Host-preview=') || value.startsWith('__Host-preview-state=') || value.startsWith('__Host-mitte-'))
    if (cookies.length) headers.set('Cookie',cookies.join('; '))
    headers.set('X-Preview-Site',site)
    if (origin) headers.set('Origin',callback?origin:target)
    const response=await fetch(target+url.pathname+url.search,{
      method,headers,body:read?null:request.body,redirect:'manual',cache:'no-store'
    })
    const location=response.headers.get('Location')
    if (location && !/^\/(?![\\/])/.test(location)) return new Response(null,{status:502})
    return response
  }
}
