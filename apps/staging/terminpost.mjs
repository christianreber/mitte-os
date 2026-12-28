import {createHmac,randomUUID,timingSafeEqual} from 'node:crypto'
import {z} from 'zod'
import {kalender,teilnahmeSetzen,terminbrief} from '../api/termine.mjs'
import {pruefe} from './regeln.mjs'
import {transaktion} from './daten.mjs'

const antwortFehlt=(t,id)=>t.zeiten.some((z,i)=>z>Date.now() && !t.antworten[id]?.[i])

// Nur die jüngste Einladung je Termin zählt.
// Termine ohne ausdrücklichen Versandauftrag bleiben auch nach der Freischaltung still.
export function planeTerminpost(termin,aktiv,alt) {
  delete termin.post
  delete termin.statusAb
  delete termin.kalenderstand
  if (!aktiv) return
  if (termin.zeit && !termin.abgesagt) termin.kalenderstand=termin.geaendert
  const nurGaeste=alt && !termin.abgesagt && alt.zeit===termin.zeit && alt.folge===termin.folge &&
    alt.vorschlagsversion===termin.vorschlagsversion
  // Nach geänderten Vorschlägen nur Gäste anschreiben, denen noch eine Antwort fehlt.
  const suche=alt && !termin.zeit && !termin.abgesagt
  const offen=termin.kreis.filter(id=>(termin.zeit || id!==termin.von) &&
    (!suche || nurGaeste || antwortFehlt(termin,id)) &&
    (!nurGaeste || id===termin.von || !alt.kreis.includes(id) || alt.post?.offen.includes(id)))
  // Wer noch auf die erste Einladung wartet, bekommt weiterhin diese.
  const zeitwechsel=suche?offen.filter(id=>alt.kreis.includes(id) &&
    (!alt.post?.offen.includes(id) || alt.post.zeitwechsel?.includes(id))):[]
  // Absagen enthalten ausschließlich den bisher bekannten Zeitpunkt, nie neue Termindaten.
  const absagen={...alt?.post?.absagen}
  for (const id of termin.kreis) delete absagen[id]
  if (alt?.zeit) for (const id of alt.kreis) {
    if (!termin.kreis.includes(id)) absagen[id]={zeit:alt.zeit,folge:termin.kalenderNr??termin.folge}
  }
  offen.push(...Object.keys(absagen).map(Number))
  if (offen.length) termin.post={offen,ab:Date.now(),versuch:0,absagen,...nurGaeste && termin.zeit && {aktualisierung:true},
    ...zeitwechsel.length && {zeitwechsel}}
}

// Kurz aufeinanderfolgende Antworten nur für die Organisation bündeln.
// Ein bereits beanspruchter Versand darf später eingegangene Antworten nicht löschen.
export function planeAntwortpost(neu,alt,konto) {
  if (!alt.kalenderstand || neu.teilnahmen?.[konto]?.wahl===alt.teilnahmen?.[konto]?.wahl) return
  neu.statusAb??=Date.now()+30000
}

export function ohnePost({post,statusAb,live,ausgeblendet,...termin}) {
  return termin
}

// Die individuelle Antwortadresse bleibt bei Verschiebungen und Absagen stabil.
// Die Zustellung an diese Adresse allein berechtigt nicht zur Änderung eines Termins.
export function kalenderweg(t,konto,mail,geheimnis,basis) {
  if (!t.zeit || !geheimnis || geheimnis.length<32) return
  const domain=basis.startsWith('http://127.0.0.1:')?'antwort.example.org':'antwort.mitte.de'
  const kennung=createHmac('sha256',geheimnis).update(JSON.stringify(['termin',t.id,konto,mail.toLowerCase()])).digest('hex').slice(0,48)
  return (basis==='https://mitte.de'?'l-':'t-')+kennung+'@'+domain
}

const rueckmeldung=z.strictObject({
  art:z.literal('termin'),id:z.uuid(),von:z.email(),ziel:z.email(),folge:z.number().int().nonnegative(),
  wahl:z.enum(['ja','vielleicht','nein']),zeit:z.number().int(),stand:z.number().int().positive()
})

export async function kalenderpost(pool,post,geheimnis,basis) {
  pruefe(geheimnis?.length>=32 && typeof post?.daten==='string' && typeof post.signatur==='string' &&
    /^[a-f0-9]{64}$/.test(post.signatur),403)
  const erwartet=createHmac('sha256',geheimnis).update(post.daten).digest()
  pruefe(timingSafeEqual(erwartet,Buffer.from(post.signatur,'hex')),403)
  const m=rueckmeldung.parse(JSON.parse(post.daten))
  const jetzt=Date.now()
  pruefe(Math.abs(jetzt-m.zeit)<300000 && m.stand<=jetzt+300000,403)
  await transaktion(pool,async db=>{
    const {rows:[zeile]}=await db.query('SELECT inhalt FROM mitte.termin WHERE id=$1 FOR UPDATE',[m.id])
    const t=zeile?.inhalt
    pruefe(t && !!t.live===(basis==='https://mitte.de'),404)
    const {rows:[gast]}=await db.query('SELECT id FROM mitte.konto WHERE mail=$1 AND aktiv AND uid IS NOT NULL AND id=ANY($2::int[])',[m.von,t.kreis])
    pruefe(gast && kalenderweg(t,gast.id,m.von,geheimnis,basis)===m.ziel,403)
    // Wiederholte, überholte und verspätete Zustellungen sind bereits erledigt.
    if (t.von===gast.id || !t.zeit || t.abgesagt || m.folge!==(t.einladungen?.[gast.id]??t.folge) || t.zeit+t.dauer*60000<=jetzt ||
        m.stand<Math.floor((t.terminstand??t.geaendert)/1000)*1000) return
    // Die persönliche Folge wurde oben geprüft. Später Eingeladene haben eine eigene Nummer.
    const neu=teilnahmeSetzen(t,gast.id,m.wahl,t.folge,jetzt,m.stand)
    planeAntwortpost(neu,t,gast.id)
    if (neu!==t) await db.query('UPDATE mitte.termin SET inhalt=$2 WHERE id=$1',[t.id,neu])
  })
}

async function beanspruchen(pool,live) {
  return transaktion(pool,async db=>{
    const {rows:[zeile]}=await db.query(`SELECT inhalt FROM mitte.termin
      WHERE (inhalt ? 'post' OR inhalt ? 'statusAb') AND COALESCE((inhalt->>'live')::boolean,false)=$2
        AND COALESCE(inhalt#>>'{post,ab}',inhalt->>'statusAb')::bigint<=$1
      ORDER BY COALESCE(inhalt#>>'{post,ab}',inhalt->>'statusAb')::bigint LIMIT 1 FOR UPDATE SKIP LOCKED`,[Date.now(),live])
    if (!zeile) return
    const t=zeile.inhalt
    t.post??={offen:[t.von],aktualisierung:true,versuch:0}
    const post=t.post
    const [ziel]=post.offen
    if (ziel===t.von && t.statusAb!==undefined) {
      delete t.statusAb
      // Dieselbe UID und SEQUENCE, aber ein neuer Zeitstempel für die Statusänderung.
      t.kalenderstand=Math.max(Date.now(),t.kalenderstand+1000)
    }
    post.kennung=randomUUID()
    post.ab=Date.now()+180000
    post.versuch++
    await db.query('UPDATE mitte.termin SET inhalt=$2 WHERE id=$1',[t.id,t])
    const {rows:[gast]}=await db.query(`SELECT g.mail,v.name
      FROM mitte.konto g JOIN mitte.konto v ON v.id=$2
      WHERE g.id=$1 AND g.aktiv AND g.uid IS NOT NULL AND v.uid IS NOT NULL AND (v.aktiv OR $3)
      AND COALESCE(g.persoenlich#>'{mail,termin}','true'::jsonb)='true'::jsonb`,[ziel,t.von,!!t.abgesagt])
    const entfernt=post.absagen?.[ziel]
    if (entfernt && !t.kreis.includes(ziel)) {
      return {t:{...t,...entfernt,abgesagt:true},ziel,gast,entfernt:true}
    }
    const personen=gast && ziel===t.von && t.zeit && !t.abgesagt
      ?(await db.query('SELECT id,name,mail FROM mitte.konto WHERE id=ANY($1::int[]) AND aktiv AND uid IS NOT NULL',[t.kreis])).rows:[]
    return {t,ziel,personen,gast:t.kreis.includes(ziel) && (t.zeit || ziel!==t.von) && gast}
  })
}

export function terminpost(pool,versand,basis,geheimnis) {
  let lauf,erneut
  async function leeren() {
    do {
      erneut=false
      if (!versand.produktiv()) return
      const eintrag=await beanspruchen(pool,basis==='https://mitte.de')
      if (!eintrag) continue
      erneut=true
      const {t,gast,ziel}=eintrag
      const post=t.post
      let fehlgeschlagen=false
      const aktuell=t.abgesagt || (t.zeit?t.zeit+t.dauer*60000:t.zeiten.at(-1))>Date.now()
      // Seit dem Einreihen kann der Gast bereits alles beantwortet haben.
      const zeitwechsel=post.zeitwechsel?.includes(ziel)
      if (gast && aktuell && (!zeitwechsel || antwortFehlt(t,ziel)) && versand.erlaubt(gast.mail)) {
        try {
          const brief=terminbrief(t,basis,gast.name,false,ziel===t.von,eintrag.entfernt,ziel===t.von && post.aktualisierung,zeitwechsel)
          const antwort=kalenderweg(t,ziel,gast.mail,geheimnis,basis)
          await versand.senden(gast.mail,brief.titel,brief.text,brief.html,{
            hinweis:true,antwort,kalender:t.zeit?kalender(t,basis,gast.mail,ziel,antwort,false,eintrag.personen):undefined
          })
        } catch (fehler) {
          fehlgeschlagen=true
          const status=fehler?.$metadata?.httpStatusCode
          console.error('Terminmail konnte nicht zugestellt werden.',post.versuch,
            Number.isInteger(status)?'SES '+status:'Kein Statuscode')
        }
      }
      post.ab=Date.now()
      if (fehlgeschlagen && post.versuch<5) post.ab+=30000*post.versuch
      else {
        post.offen.shift()
        if (post.absagen) delete post.absagen[ziel]
        post.versuch=0
      }
      // Weder parallele Antworten noch eine neue Terminversion überschreiben.
      await pool.query(`UPDATE mitte.termin SET inhalt=CASE WHEN $3::jsonb IS NULL
        THEN inhalt-'post' ELSE jsonb_set(inhalt,'{post}',$3::jsonb) END
        WHERE id=$1 AND inhalt#>>'{post,kennung}'=$2`,
        [t.id,post.kennung,post.offen.length?JSON.stringify(post):null])
    } while (erneut)
  }
  function anstossen() {
    erneut=true
    lauf??=leeren().catch(()=>console.error('Terminpost vorübergehend nicht erreichbar.')).finally(()=>{lauf=null})
    return lauf
  }
  anstossen.warten=()=>lauf
  return anstossen
}
