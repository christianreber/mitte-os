// Läuft nur in der Boat-VM. Reicht den geschützten Boat-Link an den lokalen Testdienst weiter,
// der ausschließlich Aufrufe unter seiner eigenen Adresse annimmt.
import http from 'node:http'

const [port,ziel]=process.argv.slice(2).map(Number)
const host='127.0.0.1:'+ziel
const merker='mitte_vorschau=1'

function kopf(anfrage) {
  const headers={...anfrage.headers,host}
  if (headers.origin) headers.origin='http://'+host
  return headers
}
// Der erste Aufruf kommt von einer anderen Website. SameSite=Strict würde die Anmeldung dabei verlieren.
const kekse=liste=>[liste||[]].flat().map(k=>k.replace(/SameSite=Strict/i,'SameSite=Lax')+'; Secure')

async function anmelden(anfrage,antwort) {
  const r=await fetch('http://'+host+'/anmelden',{method:'POST',redirect:'manual',headers:{origin:'http://'+host},
    body:new URLSearchParams({mail:'kim@example.org',passwort:'Mitte-Roadmap-2026!'})})
  antwort.writeHead(303,{Location:anfrage.url,'Cache-Control':'no-store',
    'Set-Cookie':[...kekse(r.headers.getSetCookie()),merker+'; Path=/; HttpOnly; SameSite=Lax; Secure']})
  antwort.end()
}

http.createServer((anfrage,antwort)=>{
  // Nur beim ersten Öffnen anmelden. Danach lassen sich auch Abmelden und Anmelden testen.
  if (anfrage.method==='GET' && /^\/os(\/|$|\?)/.test(anfrage.url) && !anfrage.headers.cookie?.includes(merker)) {
    return anmelden(anfrage,antwort).catch(()=>antwort.writeHead(502).end())
  }
  const weiter=http.request({host:'127.0.0.1',port:ziel,path:anfrage.url,method:anfrage.method,headers:kopf(anfrage)},r=>{
    const headers={...r.headers}
    if (headers.location) headers.location=headers.location.replace('http://'+host,'')
    if (headers['set-cookie']) headers['set-cookie']=kekse(headers['set-cookie'])
    antwort.writeHead(r.statusCode,headers)
    r.pipe(antwort)
  })
  weiter.on('error',()=>antwort.headersSent?antwort.destroy():antwort.writeHead(502).end())
  antwort.on('close',()=>weiter.destroy())
  anfrage.pipe(weiter)
}).listen(port,'0.0.0.0')
