import {createHash,createHmac,randomBytes,randomInt,timingSafeEqual} from 'node:crypto'
import {z} from 'zod'
import {contactChange} from '../api/contact.mjs'
import {checkPhoto} from '../api/profile.mjs'
import {footer,mailTemplate} from '../api/mail-template.mjs'
import {assertThat} from './rules.mjs'
import {checkSession,transaction} from './data.mjs'
import {address} from './access.mjs'

const hash=s=>createHash('sha256').update(s).digest('hex')
const content=z.string().trim().min(1).max(20000)
const access=z.string().regex(/^[a-f0-9]{48}$/)
const day=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'})
const subject={zusage:'Deine Zusage bei MITTE',frage:'Eine Rückfrage zu deiner Bewerbung',absage:'Deine Bewerbung bei MITTE',nachricht:'Nachricht vom MITTE-Team'}
const job=z.strictObject({aktion:z.literal('senden'),id:z.number().int().positive(),
  art:z.enum(['frage','absage','nachricht']),nachricht:content,referenz:z.uuid(),stand:z.number().int().nonnegative()})

export function applicationMail(pool,delivery,origin,secret,limit) {
  const direct=!!secret
  if (direct && secret.length<32) throw Error('Empfangsschlüssel zu kurz')
  const codes=new Map(),approvals=new Map()
  function confirm(f) {
    const mail=address.parse(f?.mail),v=codes.get(mail)
    const code=String(f.code).trim()
    assertThat(v && v.bis>Date.now() && ++v.versuche<=5 && /^\d{6}$/.test(code) && v.wert===hash(code),401)
    for (const [k,v] of approvals) if (v.bis<=Date.now() || v.mail===mail) approvals.delete(k)
    assertThat(approvals.size<5000,429)
    const receipt=randomBytes(32).toString('hex')
    codes.delete(mail)
    approvals.set(hash(receipt),{mail,bis:Date.now()+3600000})
    return receipt
  }
  function approval(receipt) {
    assertThat(typeof receipt==='string' && /^[a-f0-9]{64}$/.test(receipt),401)
    const v=approvals.get(hash(receipt))
    assertThat(v && v.bis>Date.now(),401)
    return v
  }
  async function inform(id,title) {
    const {rows}=await pool.query('SELECT mail FROM mitte.konto WHERE verwaltung AND aktiv AND uid IS NOT NULL')
    const target=origin+'/os/mitglieder/bewerbungen/'+id
    const html=mailTemplate({ursprung: origin,titel: title,rubrik:'Bewerbungen',ueberschrift:title,einleitung:'Die Details kannst du nach der Anmeldung lesen.',
      aktion:{ziel: target,label:'Bewerbung öffnen'},ende:footer(origin,'Du erhältst diesen Hinweis als Teil der Verwaltung.','')})
    for (const {mail} of rows) {
      try { await delivery.senden(mail,title,title+'\n'+target,html,{hinweis:true}) }
      catch { console.warn('Hinweis auf eine Bewerbung konnte nicht versandt werden.') }
    }
  }
  async function sendCode(value,ip) {
    const mail=address.parse(value)
    limit('bewerben-ip'+ip,20)
    limit('bewerben-mail'+mail,4)
    for (const [k,v] of codes) if (v.bis<Date.now()) codes.delete(k)
    assertThat(codes.size<5000,429)
    const old=codes.get(mail)
    assertThat(!old || old.bis<Date.now()+540000,429)
    assertThat(delivery.erlaubt(mail),422)
    const code=String(randomInt(100000,1000000))
    const title='Dein Code für die Bewerbung bei MITTE'
    const html=mailTemplate({ursprung: origin,titel: title,rubrik:'Mitmachen',ueberschrift:'Bestätige deine E-Mail-Adresse',
      einleitung:'Mit diesem Code kannst du deine Bewerbung einreichen. Er gilt zehn Minuten.',code,
      ende:footer(origin,'Wenn du keine Bewerbung begonnen hast, kannst du diese E-Mail ignorieren.','')})
    codes.set(mail,{bis:Date.now()+600000,wert:hash(code),versuche:0})
    try { await delivery.senden(mail,title,'Dein Code für die Bewerbung ist '+code+'. Er gilt zehn Minuten.',html) }
    catch (e) { codes.delete(mail); throw e }
  }
  async function submit(f,receipt) {
    const mail=address.parse(f.mail),v=approval(receipt)
    assertThat(v.mail===mail,401)
    const name=z.string().trim().min(1).max(100).parse(f.name)
    const text=content.parse(f.inhalt)
    const contacts=contactChange({x:f.x||'',linkedin:f.linkedin||'','bisher-x':'','bisher-linkedin':''})
    assertThat(!contacts.fehler,400)
    const profile={...contacts.neu}
    if (f.foto?.size) {
      assertThat(f.foto.size<=10*1024*1024,413)
      const image=await checkPhoto(f.foto)
      assertThat(!image.fehler,415)
      profile.foto=image.puffer.toString('base64')
    }
    // Check again after the image check and consume before the first database access.
    assertThat(approval(receipt)===v,401)
    approvals.delete(hash(receipt))
    const id=await transaction(pool,async db=>{
      const {rows:[b]}=await db.query('INSERT INTO mitte.bewerbung(name,mail,inhalt,eingang,profil) VALUES($1,$2,$3,$4,$5) RETURNING id',[name,mail,text,day(),profile])
      await db.query("INSERT INTO mitte.bewerbungsverlauf(bewerbung,aktion) VALUES($1,'eingereicht')",[b.id])
      return b.id
    })
    await inform(id,'Neue Bewerbung bei MITTE').catch(()=>console.warn('Bewerbung ohne Hinweis gespeichert.'))
  }
  async function route(db,id) {
    const token=randomBytes(24).toString('hex')
    await db.query('DELETE FROM mitte.antwortweg WHERE bis<=now()')
    await db.query('INSERT INTO mitte.antwortweg(wert,bewerbung) VALUES($1,$2)',[hash(token),id])
    return {link:origin+'/api/bewerben/antwort#'+token,antwort:direct?'b-'+token+'@antwort.mitte.de':undefined}
  }
  function letter(b,kind,message,link) {
    const title=subject[kind],introduction='Hallo '+b.name+','
    const notice=direct?'Antworte direkt von deiner Bewerbungsadresse oder nutze den Link. Beides landet bei deiner Bewerbung. Bitte sende nur Text.':
      'Nutze den Link, um dem MITTE-Team direkt zu antworten. Eine Antwort aus deinem Mailprogramm geht an Christian.'
    const end=footer(origin,'Der persönliche Antwortlink gilt 30 Tage. Bitte leite ihn nicht weiter.','')
    const html=mailTemplate({ursprung: origin,titel: title,rubrik:'MITTE · Kernteam',ueberschrift:title,einleitung: introduction,
      absaetze:[...message.split(/\n+/),'Viele Grüße vom MITTE-Team'],aktion:{ziel:link,label:'Auf MITTE antworten'},hinweis: notice,ende: end})
    return {titel: title,html,text:[introduction,message,'Viele Grüße vom MITTE-Team',notice,link,end.text].join('\n\n')}
  }
  async function send(p,data,preview=false) {
    return dispatch(p,job.parse(data),preview)
  }
  async function dispatch(p,data,preview,fetch) {
    assertThat(p.verwaltung,403)
    if (!preview) limit('bewerbung-versand'+p.id,30)
    return transaction(pool,async db=>{
      await checkSession(db,p)
      const {rows:[b]}=await db.query('SELECT * FROM mitte.bewerbung WHERE id=$1 FOR UPDATE',[data.id])
      assertThat(b,404)
      const e=await fetch?.(db)
      if (fetch && !e) return {id:b.id}
      if (e) assertThat(e.mail===b.mail,409)
      const f=e?{...e,referenz:e.id}:data
      const {rows:[state]}=await db.query('SELECT count(*)::int AS zahl,bool_or(referenz=$2) AS erledigt FROM mitte.bewerbungsverlauf WHERE bewerbung=$1',[b.id,f.referenz])
      if (state.erledigt && !preview) return {id:b.id}
      assertThat(state.zahl===f.stand && (f.art==='nachricht'||['pruefung','rueckfrage'].includes(b.zustand)),409)
      if (preview) return letter(b,f.art,f.nachricht,'#vorschau').html
      assertThat(delivery.erlaubt(b.mail),422)
      const {link,antwort: reply}=await route(db,b.id)
      const mail=letter(b,f.art,f.nachricht,link)
      const status={zusage:'zugesagt',absage:'abgesagt',frage:'rueckfrage'}[f.art]||b.zustand
      await db.query('UPDATE mitte.bewerbung SET zustand=$2 WHERE id=$1',[b.id,status])
      await db.query('INSERT INTO mitte.bewerbungsverlauf(bewerbung,konto,aktion,notiz,referenz) VALUES($1,$2,$3,$4,$5)',
        [b.id,p.id,'post-'+f.art,f.nachricht,f.referenz])
      if (e) await db.query("INSERT INTO mitte.bewerbungsverlauf(bewerbung,konto,aktion,notiz) VALUES($1,$2,'mcp-bestaetigt',$3)",
        [b.id,p.id,'Entwurf von '+e.app+' bestätigt.'])
      await delivery.senden(b.mail,mail.titel,mail.text,mail.html,{antwort: reply})
      return {id:b.id}
    })
  }
  async function replies(token,value,identifier,sender) {
    const text=content.parse(value)
    const id=await transaction(pool,async db=>{
      const {rows:[b]}=await db.query(`SELECT b.id,b.mail,b.zustand FROM mitte.antwortweg a JOIN mitte.bewerbung b ON a.bewerbung=b.id
        WHERE a.wert=$1 AND a.bis>now() FOR UPDATE OF b`,[hash(access.parse(token))])
      assertThat(b,404)
      if (sender!==undefined) assertThat(address.parse(sender)===b.mail,403)
      const reference=hash(token+':'+identifier)
      if ((await db.query('SELECT 1 FROM mitte.bewerbungsverlauf WHERE bewerbung=$1 AND referenz=$2',[b.id,reference])).rowCount) return
      limit('bewerbung-antwort'+b.id,15)
      await db.query('INSERT INTO mitte.bewerbungsverlauf(bewerbung,aktion,notiz,referenz) VALUES($1,$2,$3,$4)',
        [b.id,sender?'mailantwort':'webantwort',text,reference])
      if (b.zustand==='rueckfrage') await db.query("UPDATE mitte.bewerbung SET zustand='pruefung' WHERE id=$1",[b.id])
      return b.id
    })
    if (id) await inform(id,'Antwort auf eine Bewerbung').catch(()=>console.warn('Antwort ohne Hinweis gespeichert.'))
  }
  async function receive(f) {
    assertThat(direct && typeof f?.daten==='string' && /^[a-f0-9]{64}$/.test(f.signatur),403)
    const expected=createHmac('sha256',secret).update(f.daten).digest()
    assertThat(timingSafeEqual(expected,Buffer.from(f.signatur,'hex')),403)
    const m=JSON.parse(f.daten)
    assertThat(Number.isSafeInteger(m.zeit) && Math.abs(Date.now()-m.zeit)<300000,403)
    await replies(m.token,m.text,z.string().min(1).max(256).parse(m.id),address.parse(m.von))
  }
  const draft=(p,data,fetch)=>dispatch(p,data,false,fetch)
  return {direkt: direct,weg: route,senden: send,entwurf: draft,sendCode,bestaetigen: confirm,freigabe: approval,einreichen: submit,empfangen: receive,
    antwort:f=>replies(f.token,f.text,z.uuid().parse(f.id))}
}
