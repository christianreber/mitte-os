import {GithubFehler,prAdresse} from '../api/github.mjs'
import {botAntwort,ortErreichbar} from './bots.mjs'
import {transaktion} from './daten.mjs'

const minute=60*1000,stunde=60*minute,tag=24*stunde

// 10 Karma je gemergtem Pull Request. Aus einer Diskussion kommen 2 je Stimme dafür hinzu, höchstens 20.
export function prKarma(stimmen=0) {
  const bonus=Math.min(20,2*stimmen)
  return {grund:10,bonus,punkte:10+bonus}
}

// Am ersten Tag alle 10 Minuten, zwei Wochen lang stündlich, danach täglich. Nach 90 Tagen endet die Suche.
export function prAbstand(alter) {
  return alter<tag?10*minute:alter<14*tag?stunde:alter<90*tag?tag:null
}

export const karmaBereit=async db=>(await db.query("SELECT to_regclass('mitte.bot_pr') IS NOT NULL AS bereit")).rows[0].bereit

// „ausgeloest“ nennt immer die letzte Person. Karma erhält, wer den Bot im Gespräch zuerst beauftragt hat.
// Ersetzt der Dienst eine abgelaufene Sitzung, bleibt es bei dieser Person.
export async function auftraggeberMerken(db,sitzung,konto,vorgaenger=null) {
  if (!await karmaBereit(db)) return
  await db.query(`UPDATE mitte.bot_sitzung SET auftraggeber=CASE WHEN $3::uuid IS NULL THEN $2::int
    ELSE (SELECT auftraggeber FROM mitte.bot_sitzung WHERE id=$3) END WHERE id=$1`,[sitzung,konto,vorgaenger])
}

// Der erste Vorgang, der einen Pull Request nennt, legt fest, wer das Karma erhält.
export async function prVormerken(db,sitzung,links) {
  const adressen=[...new Set(links.map(prAdresse).filter(Boolean))]
  if (!adressen.length || !await karmaBereit(db)) return
  await db.query(`INSERT INTO mitte.bot_pr(adresse,sitzung,konto)
    SELECT a,s.id,k.id FROM mitte.bot_sitzung s
      LEFT JOIN mitte.eintrag e ON e.bereich='fragen' AND e.id=s.diskussion
      JOIN mitte.konto k ON k.id=CASE WHEN s.diskussion IS NULL THEN s.auftraggeber ELSE e.autor END AND k.aktiv AND k.bot IS NULL
      CROSS JOIN unnest($2::text[]) a
    WHERE s.id=$1 ON CONFLICT DO NOTHING`,[sitzung,adressen])
}

// Nur Summen. Links zu Pull Requests aus privaten Gesprächen bleiben bei den Beteiligten.
export async function karmaErgaenzen(db,konten) {
  if (!await karmaBereit(db)) return
  const {rows}=await db.query('SELECT konto,sum(punkte)::int AS punkte,count(*)::int AS anzahl FROM mitte.bot_pr WHERE punkte>0 GROUP BY konto')
  const summen=new Map(rows.map(({konto,...summe})=>[konto,summe]))
  for (const k of konten) if (summen.has(k.konto)) k.prKarma=summen.get(k.konto)
}

// Was noch nicht gemergt ist, verfällt mit dem Konto und mit seinen privaten Gesprächen.
export async function karmaKontoVerlassen(db,konto) {
  if (!await karmaBereit(db)) return
  await db.query(`DELETE FROM mitte.bot_pr WHERE stand<>'gemergt' AND (konto=$1 OR
    sitzung IN (SELECT id FROM mitte.bot_sitzung WHERE kreis @> ARRAY[$1::int]))`,[konto])
}

// Wie beim Karma aus Stimmen zählt die eigene Stimme nicht mit.
async function stimmenDafuer(db,diskussion) {
  const {rows:[e]}=await db.query("SELECT autor,bezuege,inhalt->'zustimmung' AS dafuer FROM mitte.eintrag WHERE bereich='fragen' AND id=$1",[diskussion])
  return new Set((e?.dafuer??[]).map(name=>e.bezuege?.[name]??name).filter(k=>k!==e.autor)).size
}

export function karmadienst(pool,abfragen,{takt=minute}={}) {
  // Gutschrift, Beitrag und Merkmal gehören zusammen. Ein zweiter Lauf findet nichts mehr zu tun.
  function gutschreiben(adresse) {
    return transaktion(pool,async db=>{
      await db.query('SELECT version FROM mitte.stand FOR UPDATE')
      const {rows:[p]}=await db.query(`SELECT p.konto,s.bot,s.kreis,s.diskussion FROM mitte.bot_pr p
        JOIN mitte.bot_sitzung s ON s.id=p.sitzung WHERE p.adresse=$1 AND p.stand<>'gemergt' FOR UPDATE OF p`,[adresse])
      if (!p) return
      const {rows:[k]}=await db.query('SELECT id,name FROM mitte.konto WHERE id=$1 AND aktiv AND bot IS NULL',[p.konto])
      const stimmen=p.diskussion?await stimmenDafuer(db,p.diskussion):0
      const {grund,bonus,punkte}=prKarma(stimmen)
      await db.query("UPDATE mitte.bot_pr SET stand='gemergt',punkte=$2,stimmen=$3,gemergt_am=now(),naechste=NULL WHERE adresse=$1",
        [adresse,k?punkte:0,stimmen])
      if (!k) return
      if (await ortErreichbar(db,p)) {
        const name=k.name.replace(/[\[\]\\]/g,'\\$&')
        const [,repo,nr]=/github\.com\/(.+)\/pull\/(\d+)$/.exec(adresse)
        await botAntwort(db,p.bot,p,`PR gemergt: [${repo}#${nr}](${adresse})\n\n**+${punkte} Karma** für [@${name}](/os/mitglieder/${k.id})`+
          (bonus?`: ${grund} für den Merge und ${bonus} für ${stimmen} ${stimmen===1?'Stimme':'Stimmen'} zur Diskussion`+
            (bonus<2*stimmen?' (Höchstwert)':''):'')+'.')
      }
      await db.query('UPDATE mitte.stand SET version=version+1')
    })
  }

  let lauf,uhr,pause=0
  async function einzeln({adresse,angelegt}) {
    let stand,abstand=prAbstand(Date.now()-angelegt)
    try { stand=await abfragen(adresse) }
    catch (e) {
      if (!(e instanceof GithubFehler)) throw e
      console.warn('Karma: Pull Request nicht lesbar.',e.status)
      if (e.warten) { pause=Date.now()+e.warten*1000; return }
      abstand&&=Math.max(abstand,stunde)
    }
    if (stand==='gemergt') return gutschreiben(adresse)
    // Auch ein geschlossener Pull Request kann wieder geöffnet und später gemergt werden.
    await pool.query("UPDATE mitte.bot_pr SET stand=coalesce($2,stand),naechste=now()+$3*interval '1 millisecond' WHERE adresse=$1 AND stand<>'gemergt'",
      [adresse,stand??null,abstand])
  }
  async function runde() {
    if (Date.now()<pause || !await karmaBereit(pool)) return 0
    // Die verschobene Frist hält andere Instanzen fern. Nach einem Absturz ist der Eintrag wieder an der Reihe.
    const {rows}=await pool.query(`UPDATE mitte.bot_pr SET naechste=now()+interval '10 minutes' WHERE adresse IN (
      SELECT adresse FROM mitte.bot_pr WHERE naechste<=now() ORDER BY naechste LIMIT 5 FOR UPDATE SKIP LOCKED) RETURNING adresse,angelegt`)
    for (const p of rows) {
      if (Date.now()<pause) break
      await einzeln(p).catch(e=>console.error('Karma: Vorgang unterbrochen.',e.name,e.code??''))
    }
    return rows.length
  }
  function pruefen() {
    lauf??=runde().catch(e=>{ console.error('Karma: Datenbank nicht erreichbar.',e.code??e.name); return 0 }).finally(()=>{lauf=null})
    return lauf
  }
  return {pruefen,
    starten() { uhr??=setInterval(()=>void pruefen(),takt).unref() },
    async stoppen() { clearInterval(uhr); uhr=null; await lauf }}
}
