import {createHash,createHmac,randomBytes,randomInt,timingSafeEqual} from 'node:crypto'
import {z} from 'zod'
import {kontaktAenderung} from '../api/kontakt.mjs'
import {fotoPruefen} from '../api/profil.mjs'
import {fusszeile,mailvorlage} from '../api/mailvorlage.mjs'
import {pruefe} from './regeln.mjs'
import {sitzungPruefen,transaktion} from './daten.mjs'
import {adresse} from './zugang.mjs'

const hash=s=>createHash('sha256').update(s).digest('hex')
const inhalt=z.string().trim().min(1).max(20000)
const zugang=z.string().regex(/^[a-f0-9]{48}$/)
const tag=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'})
const betreff={frage:'Eine Rückfrage zu deiner Bewerbung',absage:'Deine Bewerbung bei MITTE',nachricht:'Nachricht vom MITTE-Team'}
const auftrag=z.strictObject({aktion:z.literal('senden'),id:z.number().int().positive(),
  art:z.enum(['frage','absage','nachricht']),nachricht:inhalt,referenz:z.uuid(),stand:z.number().int().nonnegative()})

export function bewerbungspost(pool,versand,ursprung,geheimnis,begrenzen) {
  const direkt=!!geheimnis
  if (direkt && geheimnis.length<32) throw Error('Empfangsschlüssel zu kurz')
  const codes=new Map(),freigaben=new Map()
  function bestaetigen(f) {
    const mail=adresse.parse(f?.mail),v=codes.get(mail)
    const code=String(f.code).trim()
    pruefe(v && v.bis>Date.now() && ++v.versuche<=5 && /^\d{6}$/.test(code) && v.wert===hash(code),401)
    for (const [k,v] of freigaben) if (v.bis<=Date.now() || v.mail===mail) freigaben.delete(k)
    pruefe(freigaben.size<5000,429)
    const beleg=randomBytes(32).toString('hex')
    codes.delete(mail)
    freigaben.set(hash(beleg),{mail,bis:Date.now()+3600000})
    return beleg
  }
  function freigabe(beleg) {
    pruefe(typeof beleg==='string' && /^[a-f0-9]{64}$/.test(beleg),401)
    const v=freigaben.get(hash(beleg))
    pruefe(v && v.bis>Date.now(),401)
    return v
  }
  async function informieren(id,titel) {
    const {rows}=await pool.query('SELECT mail FROM mitte.konto WHERE verwaltung AND aktiv AND uid IS NOT NULL')
    const ziel=ursprung+'/os/mitglieder/bewerbungen/'+id
    const html=mailvorlage({ursprung,titel,rubrik:'Bewerbungen',ueberschrift:titel,einleitung:'Die Details kannst du nach der Anmeldung lesen.',
      aktion:{ziel,label:'Bewerbung öffnen'},ende:fusszeile(ursprung,'Du erhältst diesen Hinweis als Teil der Verwaltung.','')})
    for (const {mail} of rows) {
      try { await versand.senden(mail,titel,titel+'\n'+ziel,html,{hinweis:true}) }
      catch { console.warn('Hinweis auf eine Bewerbung konnte nicht versandt werden.') }
    }
  }
  async function codeSenden(wert,ip) {
    const mail=adresse.parse(wert)
    begrenzen('bewerben-ip'+ip,20)
    begrenzen('bewerben-mail'+mail,4)
    for (const [k,v] of codes) if (v.bis<Date.now()) codes.delete(k)
    pruefe(codes.size<5000,429)
    const alt=codes.get(mail)
    pruefe(!alt || alt.bis<Date.now()+540000,429)
    pruefe(versand.erlaubt(mail),422)
    const code=String(randomInt(100000,1000000))
    const titel='Dein Code für die Bewerbung bei MITTE'
    const html=mailvorlage({ursprung,titel,rubrik:'Mitmachen',ueberschrift:'Bestätige deine E-Mail-Adresse',
      einleitung:'Mit diesem Code kannst du deine Bewerbung einreichen. Er gilt zehn Minuten.',code,
      ende:fusszeile(ursprung,'Wenn du keine Bewerbung begonnen hast, kannst du diese E-Mail ignorieren.','')})
    codes.set(mail,{bis:Date.now()+600000,wert:hash(code),versuche:0})
    try { await versand.senden(mail,titel,'Dein Code für die Bewerbung ist '+code+'. Er gilt zehn Minuten.',html) }
    catch (e) { codes.delete(mail); throw e }
  }
  async function einreichen(f,beleg) {
    const mail=adresse.parse(f.mail),v=freigabe(beleg)
    pruefe(v.mail===mail,401)
    const name=z.string().trim().min(1).max(100).parse(f.name)
    const text=inhalt.parse(f.inhalt)
    const kontakte=kontaktAenderung({x:f.x||'',linkedin:f.linkedin||'','bisher-x':'','bisher-linkedin':''})
    pruefe(!kontakte.fehler,400)
    const profil={...kontakte.neu}
    if (f.foto?.size) {
      pruefe(f.foto.size<=10*1024*1024,413)
      const bild=await fotoPruefen(f.foto)
      pruefe(!bild.fehler,415)
      profil.foto=bild.puffer.toString('base64')
    }
    // Nach der Bildprüfung erneut prüfen und vor dem ersten Datenbankzugriff verbrauchen.
    pruefe(freigabe(beleg)===v,401)
    freigaben.delete(hash(beleg))
    const id=await transaktion(pool,async db=>{
      const {rows:[b]}=await db.query('INSERT INTO mitte.bewerbung(name,mail,inhalt,eingang,profil) VALUES($1,$2,$3,$4,$5) RETURNING id',[name,mail,text,tag(),profil])
      await db.query("INSERT INTO mitte.bewerbungsverlauf(bewerbung,aktion) VALUES($1,'eingereicht')",[b.id])
      return b.id
    })
    await informieren(id,'Neue Bewerbung bei MITTE').catch(()=>console.warn('Bewerbung ohne Hinweis gespeichert.'))
  }
  async function weg(db,id) {
    const token=randomBytes(24).toString('hex')
    await db.query('DELETE FROM mitte.antwortweg WHERE bis<=now()')
    await db.query('INSERT INTO mitte.antwortweg(wert,bewerbung) VALUES($1,$2)',[hash(token),id])
    return {link:ursprung+'/api/bewerben/antwort#'+token,antwort:direkt?'b-'+token+'@antwort.mitte.de':undefined}
  }
  function brief(b,art,nachricht,link) {
    const titel=betreff[art],einleitung='Hallo '+b.name+','
    const hinweis=direkt?'Antworte direkt von deiner Bewerbungsadresse oder nutze den Link. Beides landet bei deiner Bewerbung. Bitte sende nur Text.':
      'Nutze den Link, um dem MITTE-Team direkt zu antworten. Eine Antwort aus deinem Mailprogramm geht an Christian.'
    const ende=fusszeile(ursprung,'Der persönliche Antwortlink gilt 30 Tage. Bitte leite ihn nicht weiter.','')
    const html=mailvorlage({ursprung,titel,rubrik:'MITTE · Kernteam',ueberschrift:titel,einleitung,
      absaetze:[...nachricht.split(/\n+/),'Viele Grüße vom MITTE-Team'],aktion:{ziel:link,label:'Auf MITTE antworten'},hinweis,ende})
    return {titel,html,text:[einleitung,nachricht,'Viele Grüße vom MITTE-Team',hinweis,link,ende.text].join('\n\n')}
  }
  async function senden(p,daten,vorschau=false) {
    pruefe(p.verwaltung,403)
    const f=auftrag.parse(daten)
    if (!vorschau) begrenzen('bewerbung-versand'+p.id,30)
    return transaktion(pool,async db=>{
      await sitzungPruefen(db,p)
      const {rows:[b]}=await db.query('SELECT * FROM mitte.bewerbung WHERE id=$1 FOR UPDATE',[f.id])
      pruefe(b,404)
      const {rows:[stand]}=await db.query('SELECT count(*)::int AS zahl,bool_or(referenz=$2) AS erledigt FROM mitte.bewerbungsverlauf WHERE bewerbung=$1',[b.id,f.referenz])
      if (stand.erledigt && !vorschau) return {id:b.id}
      pruefe(stand.zahl===f.stand && (f.art==='nachricht'||['pruefung','rueckfrage'].includes(b.zustand)),409)
      if (vorschau) return brief(b,f.art,f.nachricht,'#vorschau').html
      pruefe(versand.erlaubt(b.mail),422)
      const {link,antwort}=await weg(db,b.id)
      const mail=brief(b,f.art,f.nachricht,link)
      const zustand={absage:'abgesagt',frage:'rueckfrage'}[f.art]||b.zustand
      await db.query('UPDATE mitte.bewerbung SET zustand=$2 WHERE id=$1',[b.id,zustand])
      await db.query('INSERT INTO mitte.bewerbungsverlauf(bewerbung,konto,aktion,notiz,referenz) VALUES($1,$2,$3,$4,$5)',
        [b.id,p.id,'post-'+f.art,f.nachricht,f.referenz])
      await versand.senden(b.mail,mail.titel,mail.text,mail.html,{antwort})
      return {id:b.id}
    })
  }
  async function antworten(token,wert,kennung,absender) {
    const text=inhalt.parse(wert)
    const id=await transaktion(pool,async db=>{
      const {rows:[b]}=await db.query(`SELECT b.id,b.mail,b.zustand FROM mitte.antwortweg a JOIN mitte.bewerbung b ON a.bewerbung=b.id
        WHERE a.wert=$1 AND a.bis>now() FOR UPDATE OF b`,[hash(zugang.parse(token))])
      pruefe(b,404)
      if (absender!==undefined) pruefe(adresse.parse(absender)===b.mail,403)
      const referenz=hash(token+':'+kennung)
      if ((await db.query('SELECT 1 FROM mitte.bewerbungsverlauf WHERE bewerbung=$1 AND referenz=$2',[b.id,referenz])).rowCount) return
      begrenzen('bewerbung-antwort'+b.id,15)
      await db.query('INSERT INTO mitte.bewerbungsverlauf(bewerbung,aktion,notiz,referenz) VALUES($1,$2,$3,$4)',
        [b.id,absender?'mailantwort':'webantwort',text,referenz])
      if (b.zustand==='rueckfrage') await db.query("UPDATE mitte.bewerbung SET zustand='pruefung' WHERE id=$1",[b.id])
      return b.id
    })
    if (id) await informieren(id,'Antwort auf eine Bewerbung').catch(()=>console.warn('Antwort ohne Hinweis gespeichert.'))
  }
  async function empfangen(f) {
    pruefe(direkt && typeof f?.daten==='string' && /^[a-f0-9]{64}$/.test(f.signatur),403)
    const erwartet=createHmac('sha256',geheimnis).update(f.daten).digest()
    pruefe(timingSafeEqual(erwartet,Buffer.from(f.signatur,'hex')),403)
    const m=JSON.parse(f.daten)
    pruefe(Number.isSafeInteger(m.zeit) && Math.abs(Date.now()-m.zeit)<300000,403)
    await antworten(m.token,m.text,z.string().min(1).max(256).parse(m.id),adresse.parse(m.von))
  }
  return {direkt,weg,senden,codeSenden,bestaetigen,freigabe,einreichen,empfangen,
    antwort:f=>antworten(f.token,f.text,z.uuid().parse(f.id))}
}
