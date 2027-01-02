import {readFileSync} from 'node:fs'
import {kanal as channel, packageName} from '../desktop/update.cjs'
import {liste as list, offer} from '../desktop/windows-beta.cjs'

const base='https://github.com/christianreber/mitte-os/releases/download/'
const checkKey=readFileSync(new URL('../windows/update-public-key.txt',import.meta.url),'utf8').trim()
const chips=['x64','arm64']

// Only query the fixed update lists. Do not send any session data.
async function retrieve(url) {
  const r=await fetch(url+'?zeit='+Date.now(),{signal:AbortSignal.timeout(6000),cache:'no-store'})
  if (!r.ok || Number(r.headers.get('content-length'))>16384) {
    await r.body?.cancel()
    if (r.status===404) return null
    throw new Error('Versionsliste nicht verfügbar')
  }
  const parts=[]
  let size=0
  for await (const part of r.body) {
    size+=part.length
    if (size>16384) throw new Error('Versionsliste zu groß')
    parts.push(part)
  }
  return Buffer.concat(parts).toString('utf8')
}

async function mac(read,chip) {
  const {currentRelease,releases}=JSON.parse(await read(base+'mac-aktuell/'+channel(chip)))
  const pkg=releases.find(e=>e.version===currentRelease)?.updateTo
  if (!pkg || typeof pkg.name!=='string' || pkg.version!==currentRelease ||
      !/^\d+\.\d+\.\d+$/.test(currentRelease)) throw new Error('Ungültige Mac-Version')
  const target=base+'mac-v'+pkg.name+'/'+packageName(pkg.name,chip)
  if (pkg.url!==target+'.zip') throw new Error('Falsches Mac-Paket')
  return {version:pkg.name,url:target+'.dmg'}
}

// The Windows package build writes JSON as a subset of YAML. Only both
// approved processors together unlock the shared launcher.
async function windows(read,key,betaAllowed) {
  const lists=await Promise.all(chips.map(chip=>read(base+'windows-aktuell/windows-'+chip+'.yml')))
  if (betaAllowed && lists.every(text=>text===null)) {
    const text=await read(list)
    const [x64,arm64]=chips.map(chip=>offer(text,chip,key))
    return {version:x64.releaseName,beta:true,x64:x64.path,arm64:arm64.path}
  }
  if (lists.some(text=>!text)) throw new Error('Unvollständiger Windows-Kanal')
  const [x64,arm64]=lists.map(text=>JSON.parse(text))
  const version=x64.releaseName
  if (typeof version!=='string' || !/^\d+\.\d+\.\d+(?:\.\d+)?$/.test(version) ||
      !/^\d+\.\d+\.\d+$/.test(x64.version) || arm64.releaseName!==version || arm64.version!==x64.version) {
    throw new Error('Unterschiedliche Windows-Versionen')
  }
  const folder=base+'windows-v'+version+'/'
  for (const [chip,info] of [['x64',x64],['arm64',arm64]]) {
    const file=info.files?.[0]
    if (info.path!==folder+packageName(version,chip)+'.exe' || file?.url!==info.path ||
        !Number.isSafeInteger(file.size) || file.size<=0 || !/^[A-Za-z0-9+/]{86}==$/.test(file.sha512) ||
        file.sha512!==info.sha512) throw new Error('Falsches Windows-Paket')
  }
  return {version,beta:false,x64:x64.path,arm64:arm64.path,starter:folder+'Mitte-Installieren.exe'}
}

// The forwarding on both domains does not allow external Location headers. The browser
// starts the GitHub download directly. The link also works without the automation.
function page(title,text,target,again) {
  return `<!doctype html><html lang="de"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="referrer" content="no-referrer">
    ${target?`<meta http-equiv="refresh" content="0;url=${target}">`:''}
    <title>${title} · Mitte</title><link rel="stylesheet" href="/konto.css"></head>
    <body class="zugang"><main><h1>${title}</h1><p>${text}</p>
    <a class="knopf" rel="noreferrer" href="${target||again}">${target?'Download erneut starten':'Erneut versuchen'}</a>
    </main></body></html>`
}

export function appDownloads(read=retrieve,key=checkKey) {
  const storage=new Map()
  let betaAllowed=true
  function current(system) {
    const old=storage.get(system)
    if (old && old.bis>Date.now()) return old.laden
    const load=system==='windows'?windows(read,key,betaAllowed):mac(read,system)
    const entry={laden: load,bis:Date.now()+30000}
    storage.set(system,entry)
    load.then(info=>{
      if (info.beta===false) betaAllowed=false
    },()=>{entry.bis=Date.now()+3000})
    return load
  }

  return async (path,method,res)=>{
    res.setHeader('Cache-Control','private, no-store')
    if (!['GET','HEAD'].includes(method)) return res.writeHead(405,{Allow:'GET, HEAD'}).end()
    if (path==='/os/download/stand') {
      const [intel,apple,pc]=await Promise.all(['x64','arm64','windows'].map(s=>current(s).catch(()=>null)))
      const state={mac:intel && intel.version===apple?.version?intel.version:null,
        windows:pc && {version:pc.version,beta:pc.beta}}
      return res.writeHead(200,{'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify(state))
    }
    const match=/^\/os\/download\/(?:mac-(arm64|x64)|windows(?:-(arm64|x64))?)$/.exec(path)
    if (!match) return res.writeHead(404).end()
    res.setHeader('Content-Type','text/html; charset=utf-8')
    try {
      const [,macChip,pcChip]=match
      const info=await current(macChip||'windows')
      const target=macChip?info.url:info[pcChip||'starter']
      if (!target) return res.writeHead(404).end()
      const title='Mitte für '+(macChip?'Mac':'Windows')
      const text='Version '+info.version+(info.beta?' · Beta ohne Windows-Signatur':'')+
        ' · Der Download startet automatisch. Falls er ausbleibt, nutze den Link unten.'
      return res.end(page(title,text,target))
    } catch {
      res.writeHead(503,{'Retry-After':'3'})
      return res.end(page('Download nicht verfügbar','Die aktuelle Version konnte nicht ermittelt werden. Bitte versuche es in einem Moment erneut.',null,path))
    }
  }
}
