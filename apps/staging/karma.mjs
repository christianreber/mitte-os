import {GithubError,prAddress} from '../api/github.mjs'
import {botReply,placeReachable} from './bots.mjs'
import {transaction} from './data.mjs'

const minute=60*1000,hour=60*minute,day=24*hour

// 10 karma per merged pull request. A discussion adds 2 per vote for it, at most 20.
export function prKarma(votes=0) {
  const bonus=Math.min(20,2*votes)
  return {base:10,bonus,points:10+bonus}
}

// Every 10 minutes on the first day, hourly for two weeks, then daily. The search ends after 90 days.
export function prInterval(age) {
  return age<day?10*minute:age<14*day?hour:age<90*day?day:null
}

export const karmaReady=async db=>(await db.query("SELECT to_regclass('mitte.bot_pr') IS NOT NULL AS bereit")).rows[0].bereit

// "ausgeloest" always names the last person. Karma goes to whoever commissioned the bot first in the conversation.
// If the service replaces an expired session, it stays with this person.
export async function recordRequester(db,session,account,previous=null) {
  if (!await karmaReady(db)) return
  await db.query(`UPDATE mitte.bot_sitzung SET auftraggeber=CASE WHEN $3::uuid IS NULL THEN $2::int
    ELSE (SELECT auftraggeber FROM mitte.bot_sitzung WHERE id=$3) END WHERE id=$1`,[session,account,previous])
}

// The first session that names a pull request determines who receives the karma.
export async function registerPullRequests(db,session,links) {
  const addresses=[...new Set(links.map(prAddress).filter(Boolean))]
  if (!addresses.length || !await karmaReady(db)) return
  await db.query(`INSERT INTO mitte.bot_pr(adresse,sitzung,konto)
    SELECT a,s.id,k.id FROM mitte.bot_sitzung s
      LEFT JOIN mitte.eintrag e ON e.bereich='fragen' AND e.id=s.diskussion
      JOIN mitte.konto k ON k.id=CASE WHEN s.diskussion IS NULL THEN s.auftraggeber ELSE e.autor END AND k.aktiv AND k.bot IS NULL
      CROSS JOIN unnest($2::text[]) a
    WHERE s.id=$1 ON CONFLICT DO NOTHING`,[session,addresses])
}

// Only sums. Links to pull requests from private conversations stay with the people involved.
export async function supplementKarma(db,accounts) {
  if (!await karmaReady(db)) return
  const {rows}=await db.query('SELECT konto,sum(punkte)::int AS punkte,count(*)::int AS anzahl FROM mitte.bot_pr WHERE punkte>0 GROUP BY konto')
  const sums=new Map(rows.map(({konto: account,...sum})=>[account,sum]))
  for (const k of accounts) if (sums.has(k.konto)) k.prKarma=sums.get(k.konto)
}

// Whatever is not merged yet lapses with the account and with its private conversations.
export async function removeAccountFromKarma(db,account) {
  if (!await karmaReady(db)) return
  await db.query(`DELETE FROM mitte.bot_pr WHERE stand<>'gemergt' AND (konto=$1 OR
    sitzung IN (SELECT id FROM mitte.bot_sitzung WHERE kreis @> ARRAY[$1::int]))`,[account])
}

// As with karma from votes, one's own vote does not count.
async function votesFor(db,discussion) {
  const {rows:[e]}=await db.query("SELECT autor,bezuege,inhalt->'zustimmung' AS dafuer FROM mitte.eintrag WHERE bereich='fragen' AND id=$1",[discussion])
  return new Set((e?.dafuer??[]).map(name=>e.bezuege?.[name]??name).filter(k=>k!==e.autor)).size
}

// "onReply" receives the accounts of a private conversation in which an award was just posted.
export function karmaService(pool,query,{tick=minute,onReply=()=>{}}={}) {
  // Award, post and mark belong together. A second run finds nothing left to do.
  async function award(address) {
    const circle=await transaction(pool,async db=>{
      await db.query('SELECT version FROM mitte.stand FOR UPDATE')
      const {rows:[p]}=await db.query(`SELECT p.konto,s.bot,s.kreis,s.diskussion FROM mitte.bot_pr p
        JOIN mitte.bot_sitzung s ON s.id=p.sitzung WHERE p.adresse=$1 AND p.stand<>'gemergt' FOR UPDATE OF p`,[address])
      if (!p) return
      const {rows:[k]}=await db.query('SELECT id,name FROM mitte.konto WHERE id=$1 AND aktiv AND bot IS NULL',[p.konto])
      const votes=p.diskussion?await votesFor(db,p.diskussion):0
      const {base,bonus,points}=prKarma(votes)
      await db.query("UPDATE mitte.bot_pr SET stand='gemergt',punkte=$2,stimmen=$3,gemergt_am=now(),naechste=NULL WHERE adresse=$1",
        [address,k?points:0,votes])
      if (!k) return
      const reachable=await placeReachable(db,p)
      if (reachable) {
        const name=k.name.replace(/[\[\]\\]/g,'\\$&')
        const [,repo,nr]=/github\.com\/(.+)\/pull\/(\d+)$/.exec(address)
        await botReply(db,p.bot,p,`PR gemergt: [${repo}#${nr}](${address})\n\n**+${points} Karma** für [@${name}](/os/mitglieder/${k.id})`+
          (bonus?`: ${base} für den Merge und ${bonus} für ${votes} ${votes===1?'Stimme':'Stimmen'} zur Diskussion`+
            (bonus<2*votes?' (Höchstwert)':''):'')+'.')
      }
      await db.query('UPDATE mitte.stand SET version=version+1')
      return reachable?p.kreis:null
    })
    // Only after saving. An open chat then loads the post at once.
    if (circle) onReply(circle)
  }

  let run,clock,pause=0
  async function checkOne({adresse: address,angelegt: created}) {
    let state,interval=prInterval(Date.now()-created)
    try { state=await query(address) }
    catch (e) {
      if (!(e instanceof GithubError)) throw e
      console.warn('Karma: Pull Request nicht lesbar.',e.status)
      if (e.wait) { pause=Date.now()+e.wait*1000; return }
      interval&&=Math.max(interval,hour)
    }
    if (state==='gemergt') return award(address)
    // A closed pull request can also be reopened and merged later.
    await pool.query("UPDATE mitte.bot_pr SET stand=coalesce($2,stand),naechste=now()+$3*interval '1 millisecond' WHERE adresse=$1 AND stand<>'gemergt'",
      [address,state??null,interval])
  }
  async function round() {
    if (Date.now()<pause || !await karmaReady(pool)) return 0
    // The postponed deadline keeps other instances away. After a crash, the entry's turn comes again.
    const {rows}=await pool.query(`UPDATE mitte.bot_pr SET naechste=now()+interval '10 minutes' WHERE adresse IN (
      SELECT adresse FROM mitte.bot_pr WHERE naechste<=now() ORDER BY naechste LIMIT 5 FOR UPDATE SKIP LOCKED) RETURNING adresse,angelegt`)
    for (const p of rows) {
      if (Date.now()<pause) break
      await checkOne(p).catch(e=>console.error('Karma: Vorgang unterbrochen.',e.name,e.code??''))
    }
    return rows.length
  }
  function check() {
    run??=round().catch(e=>{ console.error('Karma: Datenbank nicht erreichbar.',e.code??e.name); return 0 }).finally(()=>{run=null})
    return run
  }
  return {check,
    start() { clock??=setInterval(()=>void check(),tick).unref() },
    async stop() { clearInterval(clock); clock=null; await run }}
}
