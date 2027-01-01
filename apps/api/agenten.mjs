import { z } from 'zod'
import { setTimeout as warten } from 'node:timers/promises'
import auftragswunsch from '../web/auftragswunsch.js'
import { boatZugang } from './boat-zugang.mjs'
import { inBoat, laufzeit, loeschungPruefen } from './boat.mjs'
import { vorschauzeit } from './boat-vorschau.mjs'

const aufgabenId=z.union([z.uuid(),z.string().regex(/^a\d+$/)])
export const auftragsfeld=z.strictObject({kennung:z.uuid(),aufgabe:aufgabenId,agent:z.enum(['pi','claude','codex']),
  // Eine Kennung setzt genau dieses Ergebnis fort, null beginnt neu. Ohne Angabe gilt das letzte Ergebnis.
  vorgaenger:z.uuid().nullable().optional()})
const nutzbar=a=>a.stand==='pruefen' && !!a.antwort
export class Auftragsfehler extends Error {}
const textFehlt='Schreibe @mitte an den Anfang deiner Aufgabe oder eines neuen Kommentars.'
const verbinden='Verbinde zuerst dein persönliches Boat-Konto und sende den Auftrag erneut.'
const unterbrochen={stand:'fehler',hinweis:'Die Verbindung zur VM wurde unterbrochen. Prüfe den Stand in Boat.',loeschung:'ungewiss'}

export function lokaleAuftraege(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS agentenauftrag (
    kennung TEXT PRIMARY KEY, konto INTEGER NOT NULL REFERENCES zugang(id) ON DELETE CASCADE,
    aufgabe TEXT NOT NULL, aktiv INTEGER NOT NULL, zeit INTEGER NOT NULL, daten TEXT NOT NULL
  );
  CREATE UNIQUE INDEX IF NOT EXISTS agentenauftrag_laeuft ON agentenauftrag(konto,aufgabe) WHERE aktiv=1;`)
  return {
    anlegen(db,konto,a) {
      db.prepare('UPDATE agentenauftrag SET aktiv=0 WHERE konto=? AND aktiv=1 AND zeit<?').run(konto,veraltet())
      const ergebnis=db.prepare('INSERT OR IGNORE INTO agentenauftrag VALUES (?,?,?,1,?,?)')
        .run(a.kennung,konto,a.aufgabe,a.zeit,JSON.stringify(a))
      if (!ergebnis.changes) throw new Auftragsfehler('Dieser Auftrag ist bereits gespeichert oder für die Aufgabe läuft noch ein Agent.')
    },
    erlaubt(konto,a) {
      return !!db.prepare('SELECT 1 FROM agentenauftrag WHERE konto=? AND kennung=? AND aktiv=?').get(konto,a.kennung,Number(a.aktiv))
    },
    aktualisieren(konto,a) {
      db.prepare('UPDATE agentenauftrag SET aktiv=?,daten=? WHERE konto=? AND kennung=?')
        .run(Number(a.aktiv),JSON.stringify(a),konto,a.kennung)
    },
    holen(konto,aufgabe,kennung) {
      return db.prepare(`SELECT CASE WHEN ? IS NULL THEN json_remove(daten,'$.patch','$.medien') ELSE daten END AS daten
        FROM agentenauftrag WHERE konto=? AND aufgabe=?
        AND (? IS NULL OR kennung=?) ORDER BY zeit DESC LIMIT 20`)
        .all(kennung,konto,aufgabe,kennung,kennung).map(r=>JSON.parse(r.daten))
    }
  }
}

export const veraltet=()=>Date.now()-(laufzeit+120)*1000

export function agentendienst(ablage,optionen={}) {
  const zugang=boatZugang(optionen)
  const laeufe=new Map()
  let schliesst=false
  function vorbereiten(db,profil,feld,alt,neu,pruefen) {
    if (profil.freigabe && !['mitte.schreiben','mitte.agenten'].every(recht=>profil.rechte.includes(recht))) {
      throw new Auftragsfehler('Diese KI-App hat keine Freigabe für Agentenaufträge.')
    }
    const eingabe=auftragsfeld.safeParse(feld)
    if (!eingabe.success) throw new Auftragsfehler(textFehlt)
    const {kennung,aufgabe,agent,vorgaenger}=eingabe.data
    const a=neu.aufgaben.find(a=>a.id===aufgabe),vorher=alt?.aufgaben.find(a=>a.id===aufgabe)
    if (!a || typeof a.titel!=='string' || typeof (a.inhalt??'')!=='string' || !Array.isArray(a.kommentare)) throw new Auftragsfehler(textFehlt)
    const nr=a.kommentare.length,anzahl=vorher?.kommentare.length||0
    const kommentar=nr===anzahl+1 && vorher && a.kommentare.at(-1)
    const wunsch=kommentar && !kommentar.geloescht && kommentar.person===profil.name && a.titel===vorher.titel && a.inhalt===vorher.inhalt
      ?auftragswunsch.anrede(kommentar.inhalt)
      :nr===anzahl && (vorher || a.erstelltVon===profil.name) && auftragswunsch.aufgabe(a,vorher)
    if (!wunsch || (wunsch.agent && wunsch.agent!==agent)) throw new Auftragsfehler(textFehlt)
    // Titel und Beschreibung beschreiben eine Aufgabe neu. Nur Kommentare setzen ein Ergebnis fort.
    if (!kommentar && vorgaenger) throw new Auftragsfehler(textFehlt)
    const v=zugang.finden(profil)
    if (!v || schliesst) throw new Auftragsfehler(verbinden)
    const eintrag={kennung,aufgabe,agent,nr:kommentar?nr:0,zeit:Date.now(),aktiv:true,stand:'wartet'}
    const auftrag={kennung,agent,titel:a.titel,inhalt:a.inhalt??'',anweisung:kommentar?wunsch.anweisung:''}
    const gespeichert=ablage.anlegen(db,profil.id,eintrag)
    const kommentare=a.kommentare.slice(0,anzahl)
    return {gespeichert,eintrag,auftrag,v,profil,pruefen,folge:kommentar && vorgaenger!==null && {vorgaenger,kommentare}}
  }

  // Gelesen werden nur eigene, weiterhin sichtbare Ergebnisse derselben Aufgabe.
  async function vorgeschichte(konto,eintrag,{vorgaenger,kommentare}) {
    const fruehere=(await ablage.holen(konto,eintrag.aufgabe,null)).filter(a=>a.kennung!==eintrag.kennung)
    const letzter=fruehere.find(a=>nutzbar(a) && (!vorgaenger || a.kennung===vorgaenger))
    if (!letzter) {
      if (vorgaenger) throw new Auftragsfehler('Das letzte Ergebnis ist nicht mehr verfügbar. Lade die Aufgabe neu und sende den Auftrag erneut. Es wurde keine VM gestartet.')
      return
    }
    const [{patch,basis,antwort}]=await ablage.holen(konto,eintrag.aufgabe,letzter.kennung)
    const anweisungen=[]
    for (let a=letzter;a;a=fruehere.find(b=>b.kennung===a.vorgaenger && b.zeit<a.zeit)) {
      const text=auftragswunsch.anrede(kommentare[a.nr-1]?.inhalt)?.anweisung
      if (text) anweisungen.unshift(text)
    }
    eintrag.vorgaenger=letzter.kennung
    return {patch,basis,antwort,anweisungen}
  }

  // Erst nach dem Commit darf eine kostenpflichtige Außenwirkung entstehen.
  function starten({eintrag,auftrag,v,profil,pruefen,folge}) {
    const {kennung}=eintrag,konto=profil.id
    const abbruch=new AbortController()
    const signal=AbortSignal.any([abbruch.signal,AbortSignal.timeout(laufzeit*1000)])
    async function melden(stand,mehr={}) {
      Object.assign(eintrag,mehr,{stand})
      await ablage.aktualisieren(konto,eintrag)
    }
    const lauf={konto,abbruch,aufgabe:eintrag.aufgabe}
    // Je Person und Aufgabe bleibt nur die neueste Vorschau offen.
    for (const alt of laeufe.values()) if (alt.live && alt.konto===konto && alt.aufgabe===eintrag.aufgabe) alt.abbruch.abort()
    laeufe.set(kennung,lauf)
    const erlaubt=async()=>{
      if (!zugang.gueltig(profil,v) || !await ablage.erlaubt(konto,eintrag)) throw new Error()
      await pruefen()
    }
    async function halten(ergebnis,{link,kontingentende}) {
      // Die Freigabe muss für das anschließende Löschen noch gültig sein.
      const bis=Math.min(Date.now()+vorschauzeit*1000,kontingentende-60000,(v.bis??Infinity)-120000)
      try {
        if (bis>Date.now()+60000) lauf.live={link,bis}
        await melden(ergebnis.stand,{...ergebnis,aktiv:false,live:lauf.live && {bis}})
        while (lauf.live && Date.now()<bis) {
          await warten(Math.min(30000,bis-Date.now()),undefined,{signal:abbruch.signal})
          await erlaubt()
        }
      } finally { delete lauf.live }
    }
    if (schliesst) abbruch.abort()
    const beginnen=vorher=>inBoat({auftrag:{...auftrag,vorher},token:v.token,signal,melden,halten,abrufen:optionen.abrufen,pause:optionen.pause,
      pruefen:async()=>{
        try { await erlaubt() } catch { abbruch.abort(); signal.throwIfAborted() }
      }
    })
    lauf.fertig=(folge?vorgeschichte(konto,eintrag,folge):Promise.resolve()).then(beginnen,fehler=>({stand:'fehler',
      hinweis:fehler instanceof Auftragsfehler?fehler.message:'Das letzte Ergebnis ließ sich nicht laden. Es wurde keine VM gestartet.'
    })).then(ergebnis=>melden(ergebnis.stand,{...ergebnis,aktiv:false,live:undefined}))
      .catch(()=>console.warn('Das Agentenergebnis konnte nicht gespeichert werden.'))
      .finally(()=>laeufe.delete(kennung))
    return {kennung,agent:eintrag.agent,stand:eintrag.stand}
  }

  async function lesen(profil,aufgabe,kennung=null) {
    if (profil.freigabe && !['mitte.schreiben','mitte.agenten'].every(r=>profil.rechte.includes(r))) throw Object.assign(new Error(),{status:403})
    if (!aufgabenId.safeParse(aufgabe).success || kennung!==null && !z.uuid().safeParse(kennung).success) throw Object.assign(new Error(),{status:400})
    const auftraege=await ablage.holen(profil.id,aufgabe,kennung)
    return auftraege.map(a=>{
      if (a.aktiv && a.zeit<veraltet()) Object.assign(a,unterbrochen,{aktiv:false})
      if (a.live) {
        // Der Link gilt wie ein Passwort. Er steht nur im Arbeitsspeicher und geht nicht an KI-Apps.
        const live=laeufe.get(a.kennung)?.live
        if (live && !profil.freigabe) a.live={...live}
        else if (!live) {
          delete a.live
          // Während des Löschens läuft der Auftrag noch. Nach einem Neustart fehlt der Beleg.
          if (!laeufe.has(a.kennung)) a.loeschung??='ungewiss'
        }
      }
      return a
    })
  }
  function trennen(profil) {
    return zugang.trennen(profil,async()=>{
      const aktiv=[]
      for (const lauf of laeufe.values()) if (lauf.konto===profil.id) {
        lauf.abbruch.abort()
        aktiv.push(lauf.fertig)
      }
      await Promise.allSettled(aktiv)
    })
  }
  async function anfrage({profil,req,url,pruefen,json,html,senden}) {
    const teil=url.pathname.slice('/api/agenten'.length)
    const p=url.searchParams
    if (req.method==='GET' && teil==='/rueckkehr') {
      const ok=await zugang.verbinden(profil,url,pruefen).catch(()=>false)
      return html('<!doctype html><html lang="de"><meta charset="utf-8"><title>MITTE OS</title><p>'+
        (ok?'Boat ist verbunden. Du kannst diesen Tab schließen und die Aufgabe in MITTE OS absenden.':
          'Boat ist nicht verbunden. Gehe zurück zur Aufgabe und prüfe deine Freigabe.')+'</p></html>')
    }
    if (req.headers['x-mitte-profil']!==String(profil.id)) return senden(401)
    await pruefen()
    if (req.method==='GET' && !teil) {
      const auftraege=p.has('aufgabe')?await lesen(profil,p.get('aufgabe'),p.get('kennung')):[]
      const stand=zugang.stand(profil)
      const anmeldung=stand.verbunden?undefined:zugang.anmelden(profil,url.origin)
      return json({...stand,anmeldung,auftraege})
    }
    if (req.method==='POST' && teil==='/trennen') return json({widerrufen:await trennen(profil)})
    if (req.method==='POST' && teil==='/loeschung') {
      const v=zugang.finden(profil)
      if (!v) return senden(409)
      if (!p.has('kennung')) return senden(400)
      const [a]=await lesen(profil,p.get('aufgabe'),p.get('kennung'))
      if (!a || a.aktiv || a.loeschung!=='ausstehend') return senden(404)
      // Nur den eigenen Beleg nachsehen, keine zweite Löschung auslösen.
      const geloescht=await loeschungPruefen(v.token,a.vm,a.loeschvorgang,optionen.abrufen).catch(()=>false)
      await pruefen()
      if (geloescht) await ablage.aktualisieren(profil.id,{...a,loeschung:'geloescht'})
      return json({geloescht})
    }
    if (req.method==='POST' && teil==='/abbrechen') {
      const lauf=laeufe.get(p.get('kennung'))
      if (!lauf || lauf.konto!==profil.id) return senden(404)
      lauf.abbruch.abort()
      return json({abgebrochen:true})
    }
    return senden(404)
  }
  async function schliessen() {
    schliesst=true
    for (const a of laeufe.values()) a.abbruch.abort()
    await Promise.allSettled([...laeufe.values()].map(a=>a.fertig))
  }
  return {anfrage,vorbereiten,starten,lesen,trennen,schliessen}
}
