import { readFile } from 'node:fs/promises'
import { revision, wording, changeParticipation } from './participation.mjs'
import { editStatusMessage, readReports, checkFile } from './reports.mjs'
import { eventManagement } from './events.mjs'
import { recordings } from './recording.mjs'
import { calendarMail, calendarRoute, eventMail } from './event-mail.mjs'
import { calendar, eventPreview } from '../api/events.mjs'
import { calls, callPath } from '../api/calls.mjs'
import { chat, chatPath } from '../api/chat.mjs'
import { chatData } from './chat.mjs'
import { conferenceHeader, roomPage, admission, waitingArea } from '../api/conference.mjs'
import { visitor, log } from './rate-limit.mjs'
import { appDownloads } from '../api/app-download.mjs'
import { mcpAccess, machineRoutes } from './mcp-access.mjs'
import { mcpRequest } from './mcp.mjs'
import { isAppPath, mobileRouter } from './mobile.mjs'
import { morningOverview } from './recap.mjs'
import { invitation } from '../api/invitation.mjs'
import { publicUpdates } from '../web/release-notes.js'
import { postImages } from './post-images.mjs'
import { securityHeader, mailPreview, videoPage } from '../api/security-header.mjs'
import { profileChange, profileForm } from '../api/profile.mjs'
import { presence } from '../api/presence.mjs'
import { mediaKind, mediumHead, sendMedium } from '../api/media.mjs'
import { CheckError } from './virus-scan.mjs'
import { createServer } from 'node:http'
import { ZodError } from 'zod'
import { loadFile, integrate, stagingSite } from '../api/website.mjs'
import { pollPlace } from '../api/polls.mjs'
import { pollResult, createSync, noteDownCall, imageReference, load, savePersonal, saveProfile, save, savePreview } from './data.mjs'
import { applicationMail } from './application-mail.mjs'
import { applicationPage } from './application-page.mjs'
import { applications } from './applications.mjs'
import { outbox } from './outbox.mjs'
import { assertThat } from './rules.mjs'
import { page, access } from './access.mjs'
import { accountDeletion } from './account-deletion.mjs'
import { ownLink } from './invitation-link.mjs'
import { signOutPath, passkeyPath, sessionDuration } from '../api/session.mjs'
import { ui, interfacesVersion, staticFile } from './files.mjs'
import { allowEmptyStyle, expoWeb, route as webRoute } from './expo-web.mjs'

async function read(req,limit) {
  const pieces=[]
  let size=0
  for await (const part of req) {
    size+=part.length
    assertThat(size<=limit,413)
    pieces.push(part)
  }
  return Buffer.concat(pieces).toString('utf8')
}

// Older clients may still send a field for a single action. It has no
// influence on the personal access decision.
function removeOldSelection(data) {
  if (data?.ohneMeinung===true) delete data.ohneMeinung
}
const ownRoutes=new Set(['/api/teilnahme','/api/sitzungen','/api/sicherheit','/api/passkeys'])
const subpages=new Set(['/bibliothek','/updates','/datenschutz','/impressum','/teilnahme','/statistik'])
const reports={
  400:'Bitte überprüfe deine Angaben.',401:'Die Anmeldung oder der Code ist ungültig oder abgelaufen.',
  403:'Der Zugriff wurde verweigert.',404:'Die Seite wurde nicht gefunden.',
  405:'Diese Anfrage wird hier nicht unterstützt.',
  409:'Der Name oder die Adresse ist schon vergeben. Bitte prüfe deine Angaben.',
  412:'Bitte prüfe deine Auswahl zu politischen Meinungen direkt in MITTE OS.',
  413:'Der Inhalt ist zu groß.',415:'Dieses Bildformat wird nicht unterstützt.',422:'Diese Adresse ist für den Versandtest nicht freigegeben.',
  423:'Bitte beende zuerst deine laufende Aufnahme und warte, bis sie verarbeitet ist.',
  428:'Bitte bestätige das Löschen der Aufnahmen, die nur du löschen kannst.',
  429:'Zu viele Versuche. Bitte warte zehn Minuten.'
}

// Both services share the data. An older main site does not know about blocked media yet.
export async function reportGuardReady(retrieval=fetch) {
  try {
    const r=await retrieval('https://mitte.de/gesundheit',{
      method:'HEAD',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(3000)
    })
    return r.status===200 && r.headers.get('X-Mitte-Meldeschutz')==='aktiv'
  } catch { return false }
}

// Showing the size before opening only needs metadata of the approved attachment.
async function sendAttachment(req,res,{format,pfad: path},storage) {
  if (req.method==='HEAD') {
    mediumHead(req,res,format,await storage.groesse(path))
    return res.end()
  }
  return sendMedium(req,res,format,await storage.lesen(path))
}

export function service({pool,weiterleitung: redirect,postschluessel: mailKey,terminschluessel: eventKey,anbieter: provider,speicher: storage,versand: delivery,anschrift: postalAddress,ursprung: origin,links=origin,testbetrieb: testMode=false,testversand: testDelivery=false,video,lokaleVorschau: localPreview=false,liveTermine: liveEvents=false,aufnahme: recording,
  ios,passkeys={ursprung: origin,domain:new URL(origin).hostname}}) {
  // Only the main service sends shared notices. Events have their own outbox.
  const preview=localPreview && !testMode && /^http:\/\/127\.0\.0\.1:\d+$/.test(origin)
  const localMail=preview && testDelivery && typeof delivery?.testpost==='function'
  const testMail=testMode && testDelivery || localMail
  if (testMode && !testMail) delivery={erlaubt:()=>false}
  const live=liveEvents && !testMode && !preview && passkeys.ursprung==='https://mitte.de'
  const events=testMode || preview || live?eventManagement(pool,live):null
  const sendEvent=testMail || live?eventMail(pool,delivery,passkeys.ursprung,eventKey):null
  const testRecording=video?.testprojekt && recording?.dienst && recording.speicher
  const videoAccess=preview && (video?.lokal || testRecording)?video:(testMode || live) && video && !video.lokal
    ?{...video,raumPraefix:live?'':'staging-'}:null
  // Old tickets without confirmation are only valid in rooms without a recording
  // feature.
  const conference=videoAccess && recording?.dienst && recording.speicher
    ?{...videoAccess,raumPraefix:(videoAccess.raumPraefix??'')+'aufnahme-'}:videoAccess
  const receiver=events && waitingArea(conference,events.raum)
  const trace=recordings({pool,zugang:conference,termine: events,live,...recording})
  const direct=calls(conference,async nr=>(await pool.query(
    'SELECT name FROM mitte.konto WHERE id=$1 AND aktiv AND uid IS NOT NULL',[nr])).rows[0],undefined,(from,to,time)=>noteDownCall(pool,from,to,time))
  const account=access(pool,provider,delivery,links,storage,testMode,passkeys)
  const mcpRoute=mcpAccess({pool,konto: account,testbetrieb: testMode,ursprung:passkeys.ursprung})
  const {loeschen: remove}=accountDeletion(pool,provider,storage)
  const online=presence()
  const conversationData=chatData(pool)
  const chatRoom=chat(conversationData)
  // What is saved stays saved. Without this hint, the regular sync still delivers the change.
  const messagesChanged=(changes,account)=>void conversationData.circles(changes)
    .then(circles=>circles.forEach(circle=>chatRoom.changed(circle,account)))
    .catch(()=>console.warn('Ein offenes Gespräch konnte nicht sofort aktualisiert werden.'))
  const sync=createSync()
  const postImage=postImages(pool,storage)
  const mails=applicationMail(pool,delivery,links,mailKey,account.limit)
  const application=applications(pool,account.einladen,mails)
  const send=testMode?null:outbox(pool,delivery,links,storage)
  const mobile=mobileRouter({ios,live,konto: account,pool,versand: delivery,senden: send,messagesChanged,speicher: storage,ursprung:passkeys.ursprung,
    testbetrieb: testMode,termine: events,terminSenden: sendEvent,konferenz: conference,aufzeichnung: trace,direkt: direct,empfang: receiver,online})
  const secure=origin.startsWith('https://')
  const prefix=(secure?'__Host-mitte-':'mitte-')+(testMode?'test-':'')
  const cookie=(name,token,duration)=>`${prefix}${name}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${token?duration:0}${secure?'; Secure':''}`
  const download=appDownloads()
  const expo=expoWeb()
  const server=createServer(async(req,res)=>{
    const reply=(status,content,format='text/plain; charset=utf-8')=>{
      res.writeHead(status,{'Content-Type':format})
      res.end(content)
    }
    const html=(content,status=200)=>reply(status,content,'text/html; charset=utf-8')
    const json=value=>reply(200,JSON.stringify(value),'application/json; charset=utf-8')
    const next=target=>{
      res.writeHead(303,{Location:target})
      res.end()
    }
    res.setHeader('Cache-Control','private, no-store')
    res.setHeader('X-Robots-Tag','noindex, nofollow')
    securityHeader(res,req.url.split('?')[0],secure)
    try {
      const url=new URL(req.url,origin)
      const path=url.pathname
      const {method,headers}=req
      const isReadRequest=method==='GET' || method==='HEAD'
      assertThat(url.origin===origin,403)
      // Only the read-only production check of the host remains reachable without a
      // redirect.
      const ip=path==='/gesundheit' && isReadRequest?undefined:visitor(req,redirect)
      const machine=machineRoutes.has(path)
      if (machine || isAppPath(path)) assertThat(headers.origin===undefined || headers.origin===origin,403)
      else assertThat(isReadRequest || (['POST','PUT'].includes(method) && headers.origin===origin),403)
      if (path==='/gesundheit/letzte-sicherung' && isReadRequest) {
        assertThat(!testMode,404)
        const {rowCount}=await pool.query("SELECT 1 FROM mitte.sicherung WHERE abgeschlossen>now()-interval '36 hours' LIMIT 1")
        return rowCount?reply(200,'Gesichert'):reply(503,'Ausstehend')
      }
      if (path==='/gesundheit/sicherung' && isReadRequest) {
        assertThat(!testMode,404)
        const {rowCount}=await pool.query("SELECT 1 FROM mitte.sicherung WHERE tag=(now() AT TIME ZONE 'Europe/Berlin')::date")
        return rowCount?reply(200,'Gesichert'):reply(503,'Ausstehend')
      }
      if (path==='/gesundheit' && isReadRequest) {
        await pool.query('SELECT version FROM mitte.stand')
        if (!testMode && provider) res.setHeader('X-Mitte-Meldeschutz','aktiv')
        return reply(200,provider?'Bereit':'Einrichtung läuft')
      }
      if (testMode && path==='/gesundheit/versand' && isReadRequest) {
        return testMail && delivery.productive()?reply(200,'Bereit'):reply(503,'Inaktiv')
      }
      if (testMode && path==='/gesundheit/version' && isReadRequest) {
        return reply(200,process.env.RENDER_GIT_COMMIT || 'lokal')
      }
      if (secure) assertThat(headers.host===new URL(origin).host,403)
      // This entry point stays in the browser even with the app installed. The room checks
      // access.
      if (isReadRequest && /^\/os\/im-browser\/konferenz\/[a-f0-9-]{36}$/.test(path)) {
        return next('/os/konferenz/'+path.split('/').at(-1))
      }
      if (path.startsWith('/os/download/')) return download(path,method,res)
      if (path==='/updates/stand.json') {
        assertThat(isReadRequest,405)
        return json(publicUpdates())
      }
      if (path.startsWith('/updates/mitwirkende/')) {
        assertThat(isReadRequest,405)
        const match=/^\/updates\/mitwirkende\/([a-z0-9-]{1,39})\.webp$/.exec(path)
        const image=match && provider && await postImage(match[1])
        if (!image) return reply(404,'')
        res.setHeader('Cache-Control','public, max-age=300')
        return reply(200,image,'image/webp')
      }
      if (testMode && /^\/(?:passwort|einladung|verwaltung)(?:\/|$)/.test(path)) {
        assertThat(isReadRequest,403)
        return html(page('Testversion','<p>Konten, Einladungen und Passwörter verwaltest du auf <a href="https://mitte.de/anmelden">mitte.de</a>.</p>'))
      }
      const value=name=>headers.cookie?.split(/;\s*/).find(k=>k.startsWith(prefix+name+'='))?.split('=')[1]||''
      const sessionCookie=value('sitzung'),preliminary=value('anmeldung')
      if (path==='/anmelden' && url.searchParams.get('weiter')?.startsWith('/os/iphone/')) {
        res.setHeader('Referrer-Policy','strict-origin')
      }
      if (path.startsWith('/api/v1/') || path.startsWith('/os/iphone/')) {
        assertThat(mobile && provider,404)
        const rememberSignIn=account.webSignInRunning(preliminary)?null:identifier=>res.setHeader('Set-Cookie',cookie('anmeldung',identifier,600))
        return await mobile({req,res,url,pfad: path,method,headers,lesen: read,keks: sessionCookie,ip,weiter: next,html,json,antwort: reply,anmeldungMerken: rememberSignIn})
      }
      if (machine || path.startsWith('/oauth/') || path.startsWith('/os/verbinden/') || path==='/os/verbindungen') {
        assertThat(provider,403)
        const profile=machine?null:await account.sitzung(sessionCookie)
        return await mcpRoute({req,res,url,profil: profile,lesen: read,weiter: next,html,mcp:(profile,origin,content)=>
          mcpRequest(req,res,content,{profil: profile,ursprung: origin,pool,versand: delivery,senden: send,speicher: storage,bewerbung:!testMode && application})})
      }
      if (isReadRequest && path==='/robots.txt') return reply(200,'User-agent: *\nDisallow: /\n')
      if (isReadRequest && path==='/os/livekit.js') {
        assertThat(conference,404)
        const script=new URL('../../node_modules/livekit-client/dist/livekit-client.umd.js',import.meta.url)
        return reply(200,await readFile(script),'text/javascript; charset=utf-8')
      }
      const expoFile=isReadRequest && expo?.file(path)
      if (expoFile) {
        res.setHeader('Cache-Control','public, max-age=31536000, immutable')
        return reply(200,expoFile.content,expoFile.format)
      }
      if (isReadRequest && (path==='/konto.css' || path==='/konto.js' || /^\/os\/[\w./-]+\.(js|css|woff2|webp|jpg|svg|ico|png)$/.test(path))) {
        const file=await staticFile(url,res)
        assertThat(file,404)
        return reply(200,file.inhalt,file.format)
      }
      // The public application has no access to account creation.
      if (['/registrieren','/registrieren.html','/registrieren/'].includes(path) || path.startsWith('/registrieren/')) {
        assertThat(isReadRequest && !path.startsWith('/registrieren/abschliessen'),403)
        if (path!=='/registrieren') return next('/registrieren')
        const file=await loadFile('/registrieren.html',stagingSite)
        const content=testMode?file.inhalt.toString().replace('href="/api/bewerben">Jetzt bewerben','href="https://mitte.de/registrieren">Auf mitte.de bewerben'):file.inhalt
        return reply(200,content,file.format)
      }
      if (!provider) {
        res.setHeader('Retry-After','300')
        return html(page('Geschlossene Beta','<p>Wir richten den Zugang gerade ein. Bitte versuche es später erneut.</p>'),503)
      }
      // Serve only files from the public website folder. Media need no session.
      if (isReadRequest && subpages.has(path)) return next(path+'/'+url.search)
      if (isReadRequest && !path.startsWith('/os/') && !path.startsWith('/api/') &&
          (path.endsWith('/') || path.includes('.'))) {
        const [file,accountWeb]=await Promise.all([
          loadFile(path,stagingSite),path.endsWith('/') || path.endsWith('.html')?account.sitzung(sessionCookie):null
        ])
        assertThat(file,404)
        if (!file.oeffentlich) return reply(200,file.inhalt,file.format)
        const source=file.inhalt.toString()
        let pageWeb=preview && path==='/teilnahme/'?source:integrate(source,accountWeb,true,postalAddress,path==='/',preview)
        if (preview) pageWeb=pageWeb.replaceAll('<a href="https://mitte.de/', '<a href="/')
        if (path.startsWith('/statistik/')) {
          pageWeb=pageWeb.replace('<script defer src="/statistik/aktualisieren.js"></script>','')
            .replace('Stand vom ', 'Staging · Fester Stand vom ')
        }
        return html(pageWeb)
      }
      if (path==='/api/sitzung' && method==='PUT') {
        assertThat(await account.extend(sessionCookie,headers['x-mitte-profil'],headers['user-agent']),401)
        res.setHeader('Set-Cookie',cookie('sitzung',sessionCookie,sessionDuration))
        return reply(204)
      }
      if (path==='/api/passkeys/anmelden') {
        assertThat(method==='PUT')
        // Automatic passkey suggestions send no target. Only the button
        // for this iPhone requests a challenge bound to it.
        let iphone
        if (mobile && preliminary && headers['content-type']?.split(';')[0]==='application/json') {
          const content=await read(req,1024)
          if (content) {
            let data
            try { data=JSON.parse(content) } catch { assertThat(false) }
            if (data?.iphone) iphone=await mobile.anmeldeziel(data.iphone,preliminary)
          }
        }
        const {optionen: options,vorstufe:query}=await account.beginPasskey(ip,iphone,preliminary)
        // Passkey suggestions must not displace an app code that was already requested.
        res.setHeader('Set-Cookie',cookie('passkey',query,300))
        return json(options)
      }
      if (path==='/api/termine/kalenderantwort') {
        assertThat(sendEvent && eventKey?.length>=32,404)
        assertThat(method==='POST' && headers['content-type']?.split(';')[0]==='application/json',400)
        let mails
        try { mails=JSON.parse(await read(req,4096)) } catch { assertThat(false) }
        await calendarMail(pool,mails,eventKey,passkeys.ursprung)
        return reply(204)
      }
      const profile=await account.sitzung(sessionCookie)
      if (path==='/api/sitzung' && isReadRequest) return json({id:profile?.id||0})
      if (path==='/api/bewerben' || path.startsWith('/api/bewerben/')) {
        assertThat(!testMode,403)
        if (isReadRequest && ['/api/bewerben','/api/bewerben/antwort'].includes(path)) {
          res.setHeader('Referrer-Policy','no-referrer')
          return html(applicationPage(path.endsWith('/antwort')))
        }
        assertThat(method==='POST')
        if (path==='/api/bewerben/einreichen') {
          assertThat(headers['content-type']?.startsWith('multipart/form-data'))
          const receipt=headers['x-mitte-bewerbung']
          mails.freigabe(receipt)
          await mails.einreichen(Object.fromEntries(await profileForm(req)),receipt)
        } else {
          assertThat(headers['content-type']?.split(';')[0]==='application/json')
          let f
          try { f=JSON.parse(await read(req,path==='/api/bewerben/post'?192*1024:path==='/api/bewerben/antwort'?128*1024:2048)) } catch { assertThat(false) }
          if (path==='/api/bewerben/code') await mails.sendCode(f?.mail,ip)
          else if (path==='/api/bewerben/pruefen') return json({beleg:mails.bestaetigen(f)})
          else if (path==='/api/bewerben/antwort') await mails.antwort(f)
          else if (path==='/api/bewerben/post') await mails.empfangen(f)
          else assertThat(false,404)
        }
        return reply(204)
      }
      if (path.startsWith('/api/')) {
        assertThat(profile,401)
        if (headers['x-mitte-profil'] || method==='PUT') assertThat(headers['x-mitte-profil']===String(profile.id),401)
        if (!profile.eingewilligt && !ownRoutes.has(path) && !signOutPath.test(path) && !passkeyPath.test(path)) {
          // No posts, mailbox data, or member list before the personal yes.
          if (path==='/api/stand' && isReadRequest) {
            res.setHeader('X-Mitte-Oberflaeche',interfacesVersion)
            return reply(412,JSON.stringify({nurKonto:{id:profile.id,mail:profile.mail,verwaltung:profile.verwaltung,testbetrieb: testMode}}),'application/json; charset=utf-8')
          }
          assertThat(false,412)
        }
        if (path==='/api/teilnahme') {
          assertThat(headers['x-mitte-profil']===String(profile.id),401)
          if (method==='GET') {
            const {rows:[k]}=await pool.query('SELECT teilnahme FROM mitte.konto WHERE id=$1',[profile.id])
            return json({fassung: revision,wortlaut: wording,stand:k.teilnahme?.meinungen?.at(-1)??null})
          }
          assertThat(method==='PUT' && headers['content-type']?.split(';')[0]==='application/json')
          account.limit('teilnahme'+profile.id,10)
          let f
          try { f=JSON.parse(await read(req,1024)) } catch { assertThat(false) }
          const decision=await changeParticipation(pool,profile,f)
          if (decision.aktiv===false) online.entfernen(profile.id)
          return json(decision)
        }
        const attachment=/^\/api\/meldungen\/([a-f0-9-]{36})\/(aufnahme|[a-f0-9]{16})$/.exec(path)
        if (attachment && isReadRequest) {
          const file=await checkFile(pool,profile,attachment[1],attachment[2],live)
          res.setHeader('Cache-Control','private, no-store')
          if (file.aufnahme) {
            assertThat(trace,404)
            return await trace.pruefen(file.aufnahme,req,res)
          }
          return await sendAttachment(req,res,file,storage)
        }
        if (path==='/api/meldungen') {
          assertThat(headers['x-mitte-profil']===String(profile.id),401)
          if (method==='GET') return json(await readReports(pool,profile,live,url.searchParams.get('fall')))
          assertThat(method==='PUT',405)
          assertThat(headers['content-type']?.split(';')[0]==='application/json')
          account.limit('meldungen'+profile.id,30)
          let f
          try { f=JSON.parse(await read(req,4096)) } catch { assertThat(false) }
          if (testMode && secure && f?.aktion==='melden' && !await reportGuardReady()) {
            return reply(503,'Der Schutz auf mitte.de ist noch nicht bestätigt.')
          }
          return json(await editStatusMessage(pool,profile,f,live))
        }
        if (path==='/api/anwesenheit') {
          assertThat(headers['x-mitte-profil']===String(profile.id),401)
          assertThat(method==='GET' || method==='PUT',405)
          if (method==='PUT') online.melden(profile.id)
          return json(online.liste())
        }
        if (path==='/api/morgen' && isReadRequest) return json(await morningOverview(pool))
        if (path==='/api/sitzungen' && isReadRequest) return json(await account.sitzungen(profile))
        const finish=signOutPath.exec(path)
        if (finish && method==='PUT') {
          if (finish[1]) await account.beenden(profile,finish[1])
          else await account.andereBeenden(profile)
          return reply(204)
        }
        if (path==='/api/sicherheit') {
          assertThat(!testMode,403)
          if (isReadRequest) return json(await account.hilfsdienst.stand(profile.eingewilligt?profile:{...profile,verwaltung:false}))
          assertThat(method==='PUT' && headers['content-type']?.split(';')[0]==='application/json')
          let f
          try { f=JSON.parse(await read(req,32768)) } catch { assertThat(false) }
          if (!profile.eingewilligt) assertThat(['loeschen','wechsel','codes'].includes(f?.aktion),412)
          if (f?.aktion==='loeschen') {
            assertThat(!profile.verwaltung && f.geprueft===true,403)
            account.limit('sicherheit'+profile.id,12)
            await account.passkeys.bestaetigen(profile,f,false)
            const changed=await remove(profile,f.aufnahmenLoeschen)
            online.entfernen(profile.id)
            if (receiver) await Promise.all(changed.filter(([t])=>!!t.live===live)
              .map(([old,fresh])=>receiver.sync(old,fresh).catch(()=>console.warn('Videoraum nach Kontolöschung noch nicht abgeglichen.'))))
            void sendEvent?.()
            await account.hilfsdienst.melden(profile.mail,'Dein MITTE-Konto wurde gelöscht',
              'Dein Profil und deine Zugänge sind entfernt. Deine Beiträge bleiben ohne deinen Namen erhalten. In Sicherungen können deine Angaben noch rund 31 Tage stehen.',false,true)
            res.setHeader('Set-Cookie',cookie('sitzung','',0))
            return json({ziel:'/anmelden?geloescht=1'})
          }
          if (f?.aktion==='wechsel') {
            const v=await account.hilfsdienst.geraet(profile,f)
            res.setHeader('Set-Cookie',cookie('anmeldung',account.rememberSwap(v),300))
            return json({ziel:'/zweiter-faktor'})
          }
          return json(await account.hilfsdienst.verwalten(profile,f))
        }
        if (path==='/api/passkeys' && isReadRequest) return json(await account.passkeys.liste(profile))
        const passkey=passkeyPath.exec(path)
        if (passkey) {
          assertThat(!testMode,403)
          assertThat(method==='PUT' && headers['content-type']?.split(';')[0]==='application/json')
          let fields
          try { fields=JSON.parse(await read(req,32768)) } catch { assertThat(false) }
          const [,number,change,step]=passkey
          if (step==='pruefung' || step==='vorbereiten') return json(await account.passkeys[step](profile))
          if (step==='einrichten') {
            const fresh=await account.passkeys.einrichten(profile,fields)
            await account.hilfsdienst.melden(profile.mail,'Neuer Passkey für MITTE','Ein neuer Passkey wurde für dein Konto eingerichtet. Du kannst ihn unter „Sicherheit“ verwalten.')
            return json(fresh)
          }
          if (step==='bestaetigen') await account.passkeys.bestaetigen(profile,fields)
          else if (change==='benennen') await account.passkeys.benennen(profile,number,fields?.name)
          else {
            await account.passkeys.entfernen(profile,number)
            await account.hilfsdienst.melden(profile.mail,'Passkey entfernt','Ein Passkey wurde aus deinem Konto entfernt. Prüfe bei einem Geräteverlust auch deine angemeldeten Geräte.')
          }
          return reply(204)
        }
        const capture=/^\/api\/termine\/([a-f0-9-]{36})\/aufnahme(?:\/([a-f0-9-]{36})\.mp4)?$/.exec(path)
        if (capture) {
          assertThat(trace,404)
          const t=await events.raum(capture[1])
          assertThat(t,404)
          if (capture[2]) {
            assertThat(isReadRequest,405)
            return await trace.senden(t,profile,capture[2],req,res,url.searchParams.get('download')==='1')
          }
          const guest=receiver.admitted(t,profile.id)
          if (isReadRequest) return json(await trace.zeigen(t,profile.id,guest))
          assertThat(method==='POST',405)
          assertThat(headers['x-mitte-profil']===String(profile.id),401)
          assertThat(headers['content-type']?.split(';')[0]==='application/json',415)
          let command
          try { command=JSON.parse(await read(req,512)) } catch { assertThat(false) }
          if (command?.aktion==='starten') account.limit('aufnahme:'+profile.id,12)
          return json(await trace.bearbeiten(t,profile,command,guest))
        }
        if (localMail && path==='/api/termine/testpost') {
          assertThat(isReadRequest || method==='POST',405)
          mailPreview(res)
          await sendEvent.warten()
          return await delivery.testpost({profil: profile,url,html,antwort: reply,weiter: next,res,formular:isReadRequest?null:new URLSearchParams(await read(req,512))})
        }
        const conversation=chatPath.exec(path)
        if (conversation) {
          assertThat(headers['x-mitte-profil']===String(profile.id),401)
          const [,part]=conversation
          if (part) {
            assertThat(method==='PUT',405)
            assertThat(headers['content-type']?.split(';')[0]==='application/json',415)
            let command
            try { command=JSON.parse(await read(req,256)) } catch { assertThat(false) }
            account.limit('chat-'+part+':'+profile.id,part==='schreibt'?600:240)
            if (part==='reaktion') return json(await chatRoom.react(profile,command))
            await chatRoom.reportTyping(profile,command)
            return reply(204)
          }
          assertThat(method==='GET',405)
          const abort=new AbortController()
          res.once('close',()=>abort.abort())
          const live=await chatRoom.follow(profile,url.searchParams.get('nachricht'),url.searchParams.get('kennt'),abort.signal)
          if (abort.signal.aborted) return
          // The session may have been ended or the account blocked while waiting.
          const current=await account.sitzung(sessionCookie)
          assertThat(current?.id===profile.id,401)
          assertThat(current.eingewilligt,412)
          return json(live)
        }
        const call=callPath.exec(path)
        if (call) {
          assertThat(direct,404)
          assertThat(headers['x-mitte-profil']===String(profile.id),401)
          const [,id,part]=call
          if (method==='POST') {
            if (part==='einlass') return json(await direct.einlass(id,profile))
            if (part==='beenden') return json(direct.beenden(id,profile.id))
            assertThat(!id,405)
            assertThat(headers['content-type']?.split(';')[0]==='application/json',415)
            let command
            try { command=JSON.parse(await read(req,128)) } catch { assertThat(false) }
            account.limit('anruf:'+profile.id,30)
            return json(await direct.starten(profile,command?.an))
          }
          assertThat(!part && isReadRequest,405)
          if (id) return json(direct.stand(id,profile.id))
          const abort=new AbortController()
          res.once('close',()=>abort.abort())
          const state=await direct.incoming(profile.id,url.searchParams.get('kennt'),abort.signal)
          if (abort.signal.aborted) return
          // The session may have been ended or the account blocked while waiting.
          const current=await account.sitzung(sessionCookie)
          assertThat(current?.id===profile.id,401)
          assertThat(current.eingewilligt,412)
          return json(state)
        }
        const event=/^\/api\/termine(?:\/([a-f0-9-]{36})(?:\/(einlass|wartebereich|vorschau|kalender\.ics))?)?$/.exec(path)
        if (event && events) {
          const [,id,part]=event
          if (isReadRequest) {
            if (!id) return json(await events.liste(profile.id))
            const t=await events.holen(id,profile.id)
            if (part==='vorschau') {
              const {rows:[person]}=await pool.query('SELECT name FROM mitte.konto WHERE id=$1 AND aktiv',[t.von])
              mailPreview(res)
              return html(eventPreview(t,passkeys.ursprung,person?.name??'Ein Mitglied',profile.id))
            }
            const {rows}=await pool.query('SELECT id,name,mail FROM mitte.konto WHERE id=ANY($1::int[]) AND aktiv AND uid IS NOT NULL',[t.kreis])
            if (part==='kalender.ics') {
              const entry=t.von===profile.id && !t.abgesagt && url.searchParams.get('eintrag')==='1'
              res.setHeader('Content-Disposition','attachment; filename="mitte.ics"')
              const returnPath=calendarRoute(t,profile.id,profile.mail,eventKey,passkeys.ursprung)
              return reply(200,calendar(t,passkeys.ursprung,profile.mail,profile.id,returnPath,entry,rows),'text/calendar; charset=utf-8'+(entry?'':'; method='+(t.abgesagt?'CANCEL':'REQUEST')))
            }
            assertThat(!part,405)
            return json({...t,teilnehmerMails:Object.fromEntries(rows.map(p=>[p.id,p.mail]))})
          }
          assertThat(headers['x-mitte-profil']===String(profile.id),401)
          if (part==='wartebereich' && method==='POST') {
            assertThat(receiver,404)
            assertThat(headers['content-type']?.split(';')[0]==='application/json',415)
            let command
            try { command=JSON.parse(await read(req,512)) } catch { assertThat(false) }
            if (command?.aktion==='anfragen') account.limit('einlass:'+profile.id,12)
            if (command?.aktion==='beitreten') await trace?.checkAdmission(id,url.searchParams.get('aufnahme')==='zugestimmt')
            return json(await receiver.bearbeiten(id,profile,command))
          }
          if (part==='einlass' && method==='POST') {
            const t=await events.holen(id,profile.id)
            await trace?.checkAdmission(id,url.searchParams.get('aufnahme')==='zugestimmt')
            return json(await admission(t,profile,conference))
          }
          assertThat(!part && method===(id?'PUT':'POST'),405)
          assertThat(headers['content-type']?.split(';')[0]==='application/json',415)
          const content=await read(req,16384)
          let command
          try { command=JSON.parse(content) } catch { assertThat(false) }
          assertThat(conference || command?.ort?.art!=='livekit',409)
          const notify=command?.perMail===true && !['antwort','teilnahme','ausblenden'].includes(command.aktion)
          if (notify) {
            assertThat(sendEvent && delivery.productive(),409)
            account.limit('terminmail:'+profile.id,20)
            delete command.perMail
          }
          const before=id && receiver && (command?.gaeste || ['festlegen','absagen'].includes(command?.aktion))?await events.holen(id,profile.id):null
          const saved=await events.schreiben(id,command,profile,notify)
          if (before) await receiver.sync(before,saved)
          if (notify) void sendEvent()
          return json(saved)
        }
        const poll=pollPlace(path)
        if (poll) {
          let command
          if (!isReadRequest) {
            assertThat(method==='PUT' && headers['content-type']?.split(';')[0]==='application/json')
            try { command=JSON.parse(await read(req,2048)) } catch { assertThat(false) }
          }
          removeOldSelection(command)
          return json(await pollResult(pool,profile,poll.id,command,poll.bereich,poll.nr))
        }
        if (path==='/api/persoenlich') {
          assertThat(method==='PUT' && headers['content-type']?.split(';')[0]==='application/json')
          let fields
          try { fields=JSON.parse(await read(req,4096)) } catch { assertThat(false) }
          assertThat(!testMode || testMail || fields?.art!=='mail',403)
          return json(await savePersonal(pool,profile,fields))
        }
        if (path==='/api/mailvorschau') {
          assertThat(!testMode || testMail,403)
          assertThat(method==='PUT' && headers['content-type']?.split(';')[0]==='application/json')
          let fields
          try { fields=JSON.parse(await read(req,128)) } catch { assertThat(false) }
          return json(await savePreview(pool,profile,fields?.aktiv))
        }
        if (path==='/api/profil') {
          assertThat(method==='PUT' && headers['content-type']?.startsWith('multipart/form-data;'))
          const change=await profileChange(req)
          if (change.fehler) return reply(400,change.fehler)
          return json(await saveProfile(pool,profile,change,storage))
        }
        if (path==='/api/einladungslink') {
          assertThat(!testMode || testMail,403)
          assertThat(method==='POST' && headers['x-mitte-profil']===String(profile.id),403)
          assertThat(headers['content-type']?.split(';')[0]==='application/x-www-form-urlencoded')
          const fields=new URLSearchParams(await read(req,256))
          return json(await ownLink(pool,profile,links,fields.get('ersetzen')))
        }
        if (path==='/api/einladung') {
          if (isReadRequest) {
            mailPreview(res)
            return html(invitation(links,profile.name).html)
          }
          assertThat(!testMode || testMail,403)
          assertThat(method==='POST' && headers['x-mitte-profil']===String(profile.id),403)
          assertThat(headers['content-type']?.split(';')[0]==='application/x-www-form-urlencoded')
          await account.einladen(profile,new URLSearchParams(await read(req,2048)).get('mail'))
          return reply(204)
        }
        if (path==='/api/bewerbungen/vorschau') {
          assertThat(!testMode && method==='POST',403)
          const f=new URLSearchParams(await read(req,256*1024))
          assertThat(f.get('profil')===String(profile.id),403)
          let data
          try { data=JSON.parse(f.get('inhalt')) } catch { assertThat(false) }
          const preview=await mails.senden(profile,data,true)
          mailPreview(res)
          return html(preview)
        }
        if (path==='/api/bewerbungen/mcp') {
          assertThat(!testMode && headers['x-mitte-profil']===String(profile.id),403)
          let data
          if (!isReadRequest) {
            assertThat(method==='PUT' && headers['content-type']==='application/json')
            try { data=JSON.parse(await read(req,128*1024)) } catch (error) { assertThat(false,error.status||400) }
          }
          return json(await application.mcp(profile,url.searchParams.get('id'),data,url.searchParams.get('app')))
        }
        if (path==='/api/bewerbungen') {
          assertThat(!testMode,403)
          if (isReadRequest) {
            const id=url.searchParams.get('id')
            return json(id===null?await application.liste(profile):await application.single(profile,id))
          }
          assertThat(method==='PUT' && headers['content-type']?.split(';')[0]==='application/json')
          let fields
          try { fields=JSON.parse(await read(req,192*1024)) } catch (error) { assertThat(false,error.status||400) }
          return json(await application.run(profile,fields))
        }
        if (path==='/api/stand') {
          if (isReadRequest) {
            res.setHeader('X-Mitte-Oberflaeche',interfacesVersion)
            const since=url.searchParams.get('seit')
            const isPrivate=url.searchParams.get('privat')
            const changed=isPrivate!==null && profile.privat!==isPrivate
            const onlyMail=url.searchParams.get('posteingang')==='1'
            const state=await load(pool,profile,changed?null:since,delivery,onlyMail,live)
            if (onlyMail) return state?json(state):reply(204)
            if (state && url.searchParams.get('abgleich')==='1') sync(state,since)
            if (state?.profil && storage?.pruefen) state.profil.virenpruefung=preview?'lokal':'aktiv'
            if (state && preview) {
              state.profil.konferenz=conference?(conference.lokal?'lokal':'cloud'):'fehlt'
              if (localMail) Object.assign(state.profil,{terminversand:true,terminTestpost:true})
            }
            if (state && testMode) state.profil.testbetrieb=true
            if (state && trace) state.profil.aufnahmen=true
            if (state && (testMode || live)) Object.assign(state.profil,{terminversand:!!sendEvent && delivery.productive(),konferenz:conference?'cloud':'fehlt'})
            return state?json(state):reply(204)
          }
          assertThat(method==='PUT' && headers['content-type']?.split(';')[0]==='application/json')
          const content=await read(req,40*1024*1024)
          let pkg
          try { pkg=JSON.parse(content) } catch { assertThat(false) }
          if (Array.isArray(pkg?.bilder) && pkg.bilder.some(b=>['pdf','video','md'].includes(mediaKind(b?.format)))) {
            account.limit('dateipruefung:'+profile.id,60)
          }
          removeOldSelection(pkg)
          const state=await save(pool,profile,pkg,storage,delivery)
          void send?.()
          messagesChanged(pkg.aenderungen,profile.id)
          return json(state)
        }
        if (isReadRequest && /^\/api\/bilder\/[a-f0-9]{16}$/.test(path)) {
          const image=await imageReference(pool,profile,path.split('/').at(-1))
          return await sendAttachment(req,res,image,storage)
        }
        assertThat(false,404)
      }
      if (path==='/os' || path.startsWith('/os/')) {
        assertThat(isReadRequest)
        if (path==='/os') return next('/os/')
        if (!profile) return next('/anmelden?weiter='+encodeURIComponent(path+url.search))
        const room=/^\/os\/konferenz\/([a-f0-9-]{36})$/.exec(path)
        if (room && !profile.eingewilligt) return html(ui)
        if (room) {
          assertThat(conference,404)
          const file=await loadFile('/os/conference.html',stagingSite)
          const profiles=async circle=>(await pool.query(`SELECT k.id AS konto,k.name,p.inhalt->>'foto' AS foto
            FROM mitte.konto k LEFT JOIN mitte.eintrag p ON p.bereich='profil' AND p.autor=k.id
            WHERE k.id=ANY($1::int[]) AND k.aktiv AND k.uid IS NOT NULL`,[circle])).rows
          const people=direct.personen(room[1],profile.id)
          const t=people?null:await events.raum(room[1])
          conferenceHeader(res,conference)
          const mode=trace?'aufnahme':'termin'
          if (people) return html(roomPage(file.inhalt,profile.id,await profiles(people),'anruf'))
          if (!t?.kreis.includes(profile.id)) return html(roomPage(file.inhalt,profile.id,[],mode))
          assertThat(t.zeit && !t.abgesagt && t.ort.art==='livekit',404)
          return html(roomPage(file.inhalt,profile.id,await profiles(t.kreis),mode))
        }
        const {redirect: address,ported}=webRoute(path,url.search,headers['user-agent'],!!expo)
        if (address) return next(address)
        // The changelog embeds its films. Both interfaces reach it without a new document.
        videoPage(res)
        if (ported) {
          res.setHeader('Content-Security-Policy',allowEmptyStyle(res.getHeader('Content-Security-Policy')))
          return html(expo.document)
        }
        return html(ui)
      }
      if (path==='/verwaltung' && profile && !profile.eingewilligt) {
        if (isReadRequest) return next('/os/')
        assertThat(false,412)
      }
      assertThat(isReadRequest || method==='POST')
      const withImage=path==='/einladung/abschliessen' && headers['content-type']?.startsWith('multipart/form-data')
      if (withImage && !isReadRequest) assertThat(value('bestaetigung'),401)
      const input=isReadRequest?null:withImage?await profileForm(req):new URLSearchParams(await read(req,8192))
      const fields=input?Object.fromEntries(input):null
      if (fields?.iphone!==undefined) {
        assertThat(path==='/zweiter-faktor' && headers['content-type']?.split(';')[0]==='application/x-www-form-urlencoded')
        assertThat(input.size===Object.keys(fields).length && (fields.passkey!==undefined
          ?input.size===3 && fields.weiter!==undefined:input.size===2 && fields.code!==undefined))
      }
      if (fields && path==='/verwaltung') assertThat((await account.sitzung(sessionCookie))?.verwaltung,403)
      const result=await account.bearbeiten({url,profil: profile,felder: fields,keks: sessionCookie,vorstufe: preliminary,passkeyAbfrage:value('passkey'),nachweis:value('bestaetigung'),
        ip,browser:headers['user-agent'],mobil: mobile})
      if (profile && path==='/abmelden' && method==='POST') online.entfernen(profile.id)
      if (typeof result==='string') return html(result)
      const cookies=[]
      for (const [field,name,duration] of [['keks','sitzung',sessionDuration],['vorstufe','anmeldung',300],['nachweis','bestaetigung',600]]) {
        const token=result[field]
        if (token!==undefined) cookies.push(cookie(name,token,duration))
      }
      if (value('passkey') && (result.keks!==undefined || result.passkeyErledigt)) cookies.push(cookie('passkey','',0))
      if (cookies.length) res.setHeader('Set-Cookie',cookies)
      if (result.html) return html(result.html,result.status)
      return next(result.ziel)
    } catch (e) {
      const app=isAppPath(req.url.split('?')[0])
      if (e instanceof CheckError) {
        res.setHeader('X-Mitte-Dateipruefung',e.grund)
        if (app) {
          const rejected=['fund','format'].includes(e.grund)
          return reply(rejected?422:503,JSON.stringify({code:rejected?'INVALID_INPUT':'UNAVAILABLE'}),'application/json; charset=utf-8')
        }
        if (e.grund==='fund') return reply(422,'Eine Datei wurde als möglicherweise schädlich erkannt.')
        if (e.grund==='format') return reply(422,'Eine Datei kann nicht vollständig geprüft werden.')
        return reply(503,'Die Virenprüfung ist derzeit nicht verfügbar.')
      }
      const status=e instanceof ZodError || (app && e instanceof SyntaxError)?400:e.code==='ENOENT'?404:e.code==='23505'?409:reports[e.status]?e.status:503
      const reference=status===503?log(req,e,testMode):null
      if (reference) res.setHeader('X-Mitte-Referenz',reference)
      const statusMessage=reports[status]||'Der Dienst ist vorübergehend nicht erreichbar. Referenz '+reference
      if (app) {
        const code=({400:'INVALID_REQUEST',401:'UNAUTHORIZED',403:'FORBIDDEN',404:'NOT_FOUND',405:'METHOD_NOT_ALLOWED',
          409:'CONFLICT',412:'CONSENT_REQUIRED',413:'TOO_LARGE',415:'UNSUPPORTED_MEDIA_TYPE',422:'INVALID_INPUT',429:'RATE_LIMITED'})[status]||'UNAVAILABLE'
        return reply(status,JSON.stringify({code}),'application/json; charset=utf-8')
      }
      if (req.url.startsWith('/api/')) return reply(status,statusMessage)
      return html(page('Bitte prüfen',`<p role="alert">${statusMessage}</p><p><a href="/">Zur Startseite</a></p>`),status)
    }
  })
  const exits=[send,sendEvent].filter(Boolean)
  const deliver=()=>Promise.all(exits.map(s=>s()))
  deliver.warten=()=>Promise.all(exits.map(s=>s.warten()))
  server.postausgang=deliver
  server.aufnahmen=trace
  server.on('listening',()=>{
    if (!provider || !trace) return
    const clock=setInterval(trace.interval,5000).unref()
    server.once('close',()=>clearInterval(clock))
  })
  const closeEntry=server.close.bind(server)
  server.close=done=>{
    direct?.stoppen()
    chatRoom.stop()
    return closeEntry(done)
  }
  server.on('listening',()=>{
    if (!provider || !exits.length) return
    void deliver()
    const interval=setInterval(deliver,30000)
    interval.unref()
    server.once('close',()=>clearInterval(interval))
  })
  return server
}
