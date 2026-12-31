import { z } from 'zod'
import { sitzungPruefen, transaktion } from './daten.mjs'
import { pruefe } from './regeln.mjs'
import { vorschlag } from '../mcp/bewerbungen.mjs'
import { adresse } from './zugang.mjs'

// Die einzige Stelle, die festlegt, wer Bewerbungen sehen und bearbeiten darf.
function berechtigt(profil) { pruefe(profil.verwaltung,403) }

const id=z.number().int().positive().max(2147483647)
const mehrzeilig=grenze=>z.string().trim().max(grenze)
const notiz=mehrzeilig(5000)
const stand=z.number().int().positive()
// Das iPhone kann nur den geprüften Stand freigeben. Versand und interne
// Entscheidung bleiben getrennt. Es gibt keinen mobilen Wiederholungsversand.
const freigabe=z.discriminatedUnion('aktion',[
  z.strictObject({aktion:z.enum(['pruefung','oeffnen']),id,stand}),
  z.strictObject({aktion:z.literal('zusage'),id,stand,notiz:notiz.default('')}),
  z.strictObject({aktion:z.literal('einladung'),id,stand,mail:adresse})
])
const heute=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'})
const befehl=z.discriminatedUnion('aktion',[
  z.strictObject({aktion:z.literal('eingang'),name:z.string().trim().min(1).max(100),mail:adresse,
    inhalt:mehrzeilig(20000).min(1),eingang:z.iso.date().refine(tag=>tag<=heute())}),
  z.strictObject({aktion:z.enum(['rueckfrage','antwort']),id,notiz:notiz.min(1)}),
  z.strictObject({aktion:z.enum(['zusage','absage']),id,notiz:notiz.default('')}),
  z.strictObject({aktion:z.enum(['pruefung','oeffnen','einladung','loeschen']),id})
])
// Jeder Wechsel ist eine Handlung der Verwaltung. Kriterien kennt der Dienst nicht.
const wechsel={
  pruefung:{von:['eingegangen'],nach:'pruefung'},
  rueckfrage:{von:['pruefung'],nach:'rueckfrage'},
  antwort:{von:['rueckfrage'],nach:'pruefung'},
  zusage:{von:['pruefung','rueckfrage'],nach:'zugesagt'},
  absage:{von:['pruefung','rueckfrage'],nach:'abgesagt'},
  oeffnen:{von:['zugesagt','abgesagt'],nach:'pruefung'}
}

// Als Text, sonst verschiebt die Zeitzone das Eingangsdatum um einen Tag.
const felder=`b.id,b.name,b.mail,b.eingang::text AS eingang,b.zustand,
  b.konto IS NOT NULL AS eingeladen,k.uid IS NOT NULL AS beigetreten`

export function bewerbungen(pool,einladen,post) {
  const festhalten=(db,profil,bewerbung,aktion,notiz='')=>db.query(
    'INSERT INTO mitte.bewerbungsverlauf(bewerbung,konto,aktion,notiz) VALUES($1,$2,$3,$4)',[bewerbung,profil.id,aktion,notiz])

  async function liste(profil,db=pool) {
    berechtigt(profil)
    return (await db.query(`SELECT ${felder} FROM mitte.bewerbung b LEFT JOIN mitte.konto k ON k.id=b.konto
      ORDER BY b.eingang DESC,b.id DESC`)).rows
  }
  async function mitVerlauf(db,profil,wert) {
    berechtigt(profil)
    const nummer=id.parse(Number(wert))
    const {rows:[bewerbung]}=await db.query(`SELECT ${felder},b.inhalt,b.profil,
      to_regclass('mitte.bewerbungsentwurf') IS NOT NULL AS entwuerfe FROM mitte.bewerbung b
      LEFT JOIN mitte.konto k ON k.id=b.konto WHERE b.id=$1`,[nummer])
    pruefe(bewerbung,404)
    const {rows}=await db.query(`SELECT v.zeit,v.aktion,v.notiz,k.name AS person FROM mitte.bewerbungsverlauf v
      LEFT JOIN mitte.konto k ON k.id=v.konto WHERE v.bewerbung=$1 ORDER BY v.id`,[nummer])
    return {...bewerbung,verlauf:rows.map(v=>({...v,person:v.person??bewerbung.name}))}
  }

  async function einzeln(profil,wert) {
    const {entwuerfe,...bewerbung}=await mitVerlauf(pool,profil,wert)
    const ergebnis={...bewerbung,direkt:post.direkt}
    // Vor der separaten Freigabe der Migration bleibt die manuelle Bearbeitung verfügbar.
    if (!entwuerfe) return ergebnis
    const {rows:[entwurf]}=await pool.query(`SELECT e.id,e.art,e.nachricht,e.app,e.bis FROM mitte.bewerbungsentwurf e
      LEFT JOIN mitte.sitzung s ON s.kennung=e.sitzung LEFT JOIN mitte.mcp_verbindung v ON v.id=e.freigabe
      WHERE e.bewerbung=$1 AND e.konto=$2 AND e.stand=$3 AND e.mail=$4 AND e.bis>now()
      AND (e.sitzung IS NULL OR (s.konto=e.konto AND s.bis>now()))
      AND (e.freigabe IS NULL OR (v.konto=e.konto AND v.generation=$5 AND v.gueltig>now() AND v.bis>now()
        AND v.rechte @> ARRAY['mitte.bewerbungen','mitte.schreiben']))`,
      [bewerbung.id,profil.id,bewerbung.verlauf.length,bewerbung.mail,profil.generation])
    return {...ergebnis,entwurf}
  }

  async function mcp(p,nummer,daten,lokal) {
    berechtigt(p)
    const web=!!p.freigabe
    pruefe(web?p.rechte.includes('mitte.bewerbungen'):!!lokal,403)
    const app=web?new URL(p.ziel).host:'Lokal · '+z.string().trim().min(1).max(80).regex(/^[^\p{C}]+$/u).parse(lokal)
    return transaktion(pool,async db=>{
      await sitzungPruefen(db,p)
      const protokoll=(aktion,ziel)=>db.query('INSERT INTO mitte.protokoll(konto,aktion,ziel) VALUES($1,$2,$3)',
        [p.id,aktion,JSON.stringify({app,freigabe:p.freigabe,...ziel})])
      if (daten===undefined) {
        if (!nummer) {
          await protokoll('bewerbung-mcp-lesen',{})
          return (await liste(p,db)).map(({id,name,eingang,zustand})=>({id,name,eingang,zustand}))
        }
        // Nur diese Angaben gehen an die App. Entwurf, Bestätigungskennung und Foto bleiben lokal.
        const {id,name,mail,eingang,zustand,inhalt,verlauf}=await mitVerlauf(db,p,nummer)
        await protokoll('bewerbung-mcp-lesen',{id})
        return {id,name,mail,eingang,zustand,inhalt,verlauf,stand:verlauf.length}
      }
      pruefe(!web || p.rechte.includes('mitte.schreiben'),403)
      const f=vorschlag.parse(daten)
      const {rows:[b]}=await db.query('SELECT mail,zustand FROM mitte.bewerbung WHERE id=$1 FOR UPDATE',[f.id])
      pruefe(b,404)
      pruefe(['pruefung','rueckfrage'].includes(b.zustand),409)
      const {rows:[stand]}=await db.query('SELECT count(*)::int AS zahl FROM mitte.bewerbungsverlauf WHERE bewerbung=$1',[f.id])
      pruefe(stand.zahl===f.stand,409)
      await db.query('DELETE FROM mitte.bewerbungsentwurf WHERE bis<=now() OR (bewerbung=$1 AND konto=$2)',[f.id,p.id])
      const {rows:[e]}=await db.query(`INSERT INTO mitte.bewerbungsentwurf(bewerbung,konto,sitzung,freigabe,app,stand,mail,art,nachricht)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id,bis`,[f.id,p.id,p.kennung,p.freigabe,app,f.stand,b.mail,f.art,f.nachricht])
      await protokoll('bewerbung-mcp-entwurf',{id:f.id,art:f.art,entwurf:e.id})
      return {id:f.id,art:f.art,bis:e.bis}
    })
  }

  async function bestaetigen(db,p,f) {
    const {rows:[e]}=await db.query(`DELETE FROM mitte.bewerbungsentwurf WHERE id=$1 AND konto=$2 AND bewerbung=$3
      AND bis>clock_timestamp() RETURNING *`,[f.entwurf,p.id,f.id])
    pruefe(e,409)
    if (f.aktion==='verwerfen') return
    try {
      await sitzungPruefen(db,{...p,kennung:e.sitzung,freigabe:e.freigabe,rechte:['mitte.bewerbungen','mitte.schreiben']})
    } catch (fehler) {
      // Nur die Sitzung der App kann hier abgelaufen sein. Die Browseranmeldung bleibt gültig.
      if (fehler.status===401) pruefe(false,409)
      throw fehler
    }
    return e
  }

  async function mobilLesen(profil,nummer) {
    berechtigt(profil)
    return transaktion(pool,async db=>{
      await sitzungPruefen(db,profil)
      if (nummer==='anzahl') {
        const {rows:[wert]}=await db.query("SELECT count(*)::int AS offen FROM mitte.bewerbung WHERE zustand NOT IN ('zugesagt','abgesagt')")
        return wert
      }
      if (nummer===null) {
        const zeilen=await liste(profil,db)
        const entschieden=b=>Number(['zugesagt','abgesagt'].includes(b.zustand))
        return zeilen.sort((a,b)=>entschieden(a)-entschieden(b))
          .map(({id,name,eingang,zustand,eingeladen,beigetreten})=>({id,name,eingang,zustand,eingeladen,beigetreten}))
      }
      // Inhalt, Zustand und Verlauf müssen dieselbe Version beschreiben.
      const nr=id.parse(Number(nummer))
      await db.query('SELECT id FROM mitte.bewerbung WHERE id=$1 FOR SHARE',[nr])
      const {id:kennung,name,mail,eingang,zustand,eingeladen,beigetreten,inhalt,verlauf}=await mitVerlauf(db,profil,nr)
      return {id:kennung,name,mail,eingang,zustand,eingeladen,beigetreten,inhalt,stand:verlauf.length,
        verlauf:verlauf.map(v=>({...v,zeit:v.zeit.getTime()}))}
    })
  }

  async function mobilSchreiben(profil,wert) {
    berechtigt(profil)
    const {stand,mail,...b}=freigabe.parse(wert)
    return ausfuehren(profil,b,{stand,mail})
  }

  // Erst unter der Schreibsperre vergleichen. Auch ein erneutes Öffnen oder
  // eine weitere Antwort mit unverändertem Zustand macht den Auftrag ungültig.
  async function standPruefen(db,nummer,erwartet) {
    const {rows:[aktuell]}=await db.query('SELECT count(*)::int AS stand FROM mitte.bewerbungsverlauf WHERE bewerbung=$1',[nummer])
    pruefe(aktuell.stand===erwartet.stand,409)
  }

  async function einladungSenden(profil,nummer,erwartet) {
    const {rows:[bewerbung]}=await pool.query('SELECT mail,zustand FROM mitte.bewerbung WHERE id=$1',[nummer])
    pruefe(bewerbung,404)
    pruefe(bewerbung.zustand==='zugesagt',409)
    if (erwartet) pruefe(bewerbung.mail===erwartet.mail,409)
    // Einladung und Verlauf gelten gemeinsam. Scheitert der Versand, bleibt beides aus.
    await einladen(profil,bewerbung.mail,async (db,konto)=>{
      if (erwartet) {
        const alt=await db.query('SELECT id FROM mitte.bewerbung WHERE id=$1 AND mail=$2 AND konto IS NULL FOR UPDATE',[nummer,erwartet.mail])
        pruefe(alt.rowCount,409)
        await standPruefen(db,nummer,erwartet)
      }
      const r=await db.query("UPDATE mitte.bewerbung SET konto=$2 WHERE id=$1 AND zustand='zugesagt'",[nummer,konto])
      pruefe(r.rowCount,409)
      await festhalten(db,profil,nummer,'einladung')
      if (post.direkt) return post.weg(db,nummer)
    })
  }

  async function ausfuehren(profil,wert,erwartet) {
    berechtigt(profil)
    if (['bestaetigen','verwerfen'].includes(wert?.aktion)) {
      const f=z.strictObject({aktion:z.enum(['bestaetigen','verwerfen']),id,entwurf:z.uuid()}).parse(wert)
      return post.entwurf(profil,f,db=>bestaetigen(db,profil,f))
    }
    if (wert?.aktion==='senden') return post.senden(profil,wert)
    const b=befehl.parse(wert)
    if (b.aktion==='einladung') {
      await einladungSenden(profil,b.id,erwartet)
      return {id:b.id}
    }
    return transaktion(pool,async db=>{
      await sitzungPruefen(db,profil)
      if (b.aktion==='eingang') {
        const {rows:[neu]}=await db.query(`INSERT INTO mitte.bewerbung(name,mail,inhalt,eingang) VALUES($1,$2,$3,$4)
          RETURNING id`,[b.name,b.mail,b.inhalt,b.eingang])
        await festhalten(db,profil,neu.id,'eingang')
        return neu
      }
      if (b.aktion==='loeschen') {
        pruefe((await db.query('DELETE FROM mitte.bewerbung WHERE id=$1',[b.id])).rowCount,404)
        // Nur die Nummer bleibt als Nachweis, keine Angaben zur Person.
        await db.query("INSERT INTO mitte.protokoll(konto,aktion,ziel) VALUES($1,'bewerbung-loeschen',$2)",[profil.id,String(b.id)])
        return {id:b.id}
      }
      const {rows:[alt]}=await db.query('SELECT zustand,konto FROM mitte.bewerbung WHERE id=$1 FOR UPDATE',[b.id])
      pruefe(alt,404)
      if (erwartet) {
        pruefe(b.aktion!=='oeffnen' || alt.zustand==='zugesagt',409)
        await standPruefen(db,b.id,erwartet)
      }
      const {von,nach}=wechsel[b.aktion]
      // Nach dem Versand der Einladung steht die Entscheidung fest.
      pruefe(von.includes(alt.zustand) && !alt.konto,409)
      await db.query('UPDATE mitte.bewerbung SET zustand=$2 WHERE id=$1',[b.id,nach])
      await festhalten(db,profil,b.id,b.aktion,b.notiz)
      return {id:b.id}
    })
  }
  return {liste,einzeln,ausfuehren,mcp,mobilLesen,mobilSchreiben}
}
