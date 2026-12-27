import {faellig,vorschlagAendern,vorschlagAnsicht} from '../api/beschlussvorlagen.mjs'
import {sofortmail} from '../api/persoenlich.mjs'
import {sitzungPruefen,transaktion} from './daten.mjs'
import {pruefe} from './regeln.mjs'
import {hinweisPlanen} from './versandplan.mjs'

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
// Der Name im Eintrag kann veraltet sein. Zuständig ist, wem der Eintrag gehört.
const diskussion=(zeile,profil)=>({id:zeile.id,person:zeile.autor===profil.id?profil.name:'',
  verlauf:zeile.verlauf??[],vorstellung:!!zeile.vorstellung})
const felder="e.id,e.autor,e.inhalt->'verlauf' AS verlauf,e.zusatz->'vorstellung' AS vorstellung,e.inhalt->>'titel' AS titel"

async function personen(db) {
  const {rows}=await db.query('SELECT id,name FROM mitte.konto WHERE aktiv AND uid IS NOT NULL')
  return new Map(rows.map(k=>[k.id,k.name]))
}

export function beschlussvorlagenLesen(pool,profil) {
  return transaktion(pool,async db=>{
    const {rows}=await db.query(`SELECT ${felder},v.inhalt FROM mitte.beschlussvorlage v
      JOIN mitte.eintrag e ON e.bereich='fragen' AND e.id=v.id`)
    await sitzungPruefen(db,profil)
    const namen=await personen(db)
    return rows.map(z=>vorschlagAnsicht(z.inhalt,diskussion(z,profil),profil,namen))
  })
}

export function vorschlagSpeichern(pool,profil,id,befehl) {
  pruefe(uuid.test(id),404)
  return transaktion(pool,async db=>{
    // Dieselbe Sperre schützt auch das Festhalten einer Entscheidung. Eine Abstimmung
    // kann deshalb nicht gleichzeitig beginnen.
    const {rows:[zeile]}=await db.query(`SELECT ${felder} FROM mitte.eintrag e WHERE e.bereich='fragen' AND e.id=$1 FOR UPDATE`,[id])
    pruefe(zeile,404)
    await sitzungPruefen(db,profil)
    const {rows:[alt]}=await db.query('SELECT inhalt FROM mitte.beschlussvorlage WHERE id=$1',[id])
    const f=diskussion(zeile,profil), namen=await personen(db)
    const v=vorschlagAendern(alt?.inhalt,befehl,profil,f,namen)
    await db.query('INSERT INTO mitte.beschlussvorlage(id,inhalt) VALUES($1,$2) ON CONFLICT(id) DO UPDATE SET inhalt=EXCLUDED.inhalt',[id,v])
    // Stimmen stehen nicht im Protokoll. Dort zählt nur, wer den Ablauf verändert hat.
    if (befehl.aktion!=='stimme') await db.query('INSERT INTO mitte.protokoll(konto,aktion,ziel) VALUES($1,$2,$3)',
      [profil.id,'Vorschlag: '+befehl.aktion,id])
    return vorschlagAnsicht(v,f,profil,namen)
  })
}

// Jede fällige Überprüfung erinnert genau einmal, auch nach einem Neustart.
export function pruefungenErinnern(pool,versand,jetzt=Date.now()) {
  return transaktion(pool,async db=>{
    const {rows}=await db.query(`SELECT ${felder},v.inhalt FROM mitte.beschlussvorlage v
      JOIN mitte.eintrag e ON e.bereich='fragen' AND e.id=v.id
      WHERE jsonb_array_length(v.inhalt->'pruefungen')>0 FOR UPDATE OF v SKIP LOCKED`)
    let anzahl=0
    for (const z of rows) {
      const p=faellig(z.inhalt,{verlauf:z.verlauf??[]},jetzt)
      if (!p) continue
      const {rows:[k]}=await db.query("SELECT mail,persoenlich->'mail' AS einstellungen FROM mitte.konto WHERE id=$1 AND aktiv AND uid IS NOT NULL",[p.verantwortlich])
      p.erinnert=jetzt
      await db.query('UPDATE mitte.beschlussvorlage SET inhalt=$2 WHERE id=$1',[z.id,z.inhalt])
      if (!k) continue
      const senden=versand.erlaubt(k.mail) && sofortmail('pruefung',{mail:k.einstellungen})
      await hinweisPlanen(db,{konto:p.verantwortlich,art:'pruefung',ziel:'entscheidung/'+z.id,
        kontext:{autor:p.person,typ:'pruefung',objekt:'Entscheidung',titel:z.titel,ergebnis:z.verlauf.at(-1).ergebnis,text:'Erwartet war: '+p.erwartet}},senden,false)
      anzahl++
    }
    if (anzahl) await db.query('UPDATE mitte.stand SET version=version+1')
    return anzahl
  })
}
