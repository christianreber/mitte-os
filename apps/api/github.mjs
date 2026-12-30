// Liest nur, ob ein Pull Request gemergt ist. Öffentliche Repositories brauchen keinen Zugang.
export class GithubFehler extends Error {
  constructor(status,warten) {
    super('GitHub nicht lesbar')
    Object.assign(this,{name:'GithubFehler',status,warten})
  }
}

// Derselbe Pull Request zählt unabhängig von Schreibweise, Unterseite und Suchteil nur einmal.
export function prAdresse(wert) {
  if (typeof wert!=='string' || !URL.canParse(wert)) return null
  const {protocol,host,pathname}=new URL(wert)
  const [,weg]=/^\/([a-z0-9-]+\/[a-z0-9._-]+\/pull\/[1-9]\d{0,9})(?:\/|$)/.exec(pathname.toLowerCase())??[]
  return protocol==='https:' && host==='github.com' && weg?'https://github.com/'+weg:null
}

export function githubAbfrage(env={},{abruf=fetch,frist=20000}={}) {
  const schluessel=env.GITHUB_TOKEN?.trim()
  // Liefert offen, geschlossen (ohne Merge) oder gemergt.
  return async adresse=>{
    const [,repo,nr]=/^https:\/\/github\.com\/([^/]+\/[^/]+)\/pull\/(\d+)$/.exec(adresse)
    let r,daten
    try {
      r=await abruf('https://api.github.com/repos/'+repo+'/pulls/'+nr,{signal:AbortSignal.timeout(frist),
        headers:{Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'mitte-os',
          ...schluessel && {Authorization:'Bearer '+schluessel}}})
      if (r.ok) daten=await r.json()
    } catch { throw new GithubFehler(0) }
    if (!r.ok) {
      await r.body?.cancel().catch(()=>{})
      const pause=Number(r.headers.get('retry-after')), bis=Number(r.headers.get('x-ratelimit-reset'))
      const begrenzt=r.status===429 || r.status===403 && (pause>0 || r.headers.get('x-ratelimit-remaining')==='0')
      // Nur bei ausgeschöpftem Kontingent müssen auch alle anderen Abfragen warten.
      throw new GithubFehler(r.status,begrenzt?Math.min(3600,Math.max(60,pause || bis-Date.now()/1000 || 0)):undefined)
    }
    if (typeof daten?.merged!=='boolean') throw new GithubFehler(r.status)
    return daten.merged?'gemergt':daten.state==='closed'?'geschlossen':'offen'
  }
}
