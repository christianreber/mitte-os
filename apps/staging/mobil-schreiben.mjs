import {createHash,randomUUID} from 'node:crypto'
import {z} from 'zod'
import {medienart} from '../api/medien.mjs'
import {umfrage} from '../api/umfragen.mjs'
import lesestand from '../web/lesestand.js'
import {laden,persoenlichSpeichern,speichern} from './daten.mjs'
import {paket,pruefe} from './regeln.mjs'

const fassung=z.number().int().positive().max(2147483646)
const inhalt=z.string().max(100000)
const titel=z.string().trim().min(1).max(160)
const fragebogen=umfrage.omit({titel:true,zentral:true}).extend({frist:umfrage.shape.frist.default(null)})
const anhang=fragebogen.extend({titel}).optional()
const bezug=z.union([z.uuid(),z.literal('')]).optional()
const bilder=paket.shape.bilder.optional()
const status=z.enum(['offen','arbeit','fertig','abgelehnt'])
const felder={titel,inhalt:inhalt.optional(),person:z.string().max(48).optional(),projekt:bezug,release:bezug,
  prioritaet:z.enum(['hoch','normal','niedrig']).optional(),status:status.optional(),bilder,umfrage:anhang}
const befehle={
  tasks:{
    neu:z.strictObject(felder),
    aendern:z.strictObject({...felder,titel:titel.optional(),fassung}),
    status:z.strictObject({fassung,status}),
    comments:z.strictObject({fassung,inhalt,bilder,umfrage:anhang})
  },
  discussions:{
    neu:z.strictObject({titel,inhalt,projekt:bezug,bilder,umfrage:fragebogen.optional()}),
    replies:z.strictObject({fassung,inhalt,bilder,umfrage:anhang,antwortAuf:z.number().int().positive().optional()}),
    vote:z.strictObject({fassung,nummer:z.number().int().nonnegative(),stimme:z.number().int().min(-1).max(1)}),
    preferences:z.union([
      z.strictObject({art:z.enum(['gemerkt','abos']),aktiv:z.boolean()}),
      z.strictObject({art:z.literal('gelesen'),anzahl:z.number().int().nonnegative()})
    ])
  },
  messages:{
    neu:z.strictObject({an:z.array(z.string().min(1).max(48)).min(1).max(500),inhalt,bilder,umfrage:anhang}),
    read:z.strictObject({fassung})
  }
}
const bereiche={tasks:'aufgaben',discussions:'fragen',messages:'nachrichten'}

// Nur streng geprüfte Befehle vergleichen. Die Reihenfolge von JSON-Schlüsseln ist unerheblich.
function vorgang(pool,konto,schluessel,pfad,method,befehl) {
  z.uuid().parse(schluessel)
  const anfrage=createHash('sha256').update(JSON.stringify([method,pfad,befehl])).digest('hex')
  async function suchen(db) {
    const {rows:[alt]}=await db.query('SELECT id,fassung,anfrage FROM mitte.mobil_vorgang WHERE konto=$1 AND schluessel=$2',
      [konto,schluessel])
    if (alt) {
      pruefe(alt.anfrage===anfrage,409)
      return {id:alt.id,fassung:alt.fassung}
    }
  }
  async function bestaetigen(db,{id,fassung}) {
    await db.query("DELETE FROM mitte.mobil_vorgang WHERE angelegt < now() - interval '7 days'")
    const r=await db.query(`INSERT INTO mitte.mobil_vorgang(konto,schluessel,anfrage,id,fassung)
      VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,[konto,schluessel,anfrage,id,fassung])
    // Die andere Verbindung hat erst nach der ersten Abfrage bestätigt.
    // Zurückrollen entfernt auch etwaige doppelt hochgeladene Anhänge.
    if (!r.rowCount) throw new Wiederholung(await suchen(db))
  }
  return {suchen:()=>suchen(pool),bestaetigen}
}

class Wiederholung extends Error {
  constructor(antwort) {
    super('Bereits gespeichert')
    this.antwort=antwort
  }
}

function eintrag(bereich,id,alt,aktion,daten,ich) {
  const zeit=Date.now()
  if (bereich==='aufgaben') {
    if (aktion==='comments') return {...alt,kommentare:[...alt.kommentare,{...daten,zeit,person:ich}]}
    const neu={...(alt??{id,nummer:1,inhalt:'',erstelltVon:ich,person:'',projekt:'',prioritaet:'normal',status:'offen',kommentare:[]}),...daten}
    if (alt?.release && neu.projekt!==alt.projekt && daten.release===undefined) neu.release=''
    return {...neu,fertig:neu.status==='fertig'}
  }
  if (bereich==='nachrichten') {
    if (alt) return {...alt,gelesen:[ich]}
    const {an,...inhalt}=daten
    return {id,zeit,von:ich,an:an.length===1?an[0]:an,...inhalt,gelesen:[]}
  }
  if (!alt) {
    const {inhalt,...rest}=daten
    return {id,grund:inhalt,zeit,entwurf:'',projekt:'',person:ich,verlauf:[],beitraege:[],...rest}
  }
  if (aktion==='replies') {
    const antwort={...daten,person:ich,zeit,anzahl:0,zustimmung:[]}
    return {...alt,zeit,beitraege:[...alt.beitraege,antwort]}
  }
  const ziel=daten.nummer===0?alt:alt.beitraege[daten.nummer-1]
  pruefe(ziel && !ziel.geloescht,404)
  for (const [feld,stimme] of [['zustimmung',1],['ablehnung',-1]]) {
    ziel[feld]=(ziel[feld]??[]).filter(n=>n!==ich)
    if (daten.stimme===stimme) ziel[feld].push(ich)
  }
  return alt
}

function gruppenstand({profil,daten},nachricht) {
  pruefe(nachricht.von!==profil.name,403)
  const raeume=lesestand.gespraeche(profil,daten.nachrichten,daten.konten.map(k=>k.name))
  const gruppe=raeume.find(g=>g.verlauf.includes(nachricht))
  pruefe(gruppe,404)
  const bis=gruppe.verlauf.indexOf(nachricht)+1
  const gelesen=gruppe.verlauf.slice(0,bis)
  if (!gruppe.start) return {art:'gruppe',start:gruppe.gaststart,anzahl:gelesen.filter(m=>m.bot==='gast').length}
  const anzahl=gelesen.filter(m=>m.von!==profil.name).length
  return {art:'gruppe',start:gruppe.start,anzahl}
}

export async function aendern({pool,live,profil,versand,speicher,senden,konto,headers,pfad,method},route,id,teil,inhalt) {
  const aktion=teil??(id?'aendern':'neu')
  pruefe(Object.hasOwn(befehle[route],aktion) && (!teil || !['aendern','neu'].includes(teil)),404)
  const schema=befehle[route][aktion]
  pruefe(method===(['neu','comments','replies'].includes(aktion)?'POST':'PUT'),405)
  const befehl=schema.parse(inhalt)
  const empfang=vorgang(pool,profil.id,headers['idempotency-key'],pfad,method,befehl)
  const vorhanden=await empfang.suchen()
  if (vorhanden) return vorhanden

  const bereich=bereiche[route]
  const {fassung=0,bilder=[],...daten}=befehl
  // Für Gruppen zählt der Eingang bis zur gelesenen Nachricht. Sonst genügt der einzelne Eintrag.
  const auswahl={bereiche:[bereich],id:aktion==='read'?undefined:id}
  const stand=id?await laden(pool,profil,null,versand,false,live,auswahl):null
  const alt=stand?.daten[bereich].find(e=>e.id===id)
  pruefe(!id || alt,404)
  const persoenlich=aktion==='preferences' || (aktion==='read' && Array.isArray(alt.an))
  const vorher=stand?.fassungen[bereich+'/'+id]??0
  const antwort={id:id??randomUUID(),fassung:persoenlich?vorher:fassung+1}
  async function vorAenderung(db) {
    await empfang.bestaetigen(db,antwort)
    // Auch eine im Voraus geratene Fassung darf keinen älteren Stand zurückschreiben.
    if (aktion!=='preferences') pruefe(fassung===vorher,409)
  }
  try {
    if (persoenlich) {
      const wunsch=aktion==='preferences'?{...daten,id}:gruppenstand(stand,alt)
      await persoenlichSpeichern(pool,profil,wunsch,vorAenderung)
    } else {
      if (bilder.some(b=>['pdf','video','md'].includes(medienart(b.format)))) konto.begrenzen('dateipruefung:'+profil.id,60)
      const wert=eintrag(bereich,antwort.id,alt,aktion,daten,profil.name)
      await speichern(pool,profil,{aenderungen:[{bereich,wert,fassung}],bilder},speicher,versand,vorAenderung)
      void senden?.()
    }
    return antwort
  } catch (fehler) {
    if (fehler instanceof Wiederholung && fehler.antwort) return fehler.antwort
    throw fehler
  }
}
