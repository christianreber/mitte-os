import auftragswunsch from '../web/auftragswunsch.js'
import { empfaenger } from './nachrichten.mjs'
import { aenderungen, aufgabendetails, auszug, erwaehnungsquellen, projektbezug } from './mailinhalt.mjs'

// Ein Ereignis kann mehrere Gründe für dieselbe Benachrichtigung haben.
// Die persönlichste Variante gewinnt. Zwei neue Beiträge bleiben zwei Ereignisse.
export const betreff = {
  feedback:'Neues Feedback zu MITTE OS',
  artikel:'Neuer Kommentar zu einem Artikel',
  direkt:'Du hast eine neue Direktnachricht',
  erwaehnung:'Du wurdest erwähnt',
  zuweisung:'Dir wurde eine Aufgabe zugewiesen',
  antwort:'Es gibt eine neue Antwort',
  aufgabe:'Eine Aufgabe wurde aktualisiert',
  diskussion:'Eine neue Diskussion wurde eröffnet',
  entscheidung:'Eine Entscheidung wurde festgehalten',
  projekt:'Es gibt Neuigkeiten im Projekt'
}

function erwaehnungen(inhalt,konten,namen,personen) {
  const treffer=new Set()
  if (typeof inhalt!=='string' || !inhalt.includes('@')) return treffer
  const {nummern,text}=erwaehnungsquellen(inhalt)
  for (const id of nummern) if (personen.has(id)) treffer.add(id)
  // „Antworten“ setzt den vollständigen Anzeigenamen hinter das @.
  for (const fund of text.matchAll(/(?<![\p{L}\p{N}_.+%\/@-])@/gu)) {
    const anfang=fund.index+1
    for (const name of namen) {
      const wert=name.toLowerCase()
      if (!text.startsWith(wert,anfang)) continue
      const rest=text.slice(anfang+wert.length)
      if (/^[\p{L}\p{N}_@-]|^\.[\p{L}\p{N}]/u.test(rest)) continue
      treffer.add(konten.get(name))
      break
    }
  }
  return treffer
}

const index = liste => new Map(liste.map(e=>[e.id,e]))
const veraendert = (alt,neu,felder) => !alt || felder.some(f=>alt[f]!==neu[f])

export function benachrichtigungen(vorher,jetzt,profil,mitglieder) {
  // Beim ersten Öffnen legt der Browser Beispiele an.
  if (!vorher || mitglieder.length<2) return []
  const ergebnis=[]
  const konten=new Map(mitglieder.map(k=>[k.name,k.konto]))
  const namen=[...konten.keys()]
  const personen=new Map(mitglieder.map(k=>[k.konto,k.name]))
  const langeZuerst=namen.toSorted((a,b)=>b.length-a.length)
  const teams=index(jetzt.teams)
  const projekte=index(jetzt.projekte)
  function projektgruppe(id) {
    const p=projekte.get(id)
    if (!p) return []
    const liste=teams.get(p.team)?.mitglieder
    return [p.person,...(Array.isArray(liste)?liste:[])]
  }
  function ereignis(ziel,gruppen,details,inhalt='',alt='') {
    const adressaten=new Map()
    for (const [art,gruppe] of gruppen) {
      for (const name of gruppe) {
        const konto=konten.get(name)
        if (konto && konto!==profil.id) adressaten.set(konto,art)
      }
    }
    const bisher=erwaehnungen(alt,konten,langeZuerst,personen)
    for (const konto of erwaehnungen(inhalt,konten,langeZuerst,personen)) {
      if (konto!==profil.id && !bisher.has(konto) && adressaten.get(konto)!=='zuweisung') {
        adressaten.set(konto,'erwaehnung')
      }
    }
    if (!adressaten.size) return
    const {beschreibung,...daten}=details
    const vorschau=beschreibung?auszug(beschreibung):{}
    for (const [konto,art] of adressaten) {
      const ausschnitt=art==='erwaehnung'?auszug(beschreibung||inhalt,personen.get(konto)):vorschau
      const kontext={...daten,...ausschnitt,autor:profil.id}
      ergebnis.push({konto,art,ziel,kontext})
    }
  }

  // Die @mitte-Anrede benennt den Agenten. Echte Profilverweise bleiben erhalten.
  const ohneAnrede=wert=>auftragswunsch.anrede(wert)?.anweisung??wert
  const aufgabentext=a=>[ohneAnrede(a.titel),ohneAnrede(a.inhalt)].join('\n')

  // Bei einer Korrektur benachrichtigen wir ausschließlich neu erwähnte Personen.
  function kommentare(ziel,bisher=[],jetzt=[],gruppen,details) {
    for (const [i,k] of jetzt.entries()) {
      if (k?.person!==profil.name) continue
      const alt=bisher[i]
      if (alt && k.inhalt===alt.inhalt) continue
      const wortlaut=ziel.startsWith('aufgabe/')?ohneAnrede:wert=>wert
      ereignis(ziel+'?kommentar='+(i+1),alt?[]:gruppen,{...details,beschreibung:k.inhalt},wortlaut(k.inhalt),wortlaut(alt?.inhalt))
    }
  }

  // Lesebestätigungen verändern vorhandene Einträge. Nur Anhänge an den Verlauf zählen.
  for (const m of jetzt.nachrichten.slice(vorher.nachrichten.length)) {
    if (m?.von===profil.name) ereignis(m.id?'nachrichten?nachricht='+m.id:'nachrichten',[['direkt',empfaenger(m)]],{nachricht:m.id})
  }

  const alteProjekte=index(vorher.projekte)
  for (const p of jetzt.projekte) {
    const alt=alteProjekte.get(p.id)
    if (veraendert(alt,p,['titel','ziel','team','person','phase'])) {
      ereignis('projekt/'+p.id,[['projekt',projektgruppe(p.id)]],{
        typ:alt?'projekt':'projektNeu',objekt:'Projekt',titel:p.titel,wechsel:aenderungen(alt,p,projekte,teams),
        beschreibung:!alt||alt.ziel!==p.ziel?p.ziel:''
      },p.titel+'\n'+p.ziel,alt?alt.titel+'\n'+alt.ziel:'')
    }
  }

  const alteAufgaben=index(vorher.aufgaben)
  for (const a of jetzt.aufgaben) {
    const alt=alteAufgaben.get(a.id)
    const ziel='aufgabe/'+a.id
    const gruppe=projektgruppe(a.projekt)
    const details={...aufgabendetails(a),projekt:projektbezug(projekte.get(a.projekt))}
    const beteiligt=[a.erstelltVon,alt?.person,...(alt?.kommentare||[]).map(k=>k?.person)]
    if (veraendert(alt,a,['titel','inhalt','person','status','prioritaet','projekt'])) {
      const zuweisung=a.person!==alt?.person?[a.person]:[]
      ereignis(ziel,[['projekt',gruppe],['aufgabe',[...beteiligt,a.person]],['zuweisung',zuweisung]],{
        ...details,typ:alt?'aufgabe':'aufgabeNeu',wechsel:aenderungen(alt,a,projekte,teams),
        beschreibung:!alt||alt.inhalt!==a.inhalt||zuweisung.length?a.inhalt:''
      },aufgabentext(a),alt?aufgabentext(alt):'')
    }
    kommentare(ziel,alt?.kommentare,a.kommentare,[['projekt',gruppe],['aufgabe',[a.person]],['antwort',beteiligt]],
      {...details,typ:'kommentar'})
  }

  const bekannteArtikel=index(vorher.dokumente||[])
  for (const artikel of jetzt.dokumente||[]) {
    const alt=bekannteArtikel.get(artikel.id)
    const fassung=artikel.fassungen.at(-1)
    if (fassung.person===profil.name && artikel.fassungen.length>(alt?.fassungen.length||0)) {
      ereignis('wissen/'+artikel.id,[],{
        typ:'erwaehnung',objekt:'Dokumentation',titel:fassung.titel,beschreibung:fassung.inhalt
      },fassung.inhalt,alt?.fassungen.at(-1)?.inhalt)
    }
    const bisher=alt?.kommentare||[]
    const beteiligt=[artikel.fassungen[0].person,artikel.fassungen.at(-1).person,...bisher.map(k=>k.person)]
    kommentare('wissen/'+artikel.id+'/kommentare',bisher,artikel.kommentare,[['artikel',beteiligt]],
      {typ:'kommentar',objekt:'Dokumentation',titel:fassung.titel})
  }

  const bekannteTickets=index(vorher.feedback||[])
  const verwaltung=mitglieder.filter(k=>k.verwaltung).map(k=>k.name)
  for (const ticket of jetzt.feedback||[]) {
    const alt=bekannteTickets.get(ticket.id)
    const ziel='feedback/'+ticket.id
    const details={objekt:ticket.art==='fehler'?'Feedback · Fehler':'Feedback · Wunsch',titel:ticket.titel}
    if (!alt) ereignis(ziel,[['feedback',verwaltung]],{...details,typ:'feedback',beschreibung:ticket.inhalt},ticket.titel+'\n'+ticket.inhalt)
    kommentare(ziel,alt?.kommentare,ticket.kommentare,
      [['antwort',[ticket.person,...(alt?.kommentare||[]).map(b=>b.person),...verwaltung]]],
      {...details,typ:'antwort'})
  }

  const alteFragen=index(vorher.fragen)
  for (const f of jetzt.fragen) {
    const alt=alteFragen.get(f.id)
    const ziel='frage/'+f.id
    const gruppe=f.projekt && f.projekt!=='allgemein'?projektgruppe(f.projekt):namen
    const neueAntwort=f.beitraege.length>(alt?.beitraege.length||0)
    const neuerSchritt=f.verlauf.length>(alt?.verlauf.length||0)
    let empfang=[]
    if (neueAntwort || neuerSchritt) {
      const beteiligt=new Set([f.person,...(alt?.beitraege||[]).map(b=>b?.person)])
      empfang=mitglieder.filter(k=>!k.stumm?.includes(f.id) && (beteiligt.has(k.name) || k.abos?.includes(f.id))).map(k=>k.name)
    }
    const details={objekt:f.vorstellung?'Vorstellung':'Diskussion',titel:f.titel,projekt:projektbezug(projekte.get(f.projekt))}
    if (f.person===profil.name && veraendert(alt,f,['titel','grund'])) ereignis(ziel,alt?[]:[['diskussion',gruppe]],
      {...details,typ:'diskussion',beschreibung:f.grund,...(f.vorstellung?{vorstellung:true}:{})},f.titel+'\n'+f.grund,alt?alt.titel+'\n'+alt.grund:'')
    kommentare(ziel,alt?.beitraege,f.beitraege,[['antwort',empfang]],{...details,typ:'antwort'})
    for (const eintrag of f.verlauf.slice(alt?.verlauf.length||0)) {
      if (eintrag?.ergebnis && profil.verwaltung) {
        ereignis('entscheidung/'+f.id,[['entscheidung',namen]],{
          ...details,typ:'entscheidung',objekt:'Entscheidung',ergebnis:eintrag.ergebnis,beschreibung:eintrag.grund})
      } else if (f.projekt) {
        ereignis(ziel,[['projekt',gruppe],['antwort',empfang]],{
          ...details,typ:eintrag.abgeschlossen?'geschlossen':'geoeffnet'})
      }
    }
  }
  return ergebnis
}
