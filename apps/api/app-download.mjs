import {readFileSync} from 'node:fs'
import {kanal, paketname} from '../desktop/aktualisierung.cjs'
import {liste, angebot} from '../desktop/windows-beta.cjs'

const basis='https://github.com/christianreber/mitte-os/releases/download/'
const pruefschluessel=readFileSync(new URL('../windows/update-pruefschluessel.txt',import.meta.url),'utf8').trim()
const chips=['x64','arm64']

// Ausschließlich die festen Update-Listen abfragen. Keine Sitzungsdaten mitgeben.
async function abrufen(url) {
  const r=await fetch(url+'?zeit='+Date.now(),{signal:AbortSignal.timeout(6000),cache:'no-store'})
  if (!r.ok || Number(r.headers.get('content-length'))>16384) {
    await r.body?.cancel()
    if (r.status===404) return null
    throw new Error('Versionsliste nicht verfügbar')
  }
  const teile=[]
  let groesse=0
  for await (const teil of r.body) {
    groesse+=teil.length
    if (groesse>16384) throw new Error('Versionsliste zu groß')
    teile.push(teil)
  }
  return Buffer.concat(teile).toString('utf8')
}

async function mac(lesen,chip) {
  const {currentRelease,releases}=JSON.parse(await lesen(basis+'mac-aktuell/'+kanal(chip)))
  const paket=releases.find(e=>e.version===currentRelease)?.updateTo
  if (!paket || typeof paket.name!=='string' || paket.version!==currentRelease ||
      !/^\d+\.\d+\.\d+$/.test(currentRelease)) throw new Error('Ungültige Mac-Version')
  const ziel=basis+'mac-v'+paket.name+'/'+paketname(paket.name,chip)
  if (paket.url!==ziel+'.zip') throw new Error('Falsches Mac-Paket')
  return {version:paket.name,url:ziel+'.dmg'}
}

// Der Windows-Paketbau schreibt JSON als Teilmenge von YAML. Erst beide
// freigegebenen Prozessoren zusammen schalten den gemeinsamen Starter frei.
async function windows(lesen,schluessel,betaErlaubt) {
  const listen=await Promise.all(chips.map(chip=>lesen(basis+'windows-aktuell/windows-'+chip+'.yml')))
  if (betaErlaubt && listen.every(text=>text===null)) {
    const text=await lesen(liste)
    const [x64,arm64]=chips.map(chip=>angebot(text,chip,schluessel))
    return {version:x64.releaseName,beta:true,x64:x64.path,arm64:arm64.path}
  }
  if (listen.some(text=>!text)) throw new Error('Unvollständiger Windows-Kanal')
  const [x64,arm64]=listen.map(text=>JSON.parse(text))
  const version=x64.releaseName
  if (typeof version!=='string' || !/^\d+\.\d+\.\d+(?:\.\d+)?$/.test(version) ||
      !/^\d+\.\d+\.\d+$/.test(x64.version) || arm64.releaseName!==version || arm64.version!==x64.version) {
    throw new Error('Unterschiedliche Windows-Versionen')
  }
  const ordner=basis+'windows-v'+version+'/'
  for (const [chip,info] of [['x64',x64],['arm64',arm64]]) {
    const datei=info.files?.[0]
    if (info.path!==ordner+paketname(version,chip)+'.exe' || datei?.url!==info.path ||
        !Number.isSafeInteger(datei.size) || datei.size<=0 || !/^[A-Za-z0-9+/]{86}==$/.test(datei.sha512) ||
        datei.sha512!==info.sha512) throw new Error('Falsches Windows-Paket')
  }
  return {version,beta:false,x64:x64.path,arm64:arm64.path,starter:ordner+'Mitte-Installieren.exe'}
}

// Die Weiterleitungen beider Domains lassen keine externen Location-Kopfzeilen zu.
// Der Browser startet den GitHub-Download direkt. Der Link funktioniert auch ohne Automatik.
function seite(titel,text,ziel,erneut) {
  return `<!doctype html><html lang="de"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="referrer" content="no-referrer">
    ${ziel?`<meta http-equiv="refresh" content="0;url=${ziel}">`:''}
    <title>${titel} · Mitte</title><script src="/os/farbschema.js"></script><link rel="stylesheet" href="/konto.css"><link rel="stylesheet" href="/os/farbschema.css"></head>
    <body class="zugang"><main><h1>${titel}</h1><p>${text}</p>
    <a class="knopf" rel="noreferrer" href="${ziel||erneut}">${ziel?'Download erneut starten':'Erneut versuchen'}</a>
    </main></body></html>`
}

export function appDownloads(lesen=abrufen,schluessel=pruefschluessel) {
  const speicher=new Map()
  let betaErlaubt=true
  function aktuell(system) {
    const alt=speicher.get(system)
    if (alt && alt.bis>Date.now()) return alt.laden
    const laden=system==='windows'?windows(lesen,schluessel,betaErlaubt):mac(lesen,system)
    const eintrag={laden,bis:Date.now()+30000}
    speicher.set(system,eintrag)
    laden.then(info=>{
      if (info.beta===false) betaErlaubt=false
    },()=>{eintrag.bis=Date.now()+3000})
    return laden
  }

  return async (pfad,methode,res)=>{
    res.setHeader('Cache-Control','private, no-store')
    if (!['GET','HEAD'].includes(methode)) return res.writeHead(405,{Allow:'GET, HEAD'}).end()
    if (pfad==='/os/download/stand') {
      const [intel,apple,pc]=await Promise.all(['x64','arm64','windows'].map(s=>aktuell(s).catch(()=>null)))
      const stand={mac:intel && intel.version===apple?.version?intel.version:null,
        windows:pc && {version:pc.version,beta:pc.beta}}
      return res.writeHead(200,{'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify(stand))
    }
    const treffer=/^\/os\/download\/(?:mac-(arm64|x64)|windows(?:-(arm64|x64))?)$/.exec(pfad)
    if (!treffer) return res.writeHead(404).end()
    res.setHeader('Content-Type','text/html; charset=utf-8')
    try {
      const [,macChip,pcChip]=treffer
      const info=await aktuell(macChip||'windows')
      const ziel=macChip?info.url:info[pcChip||'starter']
      if (!ziel) return res.writeHead(404).end()
      const titel='Mitte für '+(macChip?'Mac':'Windows')
      const text='Version '+info.version+(info.beta?' · Beta ohne Windows-Signatur':'')+
        ' · Der Download startet automatisch. Falls er ausbleibt, nutze den Link unten.'
      return res.end(seite(titel,text,ziel))
    } catch {
      res.writeHead(503,{'Retry-After':'3'})
      return res.end(seite('Download nicht verfügbar','Die aktuelle Version konnte nicht ermittelt werden. Bitte versuche es in einem Moment erneut.',null,pfad))
    }
  }
}
