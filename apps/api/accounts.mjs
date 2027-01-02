import { checkProfile } from './profile.mjs'
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { device, sessionDuration as duration } from './session.mjs'

const derive = promisify(scrypt)
const checkValue = (password,salt) => derive(password,salt,64,{
  N:2**17, r:8, p:1, maxmem:192*1024*1024
})
const fingerprint = value => createHash('sha256').update(value).digest('hex')
const normal = value => value.trim().normalize('NFC').toLowerCase()
const error = (statusMessage,status=400) => ({meldung: statusMessage,status})

// Only the service has access to login data. The shared document
// contains only the profile visible to other members.
export function accountService(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS zugang (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, namensschluessel TEXT UNIQUE NOT NULL,
      mail TEXT UNIQUE NOT NULL, salz BLOB NOT NULL, pruefwert BLOB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS profil (
      konto INTEGER PRIMARY KEY REFERENCES zugang(id), foto TEXT NOT NULL, ort TEXT NOT NULL, beitrag TEXT NOT NULL,
      kontakt TEXT NOT NULL DEFAULT '{}'
    );
    CREATE TABLE IF NOT EXISTS sitzung (
      kennung TEXT PRIMARY KEY, konto INTEGER NOT NULL REFERENCES zugang(id),
      bis INTEGER NOT NULL
    );
  `)
  // Existing local databases get the column at startup. Existing profiles stay unchanged.
  if (!db.prepare('PRAGMA table_info(profil)').all().some(s=>s.name==='kontakt')) {
    db.exec("ALTER TABLE profil ADD COLUMN kontakt TEXT NOT NULL DEFAULT '{}'")
  }
  const columns=db.prepare('PRAGMA table_info(sitzung)').all()
  for (const [field,type] of [['nummer','TEXT'],['geraet','TEXT'],['aktiv','INTEGER']]) {
    if (!columns.some(s=>s.name===field)) db.exec('ALTER TABLE sitzung ADD COLUMN '+field+' '+type)
  }
  for (const s of db.prepare('SELECT kennung FROM sitzung WHERE nummer IS NULL').all()) {
    db.prepare('UPDATE sitzung SET nummer=? WHERE kennung=?').run(randomUUID(),s.kennung)
  }
  const active=db.prepare(`SELECT z.id, z.name, z.mail FROM sitzung s JOIN zugang z
    ON z.id=s.konto WHERE s.kennung=? AND s.bis>?`)
  const profile = account => ({id:account.id,name:account.name,mail:account.mail,verwaltung:account.id===1})
  const members = () => db.prepare('SELECT z.id,z.name,p.ort,p.beitrag,p.foto,p.kontakt FROM zugang z LEFT JOIN profil p ON z.id=p.konto ORDER BY z.id').all().map(k=>({
    name:k.name,konto:k.id,status:'aktiv',verwaltung:k.id===1,ort:k.ort||'',...(k.foto?{foto:k.foto,beitrag:k.beitrag}:{}),
    ...(k.kontakt && k.kontakt!=='{}'?{kontakt:JSON.parse(k.kontakt)}:{})
  }))
  const attempts=[]
  let busy=false

  function register(name,mail,salt,value,details) {
    db.exec('BEGIN IMMEDIATE')
    let done=false
    try {
      const state=db.prepare('SELECT inhalt FROM arbeitsbereich WHERE id=1').get()
      const data=JSON.parse(state.inhalt)
      if (db.prepare('SELECT 1 FROM zugang WHERE mail=?').get(mail) ||
          data?.konten.some(k=>k.mail && normal(k.mail)===mail)) {
        return error('Diese E-Mail-Adresse ist bereits vergeben. Melde dich an oder nutze eine andere Adresse.',409)
      }
      if (db.prepare('SELECT 1 FROM zugang WHERE namensschluessel=?').get(normal(name)) ||
          data?.konten.some(k=>normal(k.name)===normal(name)) ||
          ['lea wagner','jonas weber','sara könig','david braun','paul berger','anna beispiel'].includes(normal(name))) {
        return error('Dieser Anzeigename ist schon vergeben. Ergänze zum Beispiel deinen Nachnamen.',409)
      }
      const {lastInsertRowid:id}=db.prepare('INSERT INTO zugang(name,namensschluessel,mail,salz,pruefwert) VALUES (?,?,?,?,?)')
        .run(name,normal(name),mail,salt,value)
      const photo=randomBytes(8).toString('hex')
      const {ort: place,beitrag: post,puffer: buffer}=details
      db.prepare('INSERT INTO profil(konto,foto,ort,beitrag) VALUES(?,?,?,?)').run(id,photo,place,post)
      db.prepare('INSERT INTO bilder(id,format,inhalt) VALUES(?,?,?)').run(photo,'image/jpeg',buffer)
      if (data) {
        data.konten.push({name,konto:id,status:'aktiv',verwaltung:id===1,ort: place,beitrag: post,foto: photo})
        db.prepare('UPDATE arbeitsbereich SET inhalt=?,version=version+1 WHERE id=1').run(JSON.stringify(data))
      }
      db.exec('COMMIT')
      done=true
      return {id}
    } finally {
      if (!done) db.exec('ROLLBACK')
    }
  }

  async function signIn(fresh,fields) {
    if (['name','mail','passwort'].some(k=>fields.has(k) && typeof fields.get(k)!=='string')) return error('Bitte überprüfe deine Angaben.')
    const name=(fields.get('name') || '').trim().normalize('NFC').replace(/\s+/g,' ')
    const mail=normal(fields.get('mail') || '')
    const password=fields.get('passwort') || ''
    if (fresh && (!name || name.length>48 || /[\u0000-\u001f]/.test(name))) return error('Gib einen Anzeigenamen mit höchstens 48 Zeichen ein.')
    if (mail.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) return error('Gib eine gültige E-Mail-Adresse ein.')
    if (fresh && (Array.from(password).length<12 || !password.trim())) return error('Verwende ein Testpasswort mit mindestens 12 Zeichen.')
    if (!password || password.length>256) return error('Gib ein Passwort mit höchstens 256 Zeichen ein.')
    const details=fresh?await checkProfile(Object.fromEntries(fields)):null
    if (details?.fehler) return error(details.fehler)
    const now=Date.now()
    while (attempts.length && attempts[0]<now-60000) attempts.shift()
    if (busy || attempts.length>=15) return error('Zu viele Versuche. Bitte warte kurz und versuche es erneut.',429)
    attempts.push(now)
    busy=true
    try {
      const account=fresh?null:db.prepare('SELECT id,salz,pruefwert FROM zugang WHERE mail=?').get(mail)
      const salt=account?.salz || randomBytes(16)
      const value=await checkValue(password,salt)
      if (fresh) return register(name,mail,salt,value,details)
      if (!account || !timingSafeEqual(value,account.pruefwert)) return error('E-Mail-Adresse oder Passwort stimmt nicht.',401)
      return {id:account.id}
    } finally {
      busy=false
    }
  }

  function session(request,reply) {
    const key='mitte_os_'+request.socket.localPort
    const sessionCookie=(request.headers.cookie || '').split(';').map(s=>s.trim()).find(s=>s.startsWith(key+'='))
    const token=sessionCookie?.slice(key.length+1)
    const previous=token && fingerprint(token)
    const account=previous && active.get(previous,Date.now())
    const name=device(request.headers['user-agent'])
    const list=()=>db.prepare(`SELECT nummer,geraet,aktiv,kennung=? AS aktuell FROM sitzung
      WHERE konto=? AND bis>? ORDER BY aktuell DESC, aktiv DESC`).all(previous,account.id,Date.now())
      .map(e=>({...e,aktuell:!!e.aktuell}))
    const finish=number=>number===undefined
      ?db.prepare('DELETE FROM sitzung WHERE konto=? AND kennung<>?').run(account.id,previous).changes>=0
      :db.prepare('DELETE FROM sitzung WHERE konto=? AND kennung<>? AND nummer=? AND bis>?')
        .run(account.id,previous,number,Date.now()).changes===1
    function cookie(value) {
      reply.setHeader('Set-Cookie',`${key}=${value}; Path=/; Max-Age=${value?duration:0}; HttpOnly; SameSite=Strict`)
    }
    function extend() {
      const now=Date.now()
      if (!account || !db.prepare('UPDATE sitzung SET bis=?,geraet=?,aktiv=? WHERE kennung=? AND bis>?')
        .run(now+duration*1000,name,now,previous,now).changes) return false
      cookie(token)
      return true
    }
    function set(id) {
      if (previous) db.prepare('DELETE FROM sitzung WHERE kennung=?').run(previous)
      db.prepare('DELETE FROM sitzung WHERE bis<=?').run(Date.now())
      const value=id?randomBytes(32).toString('hex'):''
      if (id) db.prepare('INSERT INTO sitzung(kennung,konto,bis,nummer,geraet,aktiv) VALUES (?,?,?,?,?,?)')
        .run(fingerprint(value),id,Date.now()+duration*1000,randomUUID(),name,Date.now())
      cookie(value)
    }
    return {profil:account && profile(account),setzen: set,extend,liste: list,beenden: finish,gueltig:()=>previous && !!active.get(previous,Date.now())}
  }
  return {sitzung: session,anmelden: signIn,mitglieder: members}
}
