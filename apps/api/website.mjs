import { publicUpdates } from '../web/release-notes.js'
import { currentAsset } from './legacy-assets.mjs'
import { profileFields } from './profile.mjs'
import { readFile, realpath } from 'node:fs/promises'
import { extname, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const formats={
  '.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.svg':'image/svg+xml',
  '.woff2':'font/woff2','.ico':'image/x-icon','.csv':'text/csv; charset=utf-8',
  '.txt':'text/plain; charset=utf-8','.xml':'application/xml'
}
const ui=fileURLToPath(new URL('../web/',import.meta.url))
export const siblingSite=fileURLToPath(new URL('../../../mitte/website/',import.meta.url))
export const stagingSite=fileURLToPath(new URL('../../sources/mitte.de/website/',import.meta.url))
const text=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const style='<link rel="stylesheet" href="/konto.css"><script defer src="/konto.js"></script>'

function selection(profile,application=false) {
  return profile
    ? '<form method="post" action="/abmelden"><button class="kontolink" type="submit">Abmelden</button></form><a class="knopf" href="/os/">Dashboard</a>'
    : '<a class="kontolink" href="/anmelden">Anmelden</a><a class="knopf" href="/registrieren">'+(application?'Bewerben':'Registrieren')+'</a>'
}

// The website itself stays unchanged. Only the served page gets account links.
export function integrate(html,profile,application=false,postalAddress='',homePage=false,siteStyles=false) {
  // Switch before the styles. Only the browser can detect links like /#anfang.
  if (homePage && profile) html=html.replace('<head>','<head><script>if(!location.hash&&!location.search)location.replace("/os/")</script>')
  html=html.replace('<span data-anschrift></span>',()=>postalAddress.split('\n').filter(Boolean).map(z=>text(z)+'<br>').join(''))
  const links=selection(profile,application)
  // The public site has its own responsive account menu in gestaltung.css.
  const header=siteStyles?html:html.replace('</head>',style+'</head>')
    .replace('<body',`<body data-konto="${profile?.id || 0}"`)
  const result=header.replace(/<header>[\s\S]*?<\/header>/,header=>{
    if (header.includes('class="aktionen"')) {
      return header.replace(/(<div class="aktionen">)[\s\S]*?(<button class="mobil")/,`$1${links}$2`)
        .replace('</nav>', '<a class="mobil" href="/#mitmachen">Mitmachen</a></nav>')
    }
    return header.replace(/(<a class="marke"[^>]*>[\s\S]*?<\/a>)[\s\S]*?<\/div>/,`$1<div class="aktionen">${links}</div></div>`)
  })
  return siteStyles?result.replace('class="aktionen"','class="aktionen konto"'):result
}

export function accountHeader(back=false) {
  return `<header><a class="account-brand" href="/"><img src="/os/media/wordmark.png" width="104" height="24" alt="MITTE"></a>
    ${back?'<a class="account-back" href="/anmelden">Anmelden</a>':''}</header>`
}

export function passwordControl(id,input) {
  return `<div class="kennwort">${input}
    <button type="button" aria-controls="${id}" aria-label="Passwort anzeigen" hidden>
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">
        <path d="M2 12Q12 -4 22 12Q12 28 2 12Z"/><circle cx="12" cy="12" r="3"/><path class="slash" d="M4 4l16 16"/>
      </svg>
    </button></div>`
}

function frame(title,content) {
  return `<!doctype html>
<html lang="de"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · MITTE</title><link rel="icon" href="/os/media/favicon.png">${style}<script defer src="/os/inputs.js"></script>
</head><body class="zugang" data-konto="0">
${accountHeader()}<main>${content}</main></body></html>`
}

export function form(fresh,target,statusMessage='',fields=new URLSearchParams()) {
  const next=target==='/os/'?'':'?weiter='+encodeURIComponent(target)
  const title=fresh?'Konto erstellen':'Anmelden'
  const name=text(fields.get('name') || '')
  const mail=text(fields.get('mail') || '')
  return frame(title,`
    <h1>${title}</h1>
    <p>${fresh?'Mit deinem Konto kannst du in MITTE OS mitarbeiten.':'Melde dich an, um MITTE OS zu öffnen.'}</p>
    <form method="post" ${fresh?'enctype="multipart/form-data" ':''}action="/${fresh?'registrieren':'anmelden'}${next}">
      ${statusMessage?`<p role="alert">${text(statusMessage)}</p>`:''}
      ${fresh?`<label>Anzeigename<input name="name" autocomplete="nickname" required data-grenze="48" placeholder="Vor- und Nachname" value="${name}"></label>`:''}
      ${fresh?profileFields(Object.fromEntries(fields),text):''}
      <label>E-Mail-Adresse<input type="email" name="mail" autocomplete="username" required data-grenze="254" value="${mail}" placeholder="name@beispiel.de"></label>
      <label for="passwort">Passwort</label>
      ${passwordControl('passwort',`<input id="passwort" name="passwort" type="password" data-grenze="256" required autocomplete="${fresh?'new-password':'current-password'}" ${fresh?'minlength="12" placeholder="Mindestens 12 Zeichen"':''}>`)}
      <button class="weiter" type="submit">${fresh?'Registrieren':'Anmelden'}</button>
    </form>
    <p class="wechsel">${fresh?'Schon registriert?':'Noch kein Konto?'} <a href="/${fresh?'anmelden':'registrieren'}${next}">${fresh?'Anmelden':'Registrieren'}</a></p>
    <small>Lokaler Test auf diesem Rechner. Verwende eine erfundene E-Mail-Adresse und ein eigenes Testpasswort. Es wird keine E-Mail versendet.</small>`)
}

export function fallbackPage(profile) {
  return frame('MITTE OS',`<h1>MITTE OS</h1><p>Die öffentliche Website ist in diesem Ordner nicht verfügbar.</p>
    <div class="aktionen">${selection(profile)}</div>`).replace('data-konto="0"',`data-konto="${profile?.id || 0}"`)
}

export async function loadFile(address,website) {
  const path=currentAsset(address)
  // Use the same dotted wordmark as Expo without publishing the assets directory.
  if (path==='/os/media/wordmark.png') {
    return {format:formats['.png'],inhalt:await readFile(new URL('../expo/assets/wordmark.png',import.meta.url))}
  }
  // Load PDF.js only for the preview. No arbitrary paths into node_modules.
  if (path==='/os/pdf.js' || path==='/os/pdf.worker.js') {
    const name=path==='/os/pdf.js'?'pdf':'pdf.worker'
    const source=new URL('../../node_modules/pdfjs-dist/legacy/build/'+name+'.min.mjs',import.meta.url)
    return {format:formats['.js'],inhalt:await readFile(source)}
  }
  const internal=path.startsWith('/os/')
  let file=path.replace(/^\/(?:os\/)?/,'')
  if (!file || file.endsWith('/')) file+='index.html'
  const format=formats[extname(file)]
  if (!format || !/^(?:[\w-]+\/)*[\w-]+(?:\.[\w-]+)+$/.test(file)) return
  const base=await realpath(internal?ui:website)
  const target=await realpath(base+sep+file)
  if (!target.startsWith(base+sep)) return
  let content=await readFile(target)
  if (!internal && file==='updates/index.html' && website===stagingSite) {
    // The pinned website repository contains the same template as production.
    const {versionenHtml: versionsHtml}=await import('../../sources/mitte.de/website/updates/ausgabe.mjs')
    const list=versionsHtml(publicUpdates())
    content=Buffer.from(content.toString().replace(/<div id="versionen">[\s\S]*?<\/main>/,
      ()=>'<div id="versionen">'+list+'</div>\n  </main>'))
  }
  return {format,inhalt: content,oeffentlich:!internal && file.endsWith('.html')}
}
