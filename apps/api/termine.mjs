import {mailvorlage,fusszeile} from './mailvorlage.mjs'
import {randomUUID} from 'node:crypto'
import {z} from 'zod'
import {beteiligt,empfaenger} from './nachrichten.mjs'

const konto=z.number().int().positive()
const zeit=z.number().int().positive().max(8640000000000)
const zeile=z.string().trim().min(1).max(160).regex(/^[^\p{Cc}]+$/u)
const verschieden=liste=>new Set(liste).size===liste.length
const ort=z.discriminatedUnion('art',[
  z.strictObject({art:z.literal('livekit')}),
  z.strictObject({art:z.literal('adresse'),wert:zeile}),
  z.strictObject({art:z.literal('link'),wert:z.string().max(1000).refine(s=>{
    if (!/^https:\/\//i.test(s) || /[\s\p{Cc}]/u.test(s) || !URL.canParse(s)) return false
    const ziel=new URL(s)
    return ziel.protocol==='https:' && !ziel.username && !ziel.password
  })})
])
const quelle=z.strictObject({art:z.enum(['frage','aufgabe','wissen','chat']),id:z.string().regex(/^[a-z0-9-]{1,80}$/)})
const plan=z.strictObject({
  vorgang:z.uuid().optional(),titel:zeile,quelle:quelle.optional(),ort,dauer:z.number().int().min(5).max(480),
  zeiten:z.array(zeit).min(1).max(12).refine(verschieden),
  gaeste:z.array(konto).min(1).max(500).refine(verschieden),
  alle:z.boolean().optional(),fest:z.boolean().optional()
})
const stand={version:z.number().int().nonnegative()}
const antworten=z.array(z.enum(['ja','vielleicht','nein']).nullable()).min(1).max(12)
const aenderung=z.discriminatedUnion('aktion',[
  z.strictObject({aktion:z.literal('antwort'),...stand,werte:antworten,vorher:antworten.nullable().optional()}),
  z.strictObject({aktion:z.literal('festlegen'),...stand,zeit:zeit,ort}),
  z.strictObject({aktion:z.literal('absagen'),...stand})
])

function pruefe(ok,status=400) {
  if (!ok) throw Object.assign(new Error('Termin konnte nicht verarbeitet werden.'),{status})
}
export function neuerTermin(eingabe,ich,daten,mitglieder,jetzt=Date.now()) {
  const p=plan.safeParse(eingabe)
  pruefe(p.success)
  const {zeiten,gaeste,titel,ort,dauer,quelle,alle}=p.data
  const aktiv=new Map(mitglieder.filter(k=>k.status==='aktiv').map(k=>[k.konto,k.name]))
  pruefe(!p.data.fest || zeiten.length===1)
  pruefe(zeiten.every(t=>t>jetzt && t%60000===0))
  pruefe(!gaeste.includes(ich.id) && gaeste.every(k=>aktiv.has(k)))
  if (alle) pruefe(ich.verwaltung && gaeste.length===aktiv.size-1,403)
  if (aktiv.size>2 && gaeste.length===aktiv.size-1 && quelle?.art!=='chat') pruefe(ich.verwaltung,403)
  if (quelle) {
    const feld={frage:'fragen',aufgabe:'aufgaben',wissen:'dokumente',chat:'nachrichten'}[quelle.art]
    const eintrag=daten?.[feld]?.find(e=>e.id===quelle.id)
    pruefe(eintrag,404)
    if (quelle.art==='chat') {
      pruefe(!alle && beteiligt(eintrag,ich.name),403)
      const runde=[eintrag.von,...empfaenger(eintrag)]
      pruefe(gaeste.every(k=>runde.includes(aktiv.get(k))),403)
    }
  }
  return {id:p.data.vorgang??randomUUID(),titel,quelle,ort,dauer,zeiten:zeiten.sort((a,b)=>a-b),
    ...p.data.fest && {zeit:zeiten[0]},von:ich.id,kreis:[ich.id,...gaeste],antworten:{},version:0,folge:0,erstellt:jetzt,geaendert:jetzt}
}

export function terminAendern(t,eingabe,konto,jetzt=Date.now()) {
  pruefe(t.kreis.includes(konto),404)
  const befehl=aenderung.safeParse(eingabe)
  pruefe(befehl.success)
  const b=befehl.data
  // Verschiedene Personen dürfen gleichzeitig antworten. Beim Festlegen zählen alle Antworten.
  const eigene=t.antworten[konto]??null
  const unveraendert=b.aktion==='antwort' && JSON.stringify(b.vorher)===JSON.stringify(eigene)
  pruefe(!t.abgesagt && (b.version===t.version || (unveraendert && b.version<t.version)),409)
  const neu={...t,erstellt:t.erstellt??t.geaendert,version:t.version+1}
  if (b.aktion==='antwort') {
    pruefe(!t.zeit && t.zeiten.some(z=>z>jetzt),409)
    pruefe(b.werte.length===t.zeiten.length)
    pruefe(t.zeiten.every((z,i)=>z<=jetzt || b.werte[i]!==null))
    neu.antworten={...t.antworten,[konto]:t.zeiten.map((z,i)=>z<=jetzt?eigene?.[i]??null:b.werte[i])}
    return neu
  }
  pruefe(t.von===konto,403)
  pruefe(!t.zeit || t.zeit+t.dauer*60000>jetzt,409)
  if (b.aktion==='absagen') neu.abgesagt=true
  else {
    pruefe(b.zeit>jetzt && b.zeit%60000===0)
    pruefe(t.zeit || t.zeiten.includes(b.zeit))
    pruefe(b.zeit!==t.zeit || JSON.stringify(b.ort)!==JSON.stringify(t.ort),409)
    neu.zeit=b.zeit
    neu.ort=b.ort
  }
  if (t.zeit) neu.folge++
  neu.geaendert=jetzt
  return neu
}

// Private Einladungen gehören weder in den gemeinsamen Arbeitsbereich noch in die MCP-Antwort.
export function lokaleTermine(db) {
  db.exec('CREATE TABLE IF NOT EXISTS termine(id TEXT PRIMARY KEY, inhalt TEXT NOT NULL)')
  const lesen=db.prepare('SELECT inhalt FROM termine WHERE id=?')
  const liste=db.prepare('SELECT inhalt FROM termine')
  const speichern=db.prepare('INSERT OR REPLACE INTO termine VALUES (?,?)')
  function holen(id,konto) {
    const zeile=lesen.get(id)
    const t=zeile && JSON.parse(zeile.inhalt)
    pruefe(t?.kreis.includes(konto),404)
    return t
  }
  return {holen,
    liste:konto=>liste.all().map(z=>JSON.parse(z.inhalt)).filter(t=>t.kreis.includes(konto)),
    schreiben(id,befehl,profil,daten,mitglieder) {
      db.exec('BEGIN IMMEDIATE')
      try {
        const t=id?terminAendern(holen(id,profil.id),befehl,profil.id):neuerTermin(befehl,profil,daten,mitglieder)
        if (!id && lesen.get(t.id)) {
          const alt=holen(t.id,profil.id)
          pruefe(alt.von===profil.id,409)
          db.exec('COMMIT')
          return alt
        }
        speichern.run(t.id,JSON.stringify(t))
        db.exec('COMMIT')
        return t
      } catch (fehler) {
        db.exec('ROLLBACK')
        throw fehler
      }
    }
  }
}

export function terminbrief(t,basis,organisator,vorschau=false) {
  const titel=t.abgesagt?'Abgesagt':!t.zeit?'Termin finden':t.folge?'Termin geändert':'Termin bestätigt'
  const video=t.zeit && !t.abgesagt && t.ort.art==='livekit'
  const ziel=basis+(video?'/os/konferenz/':'/os/termine/')+t.id
  const zeit=ms=>new Date(ms).toLocaleString('de-DE',{dateStyle:'full',timeStyle:'short',timeZone:'Europe/Berlin'})
  const einleitung=t.abgesagt?organisator+' hat das Treffen abgesagt.':t.zeit
    ?organisator+' hat den Termin festgelegt.':organisator+' möchte wissen, wann du Zeit hast.'
  const absaetze=t.abgesagt?[]:[
    ...t.zeit?[zeit(t.zeit)]:t.zeiten.map(zeit),
    t.dauer+' Minuten · Berliner Zeit',
    t.ort.art==='livekit'?'MITTE Video · Der Raum öffnet 15 Minuten vor Beginn.':t.ort.wert
  ]
  const label=video?'Zum Videoanruf':t.zeit||t.abgesagt?'Termin ansehen':'Verfügbarkeit angeben'
  const ende=fusszeile(basis,vorschau?'Vorschau. Diese E-Mail wurde nicht versendet.':
    'Du erhältst diese Nachricht als Gast eines Treffens in MITTE OS.')
  return {titel:titel+' · '+t.titel,
    text:[t.titel,einleitung,...absaetze,label+' → '+ziel,ende.text].join('\n\n'),
    html:mailvorlage({titel,rubrik:titel,ueberschrift:t.titel,einleitung,absaetze,aktion:{ziel,label},ende})}
}

export function terminVorschau(t,basis,organisator) {
  return terminbrief(t,basis,organisator,true).html
}

const datum=ms=>new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g,'')
const wert=s=>s.replace(/[\\;,]/g,'\\$&').replace(/\r?\n/g,'\\n')
// Kalenderzeilen dürfen auch bei Umlauten höchstens 75 Bytes lang sein.
function falten(s) {
  let zeile='',fertig=''
  for (const zeichen of s) {
    if (Buffer.byteLength(zeile+zeichen)>75) { fertig+=zeile+'\r\n'; zeile=' ' }
    zeile+=zeichen
  }
  return fertig+zeile
}
export function kalender(t,basis,mail) {
  pruefe(t.zeit,409)
  const ziel=basis+'/os/termine/'+t.id
  const ort=t.ort.art==='livekit'?basis+'/os/konferenz/'+t.id:t.ort.wert
  const absage=t.abgesagt
  pruefe(!/[\r\n]/.test(mail))
  return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//MITTE//Termine//DE',
    'METHOD:'+(absage?'CANCEL':'REQUEST'),'BEGIN:VEVENT','UID:'+t.id+'@mitte.de',
    'SEQUENCE:'+t.folge,'DTSTAMP:'+datum(t.geaendert),'DTSTART:'+datum(t.zeit),
    'DTEND:'+datum(t.zeit+t.dauer*60000),'SUMMARY:'+wert(t.titel),
    'ORGANIZER:mailto:updates@mitte.de','ATTENDEE;RSVP=FALSE:mailto:'+mail,
    'STATUS:'+(absage?'CANCELLED':'CONFIRMED'),'URL:'+ziel,
    ...absage?[]:['LOCATION:'+wert(ort),'DESCRIPTION:'+wert(ort+'\n'+ziel)],
    'END:VEVENT','END:VCALENDAR',''].map(falten).join('\r\n')
}
