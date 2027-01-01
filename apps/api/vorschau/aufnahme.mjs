// Läuft nur in der Boat-VM. Spielt denselben Bedienablauf gegen den alten und den neuen Stand ab.
// Bild und Video entstehen hier und nicht beim Agenten, damit beide dieselbe Stelle zeigen.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as warten } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'

const [quelle,ablauf,ziel,vorher,nachher]=process.argv.slice(2)
const groesse={width:1280,height:800}
rmSync(ziel,{recursive:true,force:true})
mkdirSync(ziel,{recursive:true})

// Ohne sichtbaren Mauszeiger wäre im Video nicht zu erkennen, was angeklickt wird.
function zeiger() {
  if (window!==top) return
  const punkt=document.createElement('div')
  Object.assign(punkt.style,{position:'fixed',zIndex:2147483647,width:'18px',height:'18px',margin:'-9px 0 0 -9px',borderRadius:'50%',
    background:'rgba(214,69,44,.45)',border:'2px solid rgb(214,69,44)',pointerEvents:'none',left:'-50px',top:'-50px',boxSizing:'border-box'})
  punkt.id='mitte-aufnahmezeiger'
  const zeigen=e=>{
    if (!punkt.isConnected) document.documentElement.append(punkt)
    punkt.style.left=e.clientX+'px'
    punkt.style.top=e.clientY+'px'
  }
  addEventListener('mousemove',zeigen,true)
  addEventListener('mousedown',()=>punkt.style.transform='scale(.7)',true)
  addEventListener('mouseup',()=>punkt.style.transform='',true)
}

function video(name,bilder,ende) {
  const ordner=join(ziel,'einzeln-'+name)
  mkdirSync(ordner)
  const liste=bilder.map(({daten,zeit},i)=>{
    const datei=join(ordner,i+'.jpg')
    writeFileSync(datei,daten,'base64')
    return `file '${datei}'\nduration ${Math.max(.04,(bilder[i+1]?.zeit??ende)-zeit).toFixed(3)}`
  })
  // Das letzte Bild muss doppelt stehen, sonst lässt ffmpeg seine Dauer weg.
  writeFileSync(join(ordner,'liste.txt'),liste.join('\n')+`\nfile '${join(ordner,bilder.length-1+'.jpg')}'\n`)
  execFileSync('ffmpeg',['-loglevel','error','-y','-f','concat','-safe','0','-i',join(ordner,'liste.txt'),'-t','30',
    '-vf','fps=15,scale=1280:800,format=yuv420p','-c:v','libx264','-preset','veryfast','-crf','28','-maxrate','500k','-bufsize','1000k',
    '-movflags','+faststart',join(ziel,name+'.mp4')],{timeout:40000})
  rmSync(ordner,{recursive:true})
}

const stand={}
if (existsSync(ablauf)) {
  const modul=await import(pathToFileURL(ablauf))
  stand.start=typeof modul.start==='string'?modul.start:'/os/'
  const {chromium}=await import(pathToFileURL(join(quelle,'node_modules/playwright-core/index.mjs')))
  const browser=await chromium.launch({channel:'chrome',headless:true,slowMo:90})
  try {
    for (const [name,port] of [['nachher',nachher],['vorher',vorher]]) {
      const ort='http://127.0.0.1:'+port
      const kontext=await browser.newContext({viewport:groesse,locale:'de-DE',timezoneId:'Europe/Berlin'})
      try {
        const page=await kontext.newPage()
        page.setDefaultTimeout(name==='nachher'?8000:4000)
        await page.addInitScript(zeiger)
        await page.goto(ort+'/anmelden')
        await page.fill('[name=mail]','kim@example.org')
        await page.fill('[name=passwort]','Mitte-Roadmap-2026!')
        await page.press('[name=passwort]','Enter')
        await page.waitForURL(url=>!url.pathname.startsWith('/anmelden'))
        await page.goto(ort+stand.start)
        await page.evaluate(()=>document.fonts.ready)
        const cdp=await kontext.newCDPSession(page),bilder=[]
        cdp.on('Page.screencastFrame',({data,metadata,sessionId})=>{
          bilder.push({daten:data,zeit:metadata.timestamp})
          cdp.send('Page.screencastFrameAck',{sessionId}).catch(()=>{})
        })
        await cdp.send('Page.startScreencast',{format:'jpeg',quality:85,maxWidth:groesse.width,maxHeight:groesse.height})
        await warten(500)
        // Im alten Stand fehlt oft das neue Element. Dann zählt der Punkt, bis zu dem der Ablauf kommt.
        const abbruch=new AbortController()
        stand[name]=await Promise.race([modul.default({page,ort}).then(()=>'vollstaendig',()=>'unvollstaendig'),
          warten(25000,'unvollstaendig',{signal:abbruch.signal})])
        abbruch.abort()
        await warten(900)
        await cdp.send('Page.stopScreencast')
        await page.evaluate(()=>document.querySelector('#mitte-aufnahmezeiger')?.remove())
        await page.screenshot({path:join(ziel,name+'.png'),animations:'disabled'})
        if (bilder.length) video(name,bilder,Date.now()/1000)
      } catch { stand[name]??='fehler' }
      finally { await kontext.close().catch(()=>{}) }
    }
  } finally { await browser.close() }
}
console.log(JSON.stringify(stand))
process.exit()
