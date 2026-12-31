import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { localEvents, calendar, eventPreview } from './events.mjs'
import { calls, callPath } from './calls.mjs'
import { chat, chatPath } from './chat.mjs'
import { conferenceAccess, conferenceHeader, roomPage, admission, waitingArea } from './conference.mjs'
import { evaluate, localPolls, pollPlace } from './polls.mjs'
import { appDownloads } from './app-download.mjs'
import messageRules from '../web/read-state.js'
import { involved, recipient, localMessages, missedCall } from './messages.mjs'
import { adjust, personalCommand } from './personal.mjs'
import { projectStatusValid } from './project-status.mjs'
import { checkReleasePlanning } from './release-planning.mjs'
import { taskStatusValid } from './task-status.mjs'
import { agreementsValid } from './agreement.mjs'
import { localCommentsValid } from './comments.mjs'
import { invitation } from './invitation.mjs'
import { publicUpdates } from '../web/release-notes.js'
import { securityHeader, mailPreview, videoPage } from './security-header.mjs'
import { profileChange, profileForm, profileMatches } from './profile.mjs'
import { supplementContact } from './contact.mjs'
import { presence } from './presence.mjs'
import { formatMatches, mediaKind, sendMedium } from './media.mjs'
import { createServer } from 'node:http'
import { ZodError } from 'zod'
import { DatabaseSync } from 'node:sqlite'
import { accountService } from './accounts.mjs'
import { signOutPath } from './session.mjs'
import { notifications, subject } from './notifications.mjs'
import { loadFile, fallbackPage, form, integrate, siblingSite } from './website.mjs'

const identifier = /^[a-z0-9-]+$/
const collections = ['projekte','fragen','teams','aufgaben','dokumente']

// Only workspace pages load the interface. Missing files remain 404.
const osPage = /^\/os\/(?:aufgaben?|projekte?|fragen?|abgeschlossen|abstimmungen|termine|konferenz|entscheidungen|entscheidung|beschluss|teams|mitglieder|feedback|nachrichten|wissen|konto|suche|info|entwurf|start|posteingang|neuigkeiten|gespeichert|roadmap|architektur|funktionen|technologien|agenten)(?:\/[^/]+){0,2}\/?$/
function afterSignIn(target) {
  if (!target?.startsWith('/os/')) return '/os/'
  const {pathname,search}=new URL(target,'http://127.0.0.1')
  return osPage.test(pathname)?pathname+search:'/os/'
}

function valid(data) {
  return (data?.feedback===undefined || (Array.isArray(data.feedback) && data.feedback.every(t=>typeof t?.id==='string' && identifier.test(t.id) && Array.isArray(t.kommentare)))) &&
    data?.fassung===1 && Array.isArray(data.nachrichten) &&
    Array.isArray(data.konten) && data.konten.length>0 &&
    collections.every(name=>{
      const list=data[name]
      return Array.isArray(list) && list.every(e=>typeof e?.id==='string' && identifier.test(e.id)) &&
        new Set(list.map(e=>e.id)).size===list.length
    }) && data.dokumente.every(d=>d.fassungen?.length && (d.kommentare===undefined || Array.isArray(d.kommentare))) &&
    data.fragen.every(f=>Array.isArray(f.verlauf) && Array.isArray(f.beitraege) &&
      [f,...f.beitraege].every(e=>Array.isArray(e?.zustimmung??[]) && Array.isArray(e?.ablehnung??[]))) &&
    data.aufgaben.every(a=>Array.isArray(a.kommentare))
}

async function read(request,limit) {
  const parts=[]
  let size=0
  for await (const part of request) {
    size+=part.length
    if (size>limit) throw new RangeError()
    parts.push(part)
  }
  return Buffer.concat(parts).toString()
}

export function localService(file,website=siblingSite) {
  const db=new DatabaseSync(file)
  db.exec(`
    CREATE TABLE IF NOT EXISTS arbeitsbereich (
      id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL, inhalt TEXT
    );
    INSERT OR IGNORE INTO arbeitsbereich VALUES (1,0,NULL);
    CREATE TABLE IF NOT EXISTS bilder (id TEXT PRIMARY KEY, format TEXT NOT NULL, inhalt BLOB NOT NULL, beteiligte TEXT);
    CREATE TABLE IF NOT EXISTS umfragestimmen (frage TEXT PRIMARY KEY, stimmen TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS persoenlich (konto INTEGER PRIMARY KEY, wert TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS vorschau (konto INTEGER,art TEXT,ziel TEXT,zeit INTEGER);
    CREATE INDEX IF NOT EXISTS vorschau_konto ON vorschau(konto);
    CREATE TABLE IF NOT EXISTS reaktionen (nachricht TEXT,konto INTEGER,zeichen TEXT,zeit INTEGER,PRIMARY KEY(nachricht,konto,zeichen));
  `)
  const readPrivate=db.prepare('SELECT wert FROM persoenlich WHERE konto=?')
  const isPrivate=id=>JSON.parse(readPrivate.get(id)?.wert||'{}')
  const accounts=accountService(db)
  const state=db.prepare('SELECT version, inhalt FROM arbeitsbereich WHERE id=1')
  const version=db.prepare('SELECT version FROM arbeitsbereich WHERE id=1')
  const save=db.prepare('UPDATE arbeitsbereich SET inhalt=?, version=version+1 WHERE id=1 AND version=?')
  // Old local message images also get the recipient list of the original message.
  if (!db.prepare('PRAGMA table_info(bilder)').all().some(s=>s.name==='beteiligte')) {
    db.exec('BEGIN IMMEDIATE')
    try {
      db.exec('ALTER TABLE bilder ADD COLUMN beteiligte TEXT')
      const associate=db.prepare('UPDATE bilder SET beteiligte=? WHERE id=? AND beteiligte IS NULL')
      for (const m of JSON.parse(state.get().inhalt)?.nachrichten||[]) {
        for (const [,id] of m.inhalt.matchAll(/(?:bild|video|pdf):([a-f0-9]{16})/g)) {
          associate.run(JSON.stringify([m.von,...recipient(m)]),id)
        }
      }
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
  const saveImage=db.prepare('INSERT INTO bilder(id,format,inhalt,beteiligte) VALUES (?,?,?,?)')
  const readImage=db.prepare('SELECT format, inhalt, beteiligte FROM bilder WHERE id=?')

  function saveProfile(id,change) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const current=state.get()
      const data=JSON.parse(current.inhalt)
      const person=data?.konten.find(k=>k.konto===id) || accounts.mitglieder().find(k=>k.konto===id)
      if (!profileMatches(person,change)) {
        db.exec('ROLLBACK')
        return null
      }
      const {foto: photo,ort: place}=change
      if (photo) {
        saveImage.run(photo.id,photo.format,photo.puffer,null)
        db.prepare('DELETE FROM bilder WHERE id=(SELECT foto FROM profil WHERE konto=?)').run(id)
        person.foto=photo.id
      }
      if (place!==undefined) person.ort=place
      if (change.beitrag!==undefined) person.beitrag=change.beitrag
      const contact=supplementContact(person.kontakt,change.kontakt?.neu)
      if (Object.keys(contact).length) person.kontakt=contact
      else delete person.kontakt
      db.prepare(`INSERT INTO profil(konto,foto,ort,beitrag,kontakt) VALUES(?,?,?,?,?)
        ON CONFLICT(konto) DO UPDATE SET foto=excluded.foto,ort=excluded.ort,beitrag=excluded.beitrag,kontakt=excluded.kontakt`)
        .run(id,person.foto||'',person.ort||'',person.beitrag||'',JSON.stringify(contact))
      save.run(data?JSON.stringify(data):null,current.version)
      db.exec('COMMIT')
      return {ort:person.ort||'',beitrag:person.beitrag||'',foto:person.foto||null,kontakt: contact,version:current.version+1}
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  // A write covers the new state and all newly used images. Only a change based
  // on the version that was read can win.
  function write(pkg,profile) {
    if (!Number.isSafeInteger(pkg?.version) || !valid(pkg.daten) || !Array.isArray(pkg.bilder)) return 400
    // The account mapping comes from the database, not from the form.
    const current=accounts.mitglieder()
    if (pkg.daten.konten.some(p=>!p || typeof p.name!=='string')) return 400
    const profiles=pkg.daten.konten.filter(p=>p.konto)
    const before=state.get()
    const old=JSON.parse(before.inhalt)
    if (profiles.length!==current.length || current.some(k=>!profiles.some(p=>p.konto===k.konto && p.name===k.name))) return 409
    pkg.daten.konten=pkg.daten.konten.map(p=>{
      if (!p.konto) return p
      const entry=current.find(k=>k.konto===p.konto)
      // Earlier revisions stored the location only in the workspace.
      const place=old?.konten.find(k=>k.konto===p.konto)?.ort
      return {...entry,ort:place??entry.ort}
    })
    const projects=new Map(old?.projekte.map(p=>[p.id,p]))
    if (!pkg.daten.projekte.every(p=>projectStatusValid(p,projects.get(p.id),pkg.daten))) return 400
    for (const p of pkg.daten.projekte) {
      const status=checkReleasePlanning(p,projects.get(p.id),profile)
      if (status!==200) return status
    }
    const tasks=new Map(old?.aufgaben.map(a=>[a.id,a]))
    if (!pkg.daten.aufgaben.every(a=>taskStatusValid(a,tasks.get(a.id),pkg.daten))) return 400
    // A stale state is a conflict, not tampering with other people's votes.
    if (pkg.version!==before.version) return 409
    localPolls(pkg.daten,old,profile)
    if (!agreementsValid(pkg.daten.fragen,old?.fragen,profile.name)) return 403
    if (!localCommentsValid(old,pkg.daten,profile.name,!!profile.verwaltung)) return 403
    const messages=localMessages(old?.nachrichten||[],pkg.daten.nachrichten,profile.name,pkg.daten.konten)
    if (!messages) return 403
    const content=JSON.stringify(pkg.daten)
    const images=[]
    let size=0
    for (const image of pkg.bilder) {
      const kind=mediaKind(image?.format)
      if (!kind || !/^[a-f0-9]{16}$/.test(image?.id) || !content.includes(kind+':'+image.id) ||
          typeof image.inhalt!=='string') return 400
      const bytes=Buffer.from(image.inhalt,'base64')
      size+=bytes.length
      if (!bytes.length || bytes.length>10*1024*1024 || size>25*1024*1024) return 413
      const m=pkg.daten.nachrichten.find(m=>m.inhalt.includes(kind+':'+image.id))
      images.push([image.id,image.format,bytes,m?JSON.stringify([m.von,...recipient(m)]):null])
    }
    pkg.daten.nachrichten=messages
    db.exec('BEGIN IMMEDIATE')
    try {
      if (!save.run(JSON.stringify(pkg.daten),pkg.version).changes) {
        db.exec('ROLLBACK')
        return 409
      }
      for (const image of images) saveImage.run(...image)
      const events=notifications(old,pkg.daten,profile,current.map(k=>{
        const {abos: subscriptions,stumm: muted}=isPrivate(k.konto)
        return {...k,abos: subscriptions,stumm: muted}
      }))
      for (const {konto: account,art: kind,ziel: target} of events) {
        db.prepare('INSERT INTO vorschau VALUES (?,?,?,?)').run(account,kind,target,Date.now())
      }
      for (const account of new Set(events.map(e=>e.konto))) {
        db.prepare(`DELETE FROM vorschau WHERE rowid IN (SELECT rowid FROM vorschau WHERE konto=? AND art<>'direkt' ORDER BY rowid DESC LIMIT -1 OFFSET 100)`).run(account)
        db.prepare(`DELETE FROM vorschau WHERE rowid IN (SELECT rowid FROM vorschau WHERE konto=? AND art='direkt' ORDER BY rowid DESC LIMIT -1 OFFSET 5)`).run(account)
      }
      db.exec('COMMIT')
      return 200
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  const online=presence()
  const readMessages=()=>JSON.parse(state.get().inhalt)?.nachrichten??[]
  function accountsOf(m) {
    const numbers=new Map(accounts.mitglieder().map(k=>[k.name,k.konto]))
    return [m.von,...recipient(m)].map(name=>numbers.get(name)).filter(Boolean).sort((a,b)=>a-b)
  }
  const chatRoom=chat({
    circle(profile,id) {
      const m=readMessages().find(m=>m.id===id)
      if (!m || !involved(m,profile.name)) throw Object.assign(new Error('Gespräch nicht verfügbar.'),{status:404})
      return accountsOf(m)
    },
    read(circle) {
      const history=readMessages().filter(m=>m.id && accountsOf(m).join()===circle.join())
      const reactions={}
      for (const r of db.prepare('SELECT nachricht,zeichen,konto FROM reaktionen WHERE nachricht IN (SELECT value FROM json_each(?)) ORDER BY zeit,rowid')
        .all(JSON.stringify(history.map(m=>m.id)))) {
        const list=reactions[r.nachricht]??=[]
        const existing=list.find(([emoji])=>emoji===r.zeichen)
        if (existing) existing[1].push(r.konto)
        else list.push([r.zeichen,[r.konto]])
      }
      return {verlauf:history.length+'-'+history.filter(m=>m.gelesen.length).length,reaktionen: reactions}
    },
    set(profile,{nachricht: message,zeichen: emoji,aktiv: active}) {
      if (active) db.prepare('INSERT OR IGNORE INTO reaktionen VALUES (?,?,?,?)').run(message,profile.id,emoji,Date.now())
      else db.prepare('DELETE FROM reaktionen WHERE nachricht=? AND konto=? AND zeichen=?').run(message,profile.id,emoji)
    }
  })
  const events=localEvents(db)
  const access=conferenceAccess()
  const receiver=waitingArea(access,events.raum)
  const direct=calls(access,nr=>accounts.mitglieder().find(p=>p.konto===nr),undefined,(from,to,time)=>{
    const {inhalt: content,version}=state.get()
    const data=JSON.parse(content)
    const name=nr=>accounts.mitglieder().find(p=>p.konto===nr)?.name
    // Before the first save there is no shared state yet.
    if (!data || !name(from) || !name(to)) return
    data.nachrichten.push(missedCall(randomUUID(),name(from),name(to),time))
    save.run(JSON.stringify(data),version)
  })
  const download=appDownloads()
  const service=createServer(async (request,reply)=>{
    const send=(status,content='',format='text/plain; charset=utf-8')=>{
      reply.writeHead(status,{'Content-Type':format})
      reply.end(content)
    }
    const json=data=>send(200,JSON.stringify(data),'application/json')
    const html=(content,status=200)=>send(status,content,'text/html; charset=utf-8')
    const next=target=>{
      reply.setHeader('Location',target)
      send(303)
    }
    reply.setHeader('X-Robots-Tag','noindex, nofollow')
    reply.setHeader('Cache-Control','no-store')
    securityHeader(reply,request.url.split('?')[0])
    const host='127.0.0.1:'+service.address().port
    const {origin}=request.headers
    if (request.headers.host!==host || (origin && origin!=='http://'+host)) return send(403)
    try {
      const url=new URL(request.url,'http://'+host)
      const path=url.pathname
      if (['GET','HEAD'].includes(request.method) && /^\/os\/im-browser\/konferenz\/[a-f0-9-]{36}$/.test(path)) {
        return next('/os/konferenz/'+path.split('/').at(-1))
      }
      if (path.startsWith('/os/download/')) return download(path,request.method,reply)
      if (path==='/updates/stand.json') {
        return ['GET','HEAD'].includes(request.method)?json(publicUpdates()):send(405)
      }
      const session=accounts.sitzung(request,reply)
      const {profil: profile}=session
      if (!['GET','HEAD'].includes(request.method) && origin!=='http://'+host) return send(403)
      if (request.method==='POST' && path==='/abmelden') {
        if (profile) online.entfernen(profile.id)
        session.setzen(null)
        return next('/')
      }
      if (path==='/registrieren' || path==='/anmelden') {
        const target=afterSignIn(url.searchParams.get('weiter'))
        if (profile) return next(target)
        const fresh=path==='/registrieren'
        if (request.method==='GET') return html(form(fresh,target))
        if (request.method!=='POST') return send(405)
        const withImage=fresh && request.headers['content-type']?.startsWith('multipart/form-data')
        if (!withImage && request.headers['content-type']?.split(';')[0]!=='application/x-www-form-urlencoded') return send(415)
        const fields=withImage?await profileForm(request):new URLSearchParams(await read(request,8192))
        const result=await accounts.anmelden(fresh,fields)
        if (result.meldung) return html(form(fresh,target,result.meldung,fields),result.status)
        session.setzen(result.id)
        return next(target)
      }
      if (path==='/api/sitzung' && request.method==='GET') return json({id:profile?.id || 0})
      if (path.startsWith('/api/') && !profile) return send(401)
      if (path==='/api/anwesenheit') {
        if (request.headers['x-mitte-profil']!==String(profile.id)) return send(401)
        if (request.method==='PUT') online.melden(profile.id)
        else if (request.method!=='GET') return send(405)
        return json(online.liste())
      }
      const conversation=chatPath.exec(path)
      if (conversation) {
        if (request.headers['x-mitte-profil']!==String(profile.id)) return send(401)
        if (conversation[1]) {
          if (request.method!=='PUT') return send(405)
          if (request.headers['content-type']!=='application/json') return send(415)
          const command=JSON.parse(await read(request,256))
          if (!session.gueltig()) return send(401)
          if (conversation[1]==='reaktion') return json(await chatRoom.react(profile,command))
          await chatRoom.reportTyping(profile,command)
          return send(204)
        }
        if (request.method!=='GET') return send(405)
        const abort=new AbortController()
        reply.once('close',()=>abort.abort())
        const live=await chatRoom.follow(profile,url.searchParams.get('nachricht'),url.searchParams.get('kennt'),abort.signal)
        return session.gueltig()?json(live):send(401)
      }
      const call=callPath.exec(path)
      if (call) {
        if (!direct) return send(404)
        if (request.headers['x-mitte-profil']!==String(profile.id)) return send(401)
        const [,id,part]=call
        if (request.method==='POST') {
          if (part==='einlass') return json(await direct.einlass(id,profile))
          if (part==='beenden') return json(direct.beenden(id,profile.id))
          if (id) return send(405)
          if (request.headers['content-type']!=='application/json') return send(415)
          const command=JSON.parse(await read(request,128))
          if (!session.gueltig()) return send(401)
          return json(await direct.starten(profile,command?.an))
        }
        if (part || request.method!=='GET') return send(405)
        if (id) return json(direct.stand(id,profile.id))
        const abort=new AbortController()
        reply.once('close',()=>abort.abort())
        const state=await direct.incoming(profile.id,url.searchParams.get('kennt'),abort.signal)
        return session.gueltig()?json(state):send(401)
      }
      const event=/^\/api\/termine(?:\/([a-f0-9-]{36})(?:\/(einlass|wartebereich|vorschau|kalender\.ics))?)?$/.exec(path)
      if (event) {
        const [,id,part]=event
        const method=request.method
        const account=request.headers['x-mitte-profil']
        if ((account || method!=='GET') && account!==String(profile.id)) return send(401)
        if (method==='GET') {
          if (!id) return json(events.liste(profile.id))
          const t=events.holen(id,profile.id)
          if (part==='vorschau') {
            mailPreview(reply)
            const person=accounts.mitglieder().find(p=>p.konto===t.von)
            return html(eventPreview(t,'http://'+host,person?.name??'Ein Mitglied',profile.id))
          }
          const people=db.prepare('SELECT id,name,mail FROM zugang WHERE id IN (SELECT value FROM json_each(?))').all(JSON.stringify(t.kreis))
          if (part==='kalender.ics') {
            const entry=t.von===profile.id && !t.abgesagt && url.searchParams.get('eintrag')==='1'
            reply.setHeader('Content-Disposition','attachment; filename="mitte.ics"')
            return send(200,calendar(t,'http://'+host,profile.mail,profile.id,undefined,entry,people),'text/calendar; charset=utf-8'+(entry?'':'; method='+(t.abgesagt?'CANCEL':'REQUEST')))
          }
          if (part) return send(405)
          return json({...t,teilnehmerMails:Object.fromEntries(people.map(p=>[p.id,p.mail]))})
        }
        if (part==='wartebereich' && method==='POST') {
          if (!receiver) return send(404)
          if (request.headers['content-type']!=='application/json') return send(415)
          const command=JSON.parse(await read(request,512))
          if (!session.gueltig()) return send(401)
          return json(await receiver.bearbeiten(id,profile,command))
        }
        if (part==='einlass' && method==='POST') return json(await admission(events.holen(id,profile.id),profile,access))
        if (part || method!==(id?'PUT':'POST')) return send(405)
        if (request.headers['content-type']!=='application/json') return send(415)
        const command=JSON.parse(await read(request,16384))
        if (!session.gueltig()) return send(401)
        const before=id && receiver?events.holen(id,profile.id):null
        const saved=events.schreiben(id,command,profile,id && !command?.gaeste?null:JSON.parse(state.get().inhalt),accounts.mitglieder())
        if (before && !['antwort','teilnahme','ausblenden'].includes(command.aktion)) await receiver.sync(before,saved)
        return json(saved)
      }
      const poll=pollPlace(path)
      if (poll) {
        const {id,bereich: area,nr,schluessel: key}=poll
        const write=request.method==='PUT'
        if (!write && request.method!=='GET') return send(405)
        const account=request.headers['x-mitte-profil']
        if ((write || account) && account!==String(profile.id)) return send(401)
        if (write && request.headers['content-type']!=='application/json') return send(415)
        const command=write?JSON.parse(await read(request,2048)):undefined
        if (!session.gueltig()) return send(401)
        const e=JSON.parse(state.get().inhalt)?.[area].find(e=>e.id===id)
        if (!e || (area==='nachrichten' && !involved(e,profile.name))) return send(404)
        const attachment=nr?(e.beitraege??e.kommentare)?.[nr-1]:e
        if (!attachment?.umfrage) return send(404)
        const votes=JSON.parse(db.prepare('SELECT stimmen FROM umfragestimmen WHERE frage=?').get(key)?.stimmen??'{}')
        const names=new Map(accounts.mitglieder().map(k=>[k.konto,k.name]))
        const result=evaluate(attachment.umfrage,e.verlauf??[],votes,profile.id,command,names)
        if (write) db.prepare('INSERT OR REPLACE INTO umfragestimmen VALUES (?,?)').run(key,JSON.stringify(votes))
        return json(result)
      }
      if (path==='/api/sitzungen' || signOutPath.test(path)) {
        const id=request.headers['x-mitte-profil']
        if ((id || request.method==='PUT') && id!==String(profile.id)) return send(401)
        if (path==='/api/sitzungen' && request.method==='GET') return json(session.liste())
        const target=signOutPath.exec(path)
        if (target && request.method==='PUT') return send(session.beenden(target[1])?204:404)
        return send(405)
      }
      if (path==='/api/sitzung' && request.method==='PUT') {
        if (request.headers['x-mitte-profil']!==String(profile.id) || !session.extend()) return send(401)
        return send(204)
      }
      if (path==='/api/einladung') {
        if (request.method!=='GET') return send(403)
        mailPreview(reply)
        return html(invitation('http://'+host,profile.name).html)
      }
      if (request.method==='PUT' && path==='/api/persoenlich') {
        if (request.headers['x-mitte-profil']!==String(profile.id)) return send(401)
        if (request.headers['content-type']!=='application/json') return send(415)
        const result=personalCommand.safeParse(JSON.parse(await read(request,4096)))
        if (!result.success) return send(400)
        if (!session.gueltig()) return send(401)
        const command=result.data
        const data=(command.id || command.art==='gruppe') && JSON.parse(state.get().inhalt)
        if (command.art==='gruppe' && !data?.nachrichten.some(m=>m.id===command.start &&
          Array.isArray(m.an) && involved(m,profile.name))) return send(404)
        const question=command.id && data?.fragen.find(f=>f.id===command.id)
        if (command.id && !question) return send(404)
        const old=isPrivate(profile.id)
        const p=adjust(old,command,question)
        if (command.art==='apphinweis' && p===old) return json({anzeigen:false,stand:p.stand})
        db.prepare('INSERT OR REPLACE INTO persoenlich(konto,wert) VALUES (?,?)').run(profile.id,JSON.stringify(p))
        return json(command.art==='apphinweis'?{anzeigen:true,stand:p.stand}:p)
      }
      if (request.method==='PUT' && path==='/api/profil') {
        if (request.headers['x-mitte-profil']!==String(profile.id)) return send(401)
        if (!request.headers['content-type']?.startsWith('multipart/form-data;')) return send(415)
        const change=await profileChange(request)
        if (change.fehler) return send(400,change.fehler)
        if (!session.gueltig()) return send(401)
        const result=saveProfile(profile.id,change)
        return result?json(result):send(409)
      }
      if (request.method==='PUT' && path==='/api/stand') {
        if (request.headers['content-type']!=='application/json') return send(415)
        if (request.headers['x-mitte-profil']!==String(profile.id)) return send(401)
        const pkg=JSON.parse(await read(request,40*1024*1024))
        if (!session.gueltig()) return send(401)
        if (!Array.isArray(pkg?.bilder) || pkg.bilder.length>20) return send(400)
        // Check before the synchronous SQLite write so that version
        // control and saving are not interrupted.
        for (const file of pkg.bilder) {
          if (!file || typeof file.inhalt!=='string') return send(400)
          if (mediaKind(file.format)==='bild') continue
          const bytes=Buffer.from(file.inhalt,'base64')
          if (bytes.length>10*1024*1024) return send(413)
          if (!await formatMatches(file.format,bytes)) return send(400)
        }
        const before=new Map(readMessages().map(m=>[m.id,m.gelesen.length]))
        const status=write(pkg,profile)
        if (status===200) for (const m of pkg.daten.nachrichten) {
          if (m.id && before.get(m.id)!==m.gelesen.length) chatRoom.changed(accountsOf(m),profile.id)
        }
        return status===200?json({version:pkg.version+1}):send(status)
      }
      if (request.method!=='GET' && !(request.method==='HEAD' && /^\/api\/bilder\/[a-f0-9]{16}$/.test(path))) return send(405)
      if (['/werkstatt','/werkstatt/','/werkstatt/index.html'].includes(path)) return next('/os/'+url.search)
      if (path==='/os/livekit.js' && profile) {
        const script=new URL('../../node_modules/livekit-client/dist/livekit-client.umd.js',import.meta.url)
        return send(200,await readFile(script),'text/javascript; charset=utf-8')
      }
      const room=/^\/os\/konferenz\/([a-f0-9-]{36})$/.exec(path)
      if (room && profile) {
        const people=direct?.personen(room[1],profile.id)
        if (people) {
          conferenceHeader(reply,access)
          const {inhalt: content}=await loadFile('/os/conference.html',website)
          return html(roomPage(content,profile.id,accounts.mitglieder().filter(p=>people.includes(p.konto)),'anruf'))
        }
        const t=events.raum(room[1])
        if (!access && !t?.kreis.includes(profile.id)) return send(404)
        conferenceHeader(reply,access)
        const file=await loadFile('/os/conference.html',website)
        if (!t?.kreis.includes(profile.id)) return html(roomPage(file.inhalt,profile.id,[]))
        if (!t.zeit || t.abgesagt || t.ort.art!=='livekit') return send(404)
        const circle=new Set(t.kreis)
        return html(roomPage(file.inhalt,profile.id,accounts.mitglieder().filter(p=>circle.has(p.konto))))
      }
      const subpage=osPage.test(path)
      if (subpage || ['/os','/os/','/os/index.html'].includes(path)) {
        if (!profile) return next(subpage?'/anmelden?weiter='+encodeURIComponent(path+url.search):'/anmelden')
        if (path!=='/os/' && !subpage) return next('/os/'+url.search)
        const page=await loadFile('/os/index.html',website)
        videoPage(reply)
        return html(page.inhalt)
      }
      if (path==='/api/stand') {
        if (request.headers['x-mitte-profil'] && request.headers['x-mitte-profil']!==String(profile.id)) return send(401)
        profile.konferenz=access?(access.lokal?'lokal':'cloud'):'fehlt'
        profile.persoenlich=isPrivate(profile.id)
        profile.chat=true
        const read=url.searchParams.get('privat')
        if ((read===null || read===String(profile.persoenlich.stand||0)) &&
            url.searchParams.get('seit')===String(version.get().version)) return send(204)
        const current=state.get()
        profile.hinweise=db.prepare('SELECT CAST(rowid AS TEXT) AS id,art,ziel,zeit FROM vorschau WHERE konto=? ORDER BY rowid DESC LIMIT 105').all(profile.id)
          .map(({id,art: kind,ziel: target,zeit: time})=>({id,art: kind,betreff:subject[kind],ziel: target,zeit: time}))
        const data=JSON.parse(current.inhalt)
        if (data) data.nachrichten=data.nachrichten.filter(m=>involved(m,profile.name))
        if (url.searchParams.get('posteingang')==='1') {
          const names=(data?.konten??accounts.mitglieder()).filter(k=>k.status==='aktiv').map(k=>k.name)
          return json(messageRules.posteingang(profile,data?.nachrichten??[],names,current.version,profile.hinweise))
        }
        return json({profil: profile,version:current.version,daten: data,mitglieder:current.inhalt?undefined:accounts.mitglieder()})
      }
      const image=/^\/api\/bilder\/([a-f0-9]{16})$/.exec(path)
      if (image) {
        const entry=readImage.get(image[1])
        if (entry?.beteiligte && !JSON.parse(entry.beteiligte).includes(profile.name)) return send(404)
        return entry?sendMedium(request,reply,entry.format,entry.inhalt):send(404)
      }
      if (['/bibliothek','/updates','/datenschutz','/impressum','/statistik'].includes(path)) return next(path+'/')
      const file=await loadFile(path,website).catch(error=>{
        if (error.code==='ENOENT' && path==='/') return null
        throw error
      })
      if (file===null) return html(fallbackPage(profile))
      if (!file) return send(404)
      if (file.oeffentlich) return html(integrate(file.inhalt.toString(),profile,false,'',path==='/'))
      return send(200,file.inhalt,file.format)
    } catch (error) {
      if (error.code==='ENOENT') return send(404)
      if ([403,404,409,429].includes(error.status)) return send(error.status)
      if (error instanceof SyntaxError || error instanceof ZodError || error.status===400) return send(400)
      if (error instanceof RangeError) return send(413)
      send(500)
    }
  })
  const closeEntry=service.close.bind(service)
  service.close=done=>{
    direct?.stoppen()
    chatRoom.stop()
    return closeEntry(done)
  }
  service.on('close',()=>db.close())
  return service
}
