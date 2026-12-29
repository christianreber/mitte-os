import { oeffentlicheUpdates } from '../web/neuerungen.js'
import { profilFelder } from './profil.mjs'
import { readFile, realpath } from 'node:fs/promises'
import { extname, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const formate={
  '.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.svg':'image/svg+xml',
  '.woff2':'font/woff2','.ico':'image/x-icon','.csv':'text/csv; charset=utf-8',
  '.txt':'text/plain; charset=utf-8','.xml':'application/xml'
}
const oberflaeche=fileURLToPath(new URL('../web/',import.meta.url))
export const nachbarseite=fileURLToPath(new URL('../../../mitte/website/',import.meta.url))
export const stagingseite=fileURLToPath(new URL('../../quellen/mitte.de/website/',import.meta.url))
const text=wert=>String(wert).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const marke='<a class="marke" href="/" aria-label="Mitte, Startseite"><img src="/os/medien/zeichen.webp" alt="">Mitte</a>'
const stil='<link rel="stylesheet" href="/konto.css"><script defer src="/konto.js"></script>'

function auswahl(profil,bewerbung=false) {
  return profil
    ? '<form method="post" action="/abmelden"><button class="kontolink" type="submit">Abmelden</button></form><a class="knopf" href="/os/">Dashboard</a>'
    : '<a class="kontolink" href="/anmelden">Anmelden</a><a class="knopf" href="/registrieren">'+(bewerbung?'Bewerben':'Registrieren')+'</a>'
}

// Die Website selbst bleibt unverändert. Nur die ausgelieferte Seite bekommt Kontolinks.
export function integrieren(html,profil,bewerbung=false,anschrift='',startseite=false) {
  // Vor den Styles wechseln. Nur der Browser kann Links wie /#anfang erkennen.
  if (startseite && profil) html=html.replace('<head>','<head><script>if(!location.hash&&!location.search)location.replace("/os/")</script>')
  html=html.replace('<span data-anschrift></span>',()=>anschrift.split('\n').filter(Boolean).map(z=>text(z)+'<br>').join(''))
  const links=auswahl(profil,bewerbung)
  const kopf=html.replace('</head>',stil+'</head>')
    .replace('<body',`<body data-konto="${profil?.id || 0}"`)
  return kopf.replace(/<header>[\s\S]*?<\/header>/,header=>{
    if (header.includes('class="aktionen"')) {
      return header.replace(/(<div class="aktionen">)[\s\S]*?(<button class="mobil")/,`$1${links}$2`)
        .replace('</nav>', '<a class="mobil" href="/#mitmachen">Mitmachen</a></nav>')
    }
    return header.replace(/(<a class="marke"[^>]*>[\s\S]*?<\/a>)[\s\S]*?<\/div>/,`$1<div class="aktionen">${links}</div></div>`)
  })
}

function rahmen(titel,inhalt) {
  return `<!doctype html>
<html lang="de"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${titel} · MITTE</title><link rel="icon" href="/os/medien/favicon.png"><script src="/os/farbschema.js"></script>${stil}<link rel="stylesheet" href="/os/farbschema.css"><script defer src="/os/eingaben.js"></script>
</head><body class="zugang" data-konto="0">
<header>${marke}</header><main>${inhalt}</main></body></html>`
}

export function formular(neu,ziel,meldung='',felder=new URLSearchParams()) {
  const weiter=ziel==='/os/'?'':'?weiter='+encodeURIComponent(ziel)
  const titel=neu?'Konto erstellen':'Anmelden'
  const name=text(felder.get('name') || '')
  const mail=text(felder.get('mail') || '')
  return rahmen(titel,`
    <h1>${titel}</h1>
    <p>${neu?'Mit deinem Konto kannst du in MITTE OS mitarbeiten.':'Melde dich an, um MITTE OS zu öffnen.'}</p>
    <form method="post" ${neu?'enctype="multipart/form-data" ':''}action="/${neu?'registrieren':'anmelden'}${weiter}">
      ${meldung?`<p role="alert">${text(meldung)}</p>`:''}
      ${neu?`<label>Anzeigename<input name="name" autocomplete="nickname" required data-grenze="48" placeholder="Vor- und Nachname" value="${name}"></label>`:''}
      ${neu?profilFelder(Object.fromEntries(felder),text):''}
      <label>E-Mail-Adresse<input type="email" name="mail" autocomplete="username" required data-grenze="254" value="${mail}" placeholder="name@beispiel.de"></label>
      <label for="passwort">Passwort</label>
      <div class="kennwort">
        <input id="passwort" name="passwort" type="password" data-grenze="256" required autocomplete="${neu?'new-password':'current-password'}" ${neu?'minlength="12" placeholder="Mindestens 12 Zeichen"':''}>
        <button type="button" aria-controls="passwort" aria-label="Passwort anzeigen" hidden>Anzeigen</button>
      </div>
      <button class="weiter" type="submit">${neu?'Registrieren':'Anmelden'}</button>
    </form>
    <p class="wechsel">${neu?'Schon registriert?':'Noch kein Konto?'} <a href="/${neu?'anmelden':'registrieren'}${weiter}">${neu?'Anmelden':'Registrieren'}</a></p>
    <small>Lokaler Test auf diesem Rechner. Verwende eine erfundene E-Mail-Adresse und ein eigenes Testpasswort. Es wird keine E-Mail versendet.</small>`)
}

export function ersatzseite(profil) {
  return rahmen('MITTE OS',`<h1>MITTE OS</h1><p>Die öffentliche Website ist in diesem Ordner nicht verfügbar.</p>
    <div class="aktionen">${auswahl(profil)}</div>`).replace('data-konto="0"',`data-konto="${profil?.id || 0}"`)
}

export async function dateiLesen(pfad,website) {
  // PDF.js erst für die Vorschau laden. Keine freien Pfade in node_modules.
  if (pfad==='/os/pdf.js' || pfad==='/os/pdf.worker.js') {
    const name=pfad==='/os/pdf.js'?'pdf':'pdf.worker'
    const quelle=new URL('../../node_modules/pdfjs-dist/legacy/build/'+name+'.min.mjs',import.meta.url)
    return {format:formate['.js'],inhalt:await readFile(quelle)}
  }
  const intern=pfad.startsWith('/os/') || ['/konto.css','/konto.js'].includes(pfad)
  let datei=pfad.replace(/^\/(?:os\/)?/,'')
  if (!datei || datei.endsWith('/')) datei+='index.html'
  const format=formate[extname(datei)]
  if (!format || !/^(?:[\w-]+\/)*[\w-]+(?:\.[\w-]+)+$/.test(datei)) return
  const basis=await realpath(intern?oberflaeche:website)
  const ziel=await realpath(basis+sep+datei)
  if (!ziel.startsWith(basis+sep)) return
  let inhalt=await readFile(ziel)
  if (!intern && datei==='updates/index.html' && website===stagingseite) {
    // Das fest eingebundene Website-Repository enthält dieselbe Vorlage wie der Livebetrieb.
    const {versionenHtml}=await import('../../quellen/mitte.de/website/updates/ausgabe.mjs')
    const liste=versionenHtml(oeffentlicheUpdates())
    inhalt=Buffer.from(inhalt.toString().replace(/<div id="versionen">[\s\S]*?<\/main>/,
      ()=>'<div id="versionen">'+liste+'</div>\n  </main>'))
  }
  return {format,inhalt,oeffentlich:!intern && datei.endsWith('.html')}
}
