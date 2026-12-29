import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { lokaleTermine, kalender, terminVorschau } from './termine.mjs'
import { anrufe, anrufpfad } from './anrufe.mjs'
import { chat, chatpfad } from './chat.mjs'
import { konferenzZugang, konferenzKopf, raumseite, einlass, wartebereich } from './konferenz.mjs'
import { auswerten, lokaleUmfragen, umfrageOrt } from './umfragen.mjs'
import { appDownloads } from './app-download.mjs'
import nachrichtenregeln from '../web/lesestand.js'
import { beteiligt, empfaenger, lokaleNachrichten, verpassterAnruf } from './nachrichten.mjs'
import { anpassen, persoenlicherBefehl } from './persoenlich.mjs'
import { projektstatusGueltig } from './projektstatus.mjs'
import { releaseplanungPruefen } from './releaseplanung.mjs'
import { aufgabenstatusGueltig } from './aufgabenstatus.mjs'
import { zustimmungenGueltig } from './zustimmung.mjs'
import { lokaleKommentareGueltig } from './kommentare.mjs'
import { einladung } from './einladung.mjs'
import { oeffentlicheUpdates } from '../web/neuerungen.js'
import { sicherheitskopf, mailvorschau, videoseite } from './sicherheitskopf.mjs'
import { profilAenderung, profilFormular, profilPasst } from './profil.mjs'
import { kontaktErgaenzen } from './kontakt.mjs'
import { anwesenheit } from './anwesenheit.mjs'
import { formatPasst, medienart, mediumSenden } from './medien.mjs'
import { createServer } from 'node:http'
import { ZodError } from 'zod'
import { DatabaseSync } from 'node:sqlite'
import { kontodienst } from './konten.mjs'
import { abmeldepfad } from './sitzung.mjs'
import { benachrichtigungen, betreff } from './benachrichtigungen.mjs'
import { dateiLesen, ersatzseite, formular, integrieren, nachbarseite } from './website.mjs'

const kennung = /^[a-z0-9-]+$/
const sammlungen = ['projekte','fragen','teams','aufgaben','dokumente']

// Nur Seiten des Arbeitsbereichs laden die Oberfläche. Fehlende Dateien bleiben 404.
const osSeite = /^\/os\/(?:aufgaben?|projekte?|fragen?|abgeschlossen|abstimmungen|termine|konferenz|entscheidungen|entscheidung|beschluss|teams|mitglieder|feedback|nachrichten|wissen|konto|suche|info|entwurf|start|posteingang|neuigkeiten|gespeichert|roadmap|architektur|funktionen|technologien|agenten)(?:\/[^/]+){0,2}\/?$/
function nachAnmeldung(ziel) {
  if (!ziel?.startsWith('/os/')) return '/os/'
  const {pathname,search}=new URL(ziel,'http://127.0.0.1')
  return osSeite.test(pathname)?pathname+search:'/os/'
}

function gueltig(daten) {
  return (daten?.feedback===undefined || (Array.isArray(daten.feedback) && daten.feedback.every(t=>typeof t?.id==='string' && kennung.test(t.id) && Array.isArray(t.kommentare)))) &&
    daten?.fassung===1 && Array.isArray(daten.nachrichten) &&
    Array.isArray(daten.konten) && daten.konten.length>0 &&
    sammlungen.every(name=>{
      const liste=daten[name]
      return Array.isArray(liste) && liste.every(e=>typeof e?.id==='string' && kennung.test(e.id)) &&
        new Set(liste.map(e=>e.id)).size===liste.length
    }) && daten.dokumente.every(d=>d.fassungen?.length && (d.kommentare===undefined || Array.isArray(d.kommentare))) &&
    daten.fragen.every(f=>Array.isArray(f.verlauf) && Array.isArray(f.beitraege) &&
      [f,...f.beitraege].every(e=>Array.isArray(e?.zustimmung??[]) && Array.isArray(e?.ablehnung??[]))) &&
    daten.aufgaben.every(a=>Array.isArray(a.kommentare))
}

async function lesen(anfrage,grenze) {
  const teile=[]
  let groesse=0
  for await (const teil of anfrage) {
    groesse+=teil.length
    if (groesse>grenze) throw new RangeError()
    teile.push(teil)
  }
  return Buffer.concat(teile).toString()
}

export function lokalerDienst(datei,website=nachbarseite) {
  const db=new DatabaseSync(datei)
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
  const privatLesen=db.prepare('SELECT wert FROM persoenlich WHERE konto=?')
  const privat=id=>JSON.parse(privatLesen.get(id)?.wert||'{}')
  const konten=kontodienst(db)
  const stand=db.prepare('SELECT version, inhalt FROM arbeitsbereich WHERE id=1')
  const version=db.prepare('SELECT version FROM arbeitsbereich WHERE id=1')
  const speichern=db.prepare('UPDATE arbeitsbereich SET inhalt=?, version=version+1 WHERE id=1 AND version=?')
  // Auch alte lokale Nachrichtenbilder bekommen die Empfängerliste der ursprünglichen Nachricht.
  if (!db.prepare('PRAGMA table_info(bilder)').all().some(s=>s.name==='beteiligte')) {
    db.exec('BEGIN IMMEDIATE')
    try {
      db.exec('ALTER TABLE bilder ADD COLUMN beteiligte TEXT')
      const zuordnen=db.prepare('UPDATE bilder SET beteiligte=? WHERE id=? AND beteiligte IS NULL')
      for (const m of JSON.parse(stand.get().inhalt)?.nachrichten||[]) {
        for (const [,id] of m.inhalt.matchAll(/(?:bild|video|pdf):([a-f0-9]{16})/g)) {
          zuordnen.run(JSON.stringify([m.von,...empfaenger(m)]),id)
        }
      }
      db.exec('COMMIT')
    } catch (fehler) {
      db.exec('ROLLBACK')
      throw fehler
    }
  }
  const bildSpeichern=db.prepare('INSERT INTO bilder(id,format,inhalt,beteiligte) VALUES (?,?,?,?)')
  const bildLesen=db.prepare('SELECT format, inhalt, beteiligte FROM bilder WHERE id=?')

  function profilSpeichern(id,aenderung) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const aktuell=stand.get()
      const daten=JSON.parse(aktuell.inhalt)
      const person=daten?.konten.find(k=>k.konto===id) || konten.mitglieder().find(k=>k.konto===id)
      if (!profilPasst(person,aenderung)) {
        db.exec('ROLLBACK')
        return null
      }
      const {foto,ort}=aenderung
      if (foto) {
        bildSpeichern.run(foto.id,foto.format,foto.puffer,null)
        db.prepare('DELETE FROM bilder WHERE id=(SELECT foto FROM profil WHERE konto=?)').run(id)
        person.foto=foto.id
      }
      if (ort!==undefined) person.ort=ort
      if (aenderung.beitrag!==undefined) person.beitrag=aenderung.beitrag
      const kontakt=kontaktErgaenzen(person.kontakt,aenderung.kontakt?.neu)
      if (Object.keys(kontakt).length) person.kontakt=kontakt
      else delete person.kontakt
      db.prepare(`INSERT INTO profil(konto,foto,ort,beitrag,kontakt) VALUES(?,?,?,?,?)
        ON CONFLICT(konto) DO UPDATE SET foto=excluded.foto,ort=excluded.ort,beitrag=excluded.beitrag,kontakt=excluded.kontakt`)
        .run(id,person.foto||'',person.ort||'',person.beitrag||'',JSON.stringify(kontakt))
      speichern.run(daten?JSON.stringify(daten):null,aktuell.version)
      db.exec('COMMIT')
      return {ort:person.ort||'',beitrag:person.beitrag||'',foto:person.foto||null,kontakt,version:aktuell.version+1}
    } catch (fehler) {
      db.exec('ROLLBACK')
      throw fehler
    }
  }

  // Ein Schreibvorgang umfasst den neuen Stand und alle neu verwendeten Bilder.
  // Nur eine Änderung auf Grundlage der gelesenen Version kann gewinnen.
  function schreiben(paket,profil) {
    if (!Number.isSafeInteger(paket?.version) || !gueltig(paket.daten) || !Array.isArray(paket.bilder)) return 400
    // Die Kontozuordnung stammt aus der Datenbank, nicht aus dem Formular.
    const aktuell=konten.mitglieder()
    if (paket.daten.konten.some(p=>!p || typeof p.name!=='string')) return 400
    const profile=paket.daten.konten.filter(p=>p.konto)
    const vorher=stand.get()
    const alt=JSON.parse(vorher.inhalt)
    if (profile.length!==aktuell.length || aktuell.some(k=>!profile.some(p=>p.konto===k.konto && p.name===k.name))) return 409
    paket.daten.konten=paket.daten.konten.map(p=>{
      if (!p.konto) return p
      const eintrag=aktuell.find(k=>k.konto===p.konto)
      // Frühere Fassungen speicherten den Ort nur im Arbeitsbereich.
      const ort=alt?.konten.find(k=>k.konto===p.konto)?.ort
      return {...eintrag,ort:ort??eintrag.ort}
    })
    const projekte=new Map(alt?.projekte.map(p=>[p.id,p]))
    if (!paket.daten.projekte.every(p=>projektstatusGueltig(p,projekte.get(p.id),paket.daten))) return 400
    for (const p of paket.daten.projekte) {
      const status=releaseplanungPruefen(p,projekte.get(p.id),profil)
      if (status!==200) return status
    }
    const aufgaben=new Map(alt?.aufgaben.map(a=>[a.id,a]))
    if (!paket.daten.aufgaben.every(a=>aufgabenstatusGueltig(a,aufgaben.get(a.id),paket.daten))) return 400
    // Ein veralteter Stand ist ein Konflikt und kein Eingriff in fremde Stimmen.
    if (paket.version!==vorher.version) return 409
    lokaleUmfragen(paket.daten,alt,profil)
    if (!zustimmungenGueltig(paket.daten.fragen,alt?.fragen,profil.name)) return 403
    if (!lokaleKommentareGueltig(alt,paket.daten,profil.name,!!profil.verwaltung)) return 403
    const nachrichten=lokaleNachrichten(alt?.nachrichten||[],paket.daten.nachrichten,profil.name,paket.daten.konten)
    if (!nachrichten) return 403
    const inhalt=JSON.stringify(paket.daten)
    const bilder=[]
    let groesse=0
    for (const bild of paket.bilder) {
      const art=medienart(bild?.format)
      if (!art || !/^[a-f0-9]{16}$/.test(bild?.id) || !inhalt.includes(art+':'+bild.id) ||
          typeof bild.inhalt!=='string') return 400
      const bytes=Buffer.from(bild.inhalt,'base64')
      groesse+=bytes.length
      if (!bytes.length || bytes.length>10*1024*1024 || groesse>25*1024*1024) return 413
      const m=paket.daten.nachrichten.find(m=>m.inhalt.includes(art+':'+bild.id))
      bilder.push([bild.id,bild.format,bytes,m?JSON.stringify([m.von,...empfaenger(m)]):null])
    }
    paket.daten.nachrichten=nachrichten
    db.exec('BEGIN IMMEDIATE')
    try {
      if (!speichern.run(JSON.stringify(paket.daten),paket.version).changes) {
        db.exec('ROLLBACK')
        return 409
      }
      for (const bild of bilder) bildSpeichern.run(...bild)
      const ereignisse=benachrichtigungen(alt,paket.daten,profil,aktuell.map(k=>{
        const {abos,stumm}=privat(k.konto)
        return {...k,abos,stumm}
      }))
      for (const {konto,art,ziel} of ereignisse) {
        db.prepare('INSERT INTO vorschau VALUES (?,?,?,?)').run(konto,art,ziel,Date.now())
      }
      for (const konto of new Set(ereignisse.map(e=>e.konto))) {
        db.prepare(`DELETE FROM vorschau WHERE rowid IN (SELECT rowid FROM vorschau WHERE konto=? AND art<>'direkt' ORDER BY rowid DESC LIMIT -1 OFFSET 100)`).run(konto)
        db.prepare(`DELETE FROM vorschau WHERE rowid IN (SELECT rowid FROM vorschau WHERE konto=? AND art='direkt' ORDER BY rowid DESC LIMIT -1 OFFSET 5)`).run(konto)
      }
      db.exec('COMMIT')
      return 200
    } catch (fehler) {
      db.exec('ROLLBACK')
      throw fehler
    }
  }

  const online=anwesenheit()
  const nachrichtenLesen=()=>JSON.parse(stand.get().inhalt)?.nachrichten??[]
  function kontenVon(m) {
    const nummern=new Map(konten.mitglieder().map(k=>[k.name,k.konto]))
    return [m.von,...empfaenger(m)].map(name=>nummern.get(name)).filter(Boolean).sort((a,b)=>a-b)
  }
  const chatraum=chat({
    kreis(profil,id) {
      const m=nachrichtenLesen().find(m=>m.id===id)
      if (!m || !beteiligt(m,profil.name)) throw Object.assign(new Error('Gespräch nicht verfügbar.'),{status:404})
      return kontenVon(m)
    },
    lesen(kreis) {
      const verlauf=nachrichtenLesen().filter(m=>m.id && kontenVon(m).join()===kreis.join())
      const reaktionen={}
      for (const r of db.prepare('SELECT nachricht,zeichen,konto FROM reaktionen WHERE nachricht IN (SELECT value FROM json_each(?)) ORDER BY zeit,rowid')
        .all(JSON.stringify(verlauf.map(m=>m.id)))) {
        const liste=reaktionen[r.nachricht]??=[]
        const vorhanden=liste.find(([zeichen])=>zeichen===r.zeichen)
        if (vorhanden) vorhanden[1].push(r.konto)
        else liste.push([r.zeichen,[r.konto]])
      }
      return {verlauf:verlauf.length+'-'+verlauf.filter(m=>m.gelesen.length).length,reaktionen}
    },
    setzen(profil,{nachricht,zeichen,aktiv}) {
      if (aktiv) db.prepare('INSERT OR IGNORE INTO reaktionen VALUES (?,?,?,?)').run(nachricht,profil.id,zeichen,Date.now())
      else db.prepare('DELETE FROM reaktionen WHERE nachricht=? AND konto=? AND zeichen=?').run(nachricht,profil.id,zeichen)
    }
  })
  const termine=lokaleTermine(db)
  const zugang=konferenzZugang()
  const empfang=wartebereich(zugang,termine.raum)
  const direkt=anrufe(zugang,nr=>konten.mitglieder().find(p=>p.konto===nr),undefined,(von,an,zeit)=>{
    const {inhalt,version}=stand.get()
    const daten=JSON.parse(inhalt)
    const name=nr=>konten.mitglieder().find(p=>p.konto===nr)?.name
    // Vor dem ersten Speichern gibt es noch keinen gemeinsamen Stand.
    if (!daten || !name(von) || !name(an)) return
    daten.nachrichten.push(verpassterAnruf(randomUUID(),name(von),name(an),zeit))
    speichern.run(JSON.stringify(daten),version)
  })
  const download=appDownloads()
  const dienst=createServer(async (anfrage,antwort)=>{
    const senden=(status,inhalt='',format='text/plain; charset=utf-8')=>{
      antwort.writeHead(status,{'Content-Type':format})
      antwort.end(inhalt)
    }
    const json=daten=>senden(200,JSON.stringify(daten),'application/json')
    const html=(inhalt,status=200)=>senden(status,inhalt,'text/html; charset=utf-8')
    const weiter=ziel=>{
      antwort.setHeader('Location',ziel)
      senden(303)
    }
    antwort.setHeader('X-Robots-Tag','noindex, nofollow')
    antwort.setHeader('Cache-Control','no-store')
    sicherheitskopf(antwort,anfrage.url.split('?')[0])
    const host='127.0.0.1:'+dienst.address().port
    const {origin}=anfrage.headers
    if (anfrage.headers.host!==host || (origin && origin!=='http://'+host)) return senden(403)
    try {
      const url=new URL(anfrage.url,'http://'+host)
      const pfad=url.pathname
      if (['GET','HEAD'].includes(anfrage.method) && /^\/os\/im-browser\/konferenz\/[a-f0-9-]{36}$/.test(pfad)) {
        return weiter('/os/konferenz/'+pfad.split('/').at(-1))
      }
      if (pfad.startsWith('/os/download/')) return download(pfad,anfrage.method,antwort)
      if (pfad==='/updates/stand.json') {
        return ['GET','HEAD'].includes(anfrage.method)?json(oeffentlicheUpdates()):senden(405)
      }
      const sitzung=konten.sitzung(anfrage,antwort)
      const {profil}=sitzung
      if (!['GET','HEAD'].includes(anfrage.method) && origin!=='http://'+host) return senden(403)
      if (anfrage.method==='POST' && pfad==='/abmelden') {
        if (profil) online.entfernen(profil.id)
        sitzung.setzen(null)
        return weiter('/')
      }
      if (pfad==='/registrieren' || pfad==='/anmelden') {
        const ziel=nachAnmeldung(url.searchParams.get('weiter'))
        if (profil) return weiter(ziel)
        const neu=pfad==='/registrieren'
        if (anfrage.method==='GET') return html(formular(neu,ziel))
        if (anfrage.method!=='POST') return senden(405)
        const mitBild=neu && anfrage.headers['content-type']?.startsWith('multipart/form-data')
        if (!mitBild && anfrage.headers['content-type']?.split(';')[0]!=='application/x-www-form-urlencoded') return senden(415)
        const felder=mitBild?await profilFormular(anfrage):new URLSearchParams(await lesen(anfrage,8192))
        const ergebnis=await konten.anmelden(neu,felder)
        if (ergebnis.meldung) return html(formular(neu,ziel,ergebnis.meldung,felder),ergebnis.status)
        sitzung.setzen(ergebnis.id)
        return weiter(ziel)
      }
      if (pfad==='/api/sitzung' && anfrage.method==='GET') return json({id:profil?.id || 0})
      if (pfad.startsWith('/api/') && !profil) return senden(401)
      if (pfad==='/api/anwesenheit') {
        if (anfrage.headers['x-mitte-profil']!==String(profil.id)) return senden(401)
        if (anfrage.method==='PUT') online.melden(profil.id)
        else if (anfrage.method!=='GET') return senden(405)
        return json(online.liste())
      }
      const gespraech=chatpfad.exec(pfad)
      if (gespraech) {
        if (anfrage.headers['x-mitte-profil']!==String(profil.id)) return senden(401)
        if (gespraech[1]) {
          if (anfrage.method!=='PUT') return senden(405)
          if (anfrage.headers['content-type']!=='application/json') return senden(415)
          const befehl=JSON.parse(await lesen(anfrage,256))
          if (!sitzung.gueltig()) return senden(401)
          if (gespraech[1]==='reaktion') return json(await chatraum.reagieren(profil,befehl))
          await chatraum.schreibt(profil,befehl)
          return senden(204)
        }
        if (anfrage.method!=='GET') return senden(405)
        const abbruch=new AbortController()
        antwort.once('close',()=>abbruch.abort())
        const stand=await chatraum.verfolgen(profil,url.searchParams.get('nachricht'),url.searchParams.get('kennt'),abbruch.signal)
        return sitzung.gueltig()?json(stand):senden(401)
      }
      const anruf=anrufpfad.exec(pfad)
      if (anruf) {
        if (!direkt) return senden(404)
        if (anfrage.headers['x-mitte-profil']!==String(profil.id)) return senden(401)
        const [,id,teil]=anruf
        if (anfrage.method==='POST') {
          if (teil==='einlass') return json(await direkt.einlass(id,profil))
          if (teil==='beenden') return json(direkt.beenden(id,profil.id))
          if (id) return senden(405)
          if (anfrage.headers['content-type']!=='application/json') return senden(415)
          const befehl=JSON.parse(await lesen(anfrage,128))
          if (!sitzung.gueltig()) return senden(401)
          return json(await direkt.starten(profil,befehl?.an))
        }
        if (teil || anfrage.method!=='GET') return senden(405)
        if (id) return json(direkt.stand(id,profil.id))
        const abbruch=new AbortController()
        antwort.once('close',()=>abbruch.abort())
        const stand=await direkt.eingehend(profil.id,url.searchParams.get('kennt'),abbruch.signal)
        return sitzung.gueltig()?json(stand):senden(401)
      }
      const termin=/^\/api\/termine(?:\/([a-f0-9-]{36})(?:\/(einlass|wartebereich|vorschau|kalender\.ics))?)?$/.exec(pfad)
      if (termin) {
        const [,id,teil]=termin
        const methode=anfrage.method
        const konto=anfrage.headers['x-mitte-profil']
        if ((konto || methode!=='GET') && konto!==String(profil.id)) return senden(401)
        if (methode==='GET') {
          if (!id) return json(termine.liste(profil.id))
          const t=termine.holen(id,profil.id)
          if (teil==='vorschau') {
            mailvorschau(antwort)
            const person=konten.mitglieder().find(p=>p.konto===t.von)
            return html(terminVorschau(t,'http://'+host,person?.name??'Ein Mitglied',profil.id))
          }
          const personen=db.prepare('SELECT id,name,mail FROM zugang WHERE id IN (SELECT value FROM json_each(?))').all(JSON.stringify(t.kreis))
          if (teil==='kalender.ics') {
            const eintrag=t.von===profil.id && !t.abgesagt && url.searchParams.get('eintrag')==='1'
            antwort.setHeader('Content-Disposition','attachment; filename="mitte.ics"')
            return senden(200,kalender(t,'http://'+host,profil.mail,profil.id,undefined,eintrag,personen),'text/calendar; charset=utf-8'+(eintrag?'':'; method='+(t.abgesagt?'CANCEL':'REQUEST')))
          }
          if (teil) return senden(405)
          return json({...t,teilnehmerMails:Object.fromEntries(personen.map(p=>[p.id,p.mail]))})
        }
        if (teil==='wartebereich' && methode==='POST') {
          if (!empfang) return senden(404)
          if (anfrage.headers['content-type']!=='application/json') return senden(415)
          const befehl=JSON.parse(await lesen(anfrage,512))
          if (!sitzung.gueltig()) return senden(401)
          return json(await empfang.bearbeiten(id,profil,befehl))
        }
        if (teil==='einlass' && methode==='POST') return json(await einlass(termine.holen(id,profil.id),profil,zugang))
        if (teil || methode!==(id?'PUT':'POST')) return senden(405)
        if (anfrage.headers['content-type']!=='application/json') return senden(415)
        const befehl=JSON.parse(await lesen(anfrage,16384))
        if (!sitzung.gueltig()) return senden(401)
        const vorher=id && empfang?termine.holen(id,profil.id):null
        const gespeichert=termine.schreiben(id,befehl,profil,id && !befehl?.gaeste?null:JSON.parse(stand.get().inhalt),konten.mitglieder())
        if (vorher && !['antwort','teilnahme','ausblenden'].includes(befehl.aktion)) await empfang.abgleichen(vorher,gespeichert)
        return json(gespeichert)
      }
      const umfrage=umfrageOrt(pfad)
      if (umfrage) {
        const {id,bereich,nr,schluessel}=umfrage
        const schreiben=anfrage.method==='PUT'
        if (!schreiben && anfrage.method!=='GET') return senden(405)
        const konto=anfrage.headers['x-mitte-profil']
        if ((schreiben || konto) && konto!==String(profil.id)) return senden(401)
        if (schreiben && anfrage.headers['content-type']!=='application/json') return senden(415)
        const befehl=schreiben?JSON.parse(await lesen(anfrage,2048)):undefined
        if (!sitzung.gueltig()) return senden(401)
        const e=JSON.parse(stand.get().inhalt)?.[bereich].find(e=>e.id===id)
        if (!e || (bereich==='nachrichten' && !beteiligt(e,profil.name))) return senden(404)
        const anhang=nr?(e.beitraege??e.kommentare)?.[nr-1]:e
        if (!anhang?.umfrage) return senden(404)
        const stimmen=JSON.parse(db.prepare('SELECT stimmen FROM umfragestimmen WHERE frage=?').get(schluessel)?.stimmen??'{}')
        const namen=new Map(konten.mitglieder().map(k=>[k.konto,k.name]))
        const ergebnis=auswerten(anhang.umfrage,e.verlauf??[],stimmen,profil.id,befehl,namen)
        if (schreiben) db.prepare('INSERT OR REPLACE INTO umfragestimmen VALUES (?,?)').run(schluessel,JSON.stringify(stimmen))
        return json(ergebnis)
      }
      if (pfad==='/api/sitzungen' || abmeldepfad.test(pfad)) {
        const id=anfrage.headers['x-mitte-profil']
        if ((id || anfrage.method==='PUT') && id!==String(profil.id)) return senden(401)
        if (pfad==='/api/sitzungen' && anfrage.method==='GET') return json(sitzung.liste())
        const ziel=abmeldepfad.exec(pfad)
        if (ziel && anfrage.method==='PUT') return senden(sitzung.beenden(ziel[1])?204:404)
        return senden(405)
      }
      if (pfad==='/api/sitzung' && anfrage.method==='PUT') {
        if (anfrage.headers['x-mitte-profil']!==String(profil.id) || !sitzung.verlaengern()) return senden(401)
        return senden(204)
      }
      if (pfad==='/api/einladung') {
        if (anfrage.method!=='GET') return senden(403)
        mailvorschau(antwort)
        return html(einladung('http://'+host,profil.name).html)
      }
      if (anfrage.method==='PUT' && pfad==='/api/persoenlich') {
        if (anfrage.headers['x-mitte-profil']!==String(profil.id)) return senden(401)
        if (anfrage.headers['content-type']!=='application/json') return senden(415)
        const ergebnis=persoenlicherBefehl.safeParse(JSON.parse(await lesen(anfrage,4096)))
        if (!ergebnis.success) return senden(400)
        if (!sitzung.gueltig()) return senden(401)
        const befehl=ergebnis.data
        const daten=(befehl.id || befehl.art==='gruppe') && JSON.parse(stand.get().inhalt)
        if (befehl.art==='gruppe' && !daten?.nachrichten.some(m=>m.id===befehl.start &&
          Array.isArray(m.an) && beteiligt(m,profil.name))) return senden(404)
        const frage=befehl.id && daten?.fragen.find(f=>f.id===befehl.id)
        if (befehl.id && !frage) return senden(404)
        const alt=privat(profil.id)
        const p=anpassen(alt,befehl,frage)
        if (befehl.art==='apphinweis' && p===alt) return json({anzeigen:false,stand:p.stand})
        db.prepare('INSERT OR REPLACE INTO persoenlich(konto,wert) VALUES (?,?)').run(profil.id,JSON.stringify(p))
        return json(befehl.art==='apphinweis'?{anzeigen:true,stand:p.stand}:p)
      }
      if (anfrage.method==='PUT' && pfad==='/api/profil') {
        if (anfrage.headers['x-mitte-profil']!==String(profil.id)) return senden(401)
        if (!anfrage.headers['content-type']?.startsWith('multipart/form-data;')) return senden(415)
        const aenderung=await profilAenderung(anfrage)
        if (aenderung.fehler) return senden(400,aenderung.fehler)
        if (!sitzung.gueltig()) return senden(401)
        const ergebnis=profilSpeichern(profil.id,aenderung)
        return ergebnis?json(ergebnis):senden(409)
      }
      if (anfrage.method==='PUT' && pfad==='/api/stand') {
        if (anfrage.headers['content-type']!=='application/json') return senden(415)
        if (anfrage.headers['x-mitte-profil']!==String(profil.id)) return senden(401)
        const paket=JSON.parse(await lesen(anfrage,40*1024*1024))
        if (!sitzung.gueltig()) return senden(401)
        if (!Array.isArray(paket?.bilder) || paket.bilder.length>20) return senden(400)
        // Vor dem synchronen SQLite-Schreibvorgang prüfen, damit die
        // Versionskontrolle und das Speichern nicht unterbrochen werden.
        for (const datei of paket.bilder) {
          if (!datei || typeof datei.inhalt!=='string') return senden(400)
          if (medienart(datei.format)==='bild') continue
          const bytes=Buffer.from(datei.inhalt,'base64')
          if (bytes.length>10*1024*1024) return senden(413)
          if (!await formatPasst(datei.format,bytes)) return senden(400)
        }
        const vorher=new Map(nachrichtenLesen().map(m=>[m.id,m.gelesen.length]))
        const status=schreiben(paket,profil)
        if (status===200) for (const m of paket.daten.nachrichten) {
          if (m.id && vorher.get(m.id)!==m.gelesen.length) chatraum.geaendert(kontenVon(m),profil.id)
        }
        return status===200?json({version:paket.version+1}):senden(status)
      }
      if (anfrage.method!=='GET' && !(anfrage.method==='HEAD' && /^\/api\/bilder\/[a-f0-9]{16}$/.test(pfad))) return senden(405)
      if (['/werkstatt','/werkstatt/','/werkstatt/index.html'].includes(pfad)) return weiter('/os/'+url.search)
      if (pfad==='/os/livekit.js' && profil) {
        const skript=new URL('../../node_modules/livekit-client/dist/livekit-client.umd.js',import.meta.url)
        return senden(200,await readFile(skript),'text/javascript; charset=utf-8')
      }
      const raum=/^\/os\/konferenz\/([a-f0-9-]{36})$/.exec(pfad)
      if (raum && profil) {
        const personen=direkt?.personen(raum[1],profil.id)
        if (personen) {
          konferenzKopf(antwort,zugang)
          const {inhalt}=await dateiLesen('/os/konferenz.html',website)
          return html(raumseite(inhalt,profil.id,konten.mitglieder().filter(p=>personen.includes(p.konto)),'anruf'))
        }
        const t=termine.raum(raum[1])
        if (!zugang && !t?.kreis.includes(profil.id)) return senden(404)
        konferenzKopf(antwort,zugang)
        const datei=await dateiLesen('/os/konferenz.html',website)
        if (!t?.kreis.includes(profil.id)) return html(raumseite(datei.inhalt,profil.id,[]))
        if (!t.zeit || t.abgesagt || t.ort.art!=='livekit') return senden(404)
        const kreis=new Set(t.kreis)
        return html(raumseite(datei.inhalt,profil.id,konten.mitglieder().filter(p=>kreis.has(p.konto))))
      }
      const unterseite=osSeite.test(pfad)
      if (unterseite || ['/os','/os/','/os/index.html'].includes(pfad)) {
        if (!profil) return weiter(unterseite?'/anmelden?weiter='+encodeURIComponent(pfad+url.search):'/anmelden')
        if (pfad!=='/os/' && !unterseite) return weiter('/os/'+url.search)
        const seite=await dateiLesen('/os/index.html',website)
        videoseite(antwort)
        return html(seite.inhalt)
      }
      if (pfad==='/api/stand') {
        if (anfrage.headers['x-mitte-profil'] && anfrage.headers['x-mitte-profil']!==String(profil.id)) return senden(401)
        profil.konferenz=zugang?(zugang.lokal?'lokal':'cloud'):'fehlt'
        profil.persoenlich=privat(profil.id)
        profil.chat=true
        const gelesen=url.searchParams.get('privat')
        if ((gelesen===null || gelesen===String(profil.persoenlich.stand||0)) &&
            url.searchParams.get('seit')===String(version.get().version)) return senden(204)
        const aktuell=stand.get()
        profil.hinweise=db.prepare('SELECT CAST(rowid AS TEXT) AS id,art,ziel,zeit FROM vorschau WHERE konto=? ORDER BY rowid DESC LIMIT 105').all(profil.id)
          .map(({id,art,ziel,zeit})=>({id,art,betreff:betreff[art],ziel,zeit}))
        const daten=JSON.parse(aktuell.inhalt)
        if (daten) daten.nachrichten=daten.nachrichten.filter(m=>beteiligt(m,profil.name))
        if (url.searchParams.get('posteingang')==='1') {
          const namen=(daten?.konten??konten.mitglieder()).filter(k=>k.status==='aktiv').map(k=>k.name)
          return json(nachrichtenregeln.posteingang(profil,daten?.nachrichten??[],namen,aktuell.version,profil.hinweise))
        }
        return json({profil,version:aktuell.version,daten,mitglieder:aktuell.inhalt?undefined:konten.mitglieder()})
      }
      const bild=/^\/api\/bilder\/([a-f0-9]{16})$/.exec(pfad)
      if (bild) {
        const eintrag=bildLesen.get(bild[1])
        if (eintrag?.beteiligte && !JSON.parse(eintrag.beteiligte).includes(profil.name)) return senden(404)
        return eintrag?mediumSenden(anfrage,antwort,eintrag.format,eintrag.inhalt):senden(404)
      }
      if (['/bibliothek','/updates','/datenschutz','/impressum','/statistik'].includes(pfad)) return weiter(pfad+'/')
      const datei=await dateiLesen(pfad,website).catch(fehler=>{
        if (fehler.code==='ENOENT' && pfad==='/') return null
        throw fehler
      })
      if (datei===null) return html(ersatzseite(profil))
      if (!datei) return senden(404)
      if (datei.oeffentlich) return html(integrieren(datei.inhalt.toString(),profil,false,'',pfad==='/'))
      return senden(200,datei.inhalt,datei.format)
    } catch (fehler) {
      if (fehler.code==='ENOENT') return senden(404)
      if ([403,404,409,429].includes(fehler.status)) return senden(fehler.status)
      if (fehler instanceof SyntaxError || fehler instanceof ZodError || fehler.status===400) return senden(400)
      if (fehler instanceof RangeError) return senden(413)
      senden(500)
    }
  })
  const schliessen=dienst.close.bind(dienst)
  dienst.close=fertig=>{
    direkt?.stoppen()
    chatraum.stoppen()
    return schliessen(fertig)
  }
  dienst.on('close',()=>db.close())
  return dienst
}
