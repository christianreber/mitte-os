import {z} from 'zod'

const text=(min,max)=>z.string().trim().min(min).max(max)
const zeit=z.number().int().positive().max(8640000000000000)
const nummer=z.number().int().positive()
const konto=z.number().int().positive()
const vorlage={ziel:text(1,2000),aenderung:text(1,20000),ergebnis:text(1,2000),alternativen:text(0,5000),
  quellen:z.array(z.url({protocol:/^https?$/}).max(500)).max(20)}
const befehle=z.discriminatedUnion('aktion',[
  z.strictObject({aktion:z.literal('fassung'),...vorlage,bisher:z.number().int().nonnegative(),grund:text(0,5000),
    eingearbeitet:z.array(nummer).max(100)}),
  z.strictObject({aktion:z.literal('punkt'),id:z.uuid(),fassung:nummer,art:z.enum(['argument','einwand','aenderung']),inhalt:text(1,5000)}),
  z.strictObject({aktion:z.literal('antwort'),punkt:nummer,grund:text(1,5000)}),
  z.strictObject({aktion:z.literal('abstimmung'),fassung:nummer,kreis:z.array(konto).min(2).max(5000),frist:zeit,
    mehrheit:z.enum(['einfach','zweidrittel']),beteiligung:z.number().int().min(0).max(100),ohneNamen:z.boolean()}),
  z.strictObject({aktion:z.literal('stimme'),abstimmung:nummer,wahl:z.enum(['ja','nein','enthaltung']),vorher:z.enum(['ja','nein','enthaltung']).nullable()}),
  z.strictObject({aktion:z.literal('abbruch'),abstimmung:nummer,grund:text(1,2000)}),
  z.strictObject({aktion:z.literal('pruefung'),bisher:z.number().int().nonnegative(),verantwortlich:konto,erwartet:text(1,2000),termin:zeit}),
  z.strictObject({aktion:z.literal('bericht'),pruefung:nummer,wirkung:text(1,10000),bewertung:z.enum(['erreicht','teilweise','verfehlt']),neubewertung:z.boolean()})
])

export function pruefen(ok,status=400) {
  if (!ok) throw Object.assign(new Error('Vorschlag konnte nicht verarbeitet werden.'),{status})
}
export const waehrendAbstimmung='Zu dieser Diskussion läuft eine Abstimmung. Bis zu ihrem Ende bleibt die Diskussion offen.'
export const vorschlagsort=pfad=>/^\/api\/beschlussvorlagen(?:\/([a-z0-9-]{1,80}))?$/.exec(pfad)

const ende=f=>f.verlauf.at(-1)
const beschlossen=f=>!!ende(f)?.ergebnis
const geschlossen=f=>!!(ende(f)?.ergebnis || ende(f)?.abgeschlossen)
export const laeuft=(v,jetzt=Date.now())=>{
  const a=v?.abstimmungen.at(-1)
  return !!a && !a.abbruch && a.frist>jetzt
}
// Eine Prüfung gilt nur für den Beschluss, zu dem sie geplant wurde.
const offenePruefung=(v,f)=>{
  const p=v.pruefungen.at(-1)
  return beschlossen(f) && p && !p.bericht && p.beschluss===f.verlauf.length?p:null
}

export function auswerten({kreis,stimmen,mehrheit,beteiligung}) {
  const zahl={ja:0,nein:0,enthaltung:0}
  for (const wahl of Object.values(stimmen)) zahl[wahl]++
  const abgegeben=zahl.ja+zahl.nein+zahl.enthaltung
  // Enthaltungen zählen für die Beteiligung, aber nicht für die Mehrheit.
  const genug=abgegeben>0 && abgegeben*100>=beteiligung*kreis.length
  const mehr=mehrheit==='zweidrittel'?zahl.ja>0 && zahl.ja*3>=(zahl.ja+zahl.nein)*2:zahl.ja>zahl.nein
  return {...zahl,ausgang:!genug?'beteiligung':mehr?'angenommen':'abgelehnt'}
}

// Jede Änderung ergänzt den Verlauf. Texte, Stimmen und Fristen früherer Schritte bleiben erhalten.
export function vorschlagAendern(alt,wert,profil,f,aktive,jetzt=Date.now()) {
  pruefen(!profil.freigabe,403)
  const eingabe=befehle.safeParse(wert)
  pruefen(eingabe.success)
  const b=eingabe.data, ich=profil.id
  pruefen(!f.vorstellung)
  const v=structuredClone(alt??{id:f.id,fassungen:[],punkte:[],abstimmungen:[],pruefungen:[]})
  const neueste=v.fassungen.length
  const leitet=profil.verwaltung || f.person===profil.name || v.fassungen[0]?.person===ich
  const schritt={person:ich,zeit:jetzt}
  if (b.aktion==='pruefung' || b.aktion==='bericht') pruefen(beschlossen(f),409)
  else pruefen(!geschlossen(f),409)
  if (b.aktion==='fassung') {
    // Den ersten Vorschlag darf jedes Mitglied machen, danach gilt die Zuständigkeit.
    pruefen(!neueste || leitet,403)
    pruefen(b.bisher===neueste && !laeuft(v,jetzt),409)
    pruefen(neueste?b.grund:!b.grund && !b.eingearbeitet.length)
    pruefen(new Set(b.eingearbeitet).size===b.eingearbeitet.length)
    const {aktion,bisher,eingearbeitet,grund,...inhalt}=b
    v.fassungen.push({...schritt,...inhalt,...neueste && {grund}})
    for (const nr of eingearbeitet) {
      const p=v.punkte[nr-1]
      pruefen(p)
      pruefen(!p.antwort,409)
      p.antwort={...schritt,fassung:neueste+1}
    }
    return v
  }
  if (b.aktion==='punkt') {
    pruefen(neueste,404)
    const doppelt=v.punkte.find(p=>p.id===b.id)
    // Nach einem Netzfehler darf derselbe Punkt noch einmal ankommen.
    if (doppelt) {
      pruefen(doppelt.person===ich && doppelt.inhalt===b.inhalt && doppelt.art===b.art,409)
      return v
    }
    pruefen(b.fassung===neueste,409)
    const {aktion,...punkt}=b
    v.punkte.push({...schritt,...punkt})
    return v
  }
  if (b.aktion==='antwort') {
    const p=v.punkte[b.punkt-1]
    pruefen(p,404)
    pruefen(leitet,403)
    pruefen(!p.antwort,409)
    p.antwort={...schritt,grund:b.grund}
    return v
  }
  if (b.aktion==='abstimmung') {
    pruefen(neueste,404)
    pruefen(leitet,403)
    pruefen(b.fassung===neueste && !laeuft(v,jetzt),409)
    pruefen(b.frist>jetzt && new Set(b.kreis).size===b.kreis.length && b.kreis.every(id=>aktive.has(id)))
    const {aktion,...vorgabe}=b
    v.abstimmungen.push({...schritt,...vorgabe,stimmen:{}})
    return v
  }
  if (b.aktion==='stimme' || b.aktion==='abbruch') {
    const a=v.abstimmungen[b.abstimmung-1]
    pruefen(a,404)
    pruefen(b.aktion==='stimme'?a.kreis.includes(ich):leitet,403)
    pruefen(b.abstimmung===v.abstimmungen.length && laeuft(v,jetzt),409)
    if (b.aktion==='abbruch') a.abbruch={...schritt,grund:b.grund}
    else {
      const bisher=a.stimmen[ich]??null
      pruefen(bisher===b.vorher || bisher===b.wahl,409)
      a.stimmen[ich]=b.wahl
    }
    return v
  }
  if (b.aktion==='pruefung') {
    pruefen(leitet,403)
    pruefen(b.bisher===v.pruefungen.length,409)
    pruefen(b.termin>jetzt && aktive.has(b.verantwortlich))
    const offen=offenePruefung(v,f)
    if (offen) offen.ersetzt=true
    const {aktion,bisher,...plan}=b
    v.pruefungen.push({...schritt,...plan,beschluss:f.verlauf.length})
    return v
  }
  const p=v.pruefungen[b.pruefung-1]
  pruefen(p,404)
  pruefen(p.verantwortlich===ich || profil.verwaltung,403)
  pruefen(p===offenePruefung(v,f),409)
  const {aktion,pruefung,...bericht}=b
  p.bericht={...schritt,...bericht}
  return v
}

// Zwischenstände könnten andere beeinflussen. Bis zur Frist zeigt der Dienst nur die Beteiligung.
// Wer nur seine eigene Stimme kennt, erhält auch bei verborgenen Namen keine fremde Auswahl.
export function vorschlagAnsicht(v,f,profil,namen,jetzt=Date.now()) {
  const ich=profil.id
  const wer=id=>({konto:id,name:namen.get(id)??null})
  const mitPerson=({person,...e})=>({...e,person:wer(person)})
  return {id:v.id,leitet:!!(profil.verwaltung || f.person===profil.name || v.fassungen[0]?.person===ich),
    fassungen:v.fassungen.map(mitPerson),
    punkte:v.punkte.map(({id,antwort,...p})=>({...mitPerson(p),...antwort && {antwort:mitPerson(antwort)}})),
    abstimmungen:v.abstimmungen.map(({stimmen,kreis,abbruch,...a})=>{
      const beendet=!!abbruch || a.frist<=jetzt
      const fertig=beendet && !abbruch
      return {...mitPerson(a),kreis:kreis.map(wer),beendet,...abbruch && {abbruch:mitPerson(abbruch)},
        abgegeben:Object.keys(stimmen).length,darf:!profil.freigabe && kreis.includes(ich),eigene:stimmen[ich]??null,
        ...fertig && {ergebnis:auswerten({...a,kreis,stimmen})},
        ...fertig && !a.ohneNamen && {stimmen:Object.entries(stimmen).map(([id,wahl])=>({...wer(Number(id)),wahl}))}}
    }),
    pruefungen:v.pruefungen.map(({bericht,verantwortlich,...p},i)=>({...mitPerson(p),verantwortlich:wer(verantwortlich),
      offen:offenePruefung(v,f)===v.pruefungen[i],...bericht && {bericht:mitPerson(bericht)}}))}
}

// Fällige Prüfungen, an die noch niemand erinnert wurde.
export function faellig(v,f,jetzt=Date.now()) {
  const p=offenePruefung(v,f)
  return p && !p.erinnert && p.termin<=jetzt?p:null
}

export function lokaleBeschlussvorlagen(db) {
  db.exec('CREATE TABLE IF NOT EXISTS beschlussvorlagen(id TEXT PRIMARY KEY, inhalt TEXT NOT NULL)')
  const lesen=db.prepare('SELECT inhalt FROM beschlussvorlagen WHERE id=?')
  const alle=db.prepare('SELECT inhalt FROM beschlussvorlagen')
  const speichern=db.prepare('INSERT OR REPLACE INTO beschlussvorlagen VALUES (?,?)')
  const namen=mitglieder=>new Map(mitglieder.map(k=>[k.konto,k.name]))
  return {
    liste:(fragen,profil,mitglieder)=>alle.all().map(z=>JSON.parse(z.inhalt)).flatMap(v=>{
      const f=fragen.find(f=>f.id===v.id)
      return f?[vorschlagAnsicht(v,f,profil,namen(mitglieder))]:[]
    }),
    laeuft:id=>{
      const zeile=lesen.get(id)
      return !!zeile && laeuft(JSON.parse(zeile.inhalt))
    },
    schreiben(id,befehl,fragen,profil,mitglieder) {
      const f=fragen.find(f=>f.id===id)
      pruefen(f,404)
      const zeile=lesen.get(id)
      const personen=namen(mitglieder)
      const v=vorschlagAendern(zeile && JSON.parse(zeile.inhalt),befehl,profil,f,personen)
      speichern.run(id,JSON.stringify(v))
      return vorschlagAnsicht(v,f,profil,personen)
    }
  }
}
