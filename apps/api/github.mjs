// Only reads whether a pull request is merged. Public repositories need no access.
export class GithubError extends Error {
  constructor(status,wait) {
    super('GitHub nicht lesbar')
    Object.assign(this,{name:'GithubError',status,wait})
  }
}

// The same pull request counts only once, regardless of spelling, subpage and query.
export function prAddress(value) {
  if (typeof value!=='string' || !URL.canParse(value)) return null
  const {protocol,host,pathname}=new URL(value)
  const [,path]=/^\/([a-z0-9-]+\/[a-z0-9._-]+\/pull\/[1-9]\d{0,9})(?:\/|$)/.exec(pathname.toLowerCase())??[]
  return protocol==='https:' && host==='github.com' && path?'https://github.com/'+path:null
}

export function githubQuery(env={},{request=fetch,timeout=20000}={}) {
  const key=env.GITHUB_TOKEN?.trim()
  // Returns the stored values offen (open), geschlossen (closed without a merge) or gemergt (merged).
  return async address=>{
    const [,repo,nr]=/^https:\/\/github\.com\/([^/]+\/[^/]+)\/pull\/(\d+)$/.exec(address)
    let r,data
    try {
      r=await request('https://api.github.com/repos/'+repo+'/pulls/'+nr,{signal:AbortSignal.timeout(timeout),
        headers:{Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'mitte-os',
          ...key && {Authorization:'Bearer '+key}}})
      if (r.ok) data=await r.json()
    } catch { throw new GithubError(0) }
    if (!r.ok) {
      await r.body?.cancel().catch(()=>{})
      const pause=Number(r.headers.get('retry-after')),until=Number(r.headers.get('x-ratelimit-reset'))
      const limited=r.status===429 || r.status===403 && (pause>0 || r.headers.get('x-ratelimit-remaining')==='0')
      // Only an exhausted quota makes all other queries wait as well.
      throw new GithubError(r.status,limited?Math.min(3600,Math.max(60,pause || until-Date.now()/1000 || 0)):undefined)
    }
    if (typeof data?.merged!=='boolean') throw new GithubError(r.status)
    return data.merged?'gemergt':data.state==='closed'?'geschlossen':'offen'
  }
}
