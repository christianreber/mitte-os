import {createHash} from 'node:crypto'

// Wird innerhalb der durch mitte.stand serialisierten Änderung aufgerufen.
export async function hinweisPlanen(db,{konto,art,ziel,kontext},senden,mitPlan) {
  const einzeln=aktiv=>db.query('INSERT INTO mitte.hinweis(konto,art,ziel,status,kontext) VALUES($1,$2,$3,$4,$5)',
    [konto,art,ziel,aktiv?'offen':'vorschau',aktiv?kontext:null])
  if (!senden || !mitPlan) return einzeln(senden)
  let gespraech=null
  if (art==='erwaehnung') gespraech=ziel.split('?')[0]
  if (art==='direkt') {
    const {rows:[m]}=await db.query(`SELECT autor,empfang,weitere FROM mitte.eintrag
      WHERE bereich='nachrichten' AND id=$1 AND autor=$2 AND (empfang=$3 OR $3=ANY(weitere))`,
      [kontext.nachricht,kontext.autor,konto])
    if (!m) return einzeln(false)
    const gruppe=[m.autor,m.empfang,...(m.weitere||[])].sort((a,b)=>a-b).join(',')
    gespraech=createHash('sha256').update(gruppe).digest('hex')
  }
  let bis=null
  if (gespraech) {
    // Die erste Mail geht sofort raus. Nur den noch unversendeten Sammelauftrag
    // aktualisieren, nie einen bereits laufenden Versand oder einen Wiederholungsversuch.
    const {rows:[fenster]}=await db.query(`SELECT id,sammeln_bis::text AS ende,kontext ? 'anzahl' AS gebuendelt
      FROM mitte.hinweis WHERE konto=$1 AND art=$2 AND gespraech=$3 AND sammeln_bis>now()
      ORDER BY id DESC LIMIT 1 FOR UPDATE`,[konto,art,gespraech])
    bis=fenster?.ende
    if (fenster?.gebuendelt) {
      const r=await db.query(`UPDATE mitte.hinweis SET kontext=$2::jsonb ||
        jsonb_build_object('anzahl',(kontext->>'anzahl')::integer+1,'sammelziel',$3::text)
        WHERE id=$1 AND status='offen' AND versuche=0`,[fenster.id,kontext,ziel])
      if (r.rowCount) return einzeln(false)
    }
  }
  const {rows:[{voll}]}=await db.query(`SELECT count(*)>=100 AS voll FROM mitte.hinweis
    WHERE ausloeser=$1 AND zeit>now()-interval '1 hour'`,[kontext.autor])
  if (voll) return einzeln(false)
  await db.query(`INSERT INTO mitte.hinweis(konto,art,ziel,status,kontext,ausloeser,gespraech,sammeln_bis,ab)
    VALUES($1,$2,$3,'offen',$4,$5,$6,CASE WHEN $6::text IS NOT NULL THEN
      coalesce($7::timestamptz,now()+interval '5 minutes') END,coalesce($7::timestamptz,now()))`,
    [konto,art,ziel,bis?{...kontext,anzahl:1}:kontext,kontext.autor,gespraech,bis??null])
}
