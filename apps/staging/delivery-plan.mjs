import {createHash} from 'node:crypto'
import {digestKinds,digestMinutes,collect} from '../api/digest-mail.mjs'

// A new discussion reaches the whole group. Per person, at most three topics per
// hour count for this, independent of the quota for individual notifications. The
// lock on mitte.stand applies to the check and all recipients together.
export async function planDiscussion(db,{ziel: target,kontext: context,konten: accounts,versand: delivery},withPlan) {
  if (!withPlan || !delivery.includes(true)) {
    return db.query(`INSERT INTO mitte.hinweis(konto,art,ziel)
      SELECT konto,'diskussion',$2 FROM unnest($1::int[]) AS k(konto)`,[accounts,target])
  }
  await db.query(`WITH grenze AS (
      SELECT count(DISTINCT ziel)<3 AS frei FROM mitte.hinweis
      WHERE ausloeser=$1 AND art='diskussion' AND zeit>now()-interval '1 hour'
    )
    INSERT INTO mitte.hinweis(konto,art,ziel,status,kontext,ausloeser)
    SELECT konto,'diskussion',$2,CASE WHEN senden AND frei THEN 'offen' ELSE 'vorschau' END,
      CASE WHEN senden AND frei THEN $3::jsonb END,CASE WHEN senden AND frei THEN $1::integer END
    FROM unnest($4::int[],$5::boolean[]) AS k(konto,senden) CROSS JOIN grenze`,
    [context.autor,target,context,accounts,delivery])
}

async function quotaFull(db,author) {
  const {rows:[{voll: full}]}=await db.query(`SELECT count(*)>=100 AS voll FROM mitte.hinweis
    WHERE ausloeser=$1 AND art<>'diskussion' AND zeit>now()-interval '1 hour'`,[author])
  return full
}

// Batch replies and changes across all topics per person. The first mail goes out
// immediately, after that at most one per period. It keeps running even after a
// digest mail. Only after a quiet phase does the next news item arrive immediately
// again.
async function planExchange(db,{konto: account,art: kind,ziel: target,kontext: context},single) {
  const {rows:[view]}=await db.query(`SELECT id,sammeln_bis::text AS ende,kontext->'sammlung' AS sammlung
    FROM mitte.hinweis WHERE konto=$1 AND art=ANY($2) AND gespraech='austausch' AND sammeln_bis>now()
    ORDER BY id DESC LIMIT 1 FOR UPDATE`,[account,digestKinds])
  if (view?.sammlung) {
    const r=await db.query(`UPDATE mitte.hinweis SET kontext=jsonb_set(kontext,'{sammlung}',$2::jsonb)
      WHERE id=$1 AND status='offen' AND versuche=0`,[view.id,JSON.stringify(collect(view.sammlung,{art: kind,ziel: target,kontext: context}))])
    if (r.rowCount) return single(false)
  }
  if (await quotaFull(db,context.autor)) return single(false)
  await db.query(`INSERT INTO mitte.hinweis(konto,art,ziel,status,kontext,ausloeser,gespraech,sammeln_bis,ab)
    VALUES($1,$2,$3,'offen',$4,$5,'austausch',coalesce($6::timestamptz,now())+$7*interval '1 minute',coalesce($6::timestamptz,now()))`,
    [account,kind,target,view?{...context,sammlung:collect(null,{art: kind,ziel: target,kontext: context})}:context,context.autor,view?.ende??null,digestMinutes])
}

// Is called within the change serialized by mitte.stand.
export async function planNotice(db,{konto: account,art: kind,ziel: target,kontext: context},send,withPlan) {
  const single=active=>db.query('INSERT INTO mitte.hinweis(konto,art,ziel,status,kontext) VALUES($1,$2,$3,$4,$5)',
    [account,kind,target,active?'offen':'vorschau',active?context:null])
  if (!send || !withPlan) return single(send)
  if (digestKinds.includes(kind)) return planExchange(db,{konto: account,art: kind,ziel: target,kontext: context},single)
  let conversation=null
  if (kind==='erwaehnung') conversation=target.split('?')[0]
  if (kind==='direkt') {
    const {rows:[m]}=await db.query(`SELECT autor,empfang,weitere FROM mitte.eintrag
      WHERE bereich='nachrichten' AND id=$1 AND autor=$2 AND (empfang=$3 OR $3=ANY(weitere))`,
      [context.nachricht,context.autor,account])
    if (!m) return single(false)
    const group=[m.autor,m.empfang,...(m.weitere||[])].sort((a,b)=>a-b).join(',')
    conversation=createHash('sha256').update(group).digest('hex')
  }
  let until=null
  if (conversation) {
    // The first mail goes out immediately. Update only the not yet sent digest job, never
    // a send already running or a retry.
    const {rows:[view]}=await db.query(`SELECT id,sammeln_bis::text AS ende,kontext ? 'anzahl' AS gebuendelt
      FROM mitte.hinweis WHERE konto=$1 AND art=$2 AND gespraech=$3 AND sammeln_bis>now()
      ORDER BY id DESC LIMIT 1 FOR UPDATE`,[account,kind,conversation])
    until=view?.ende
    if (view?.gebuendelt) {
      const r=await db.query(`UPDATE mitte.hinweis SET kontext=$2::jsonb ||
        jsonb_build_object('anzahl',(kontext->>'anzahl')::integer+1,'sammelziel',$3::text)
        WHERE id=$1 AND status='offen' AND versuche=0`,[view.id,context,target])
      if (r.rowCount) return single(false)
    }
  }
  if (await quotaFull(db,context.autor)) return single(false)
  await db.query(`INSERT INTO mitte.hinweis(konto,art,ziel,status,kontext,ausloeser,gespraech,sammeln_bis,ab)
    VALUES($1,$2,$3,'offen',$4,$5,$6,CASE WHEN $6::text IS NOT NULL THEN
      coalesce($7::timestamptz,now()+interval '5 minutes') END,coalesce($7::timestamptz,now()))`,
    [account,kind,target,until?{...context,anzahl:1}:context,context.autor,conversation,until??null])
}
