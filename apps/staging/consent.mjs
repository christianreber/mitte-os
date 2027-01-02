import {assertThat} from './rules.mjs'

// When the wording changes, use a new revision and keep the previous one in the version history.
export const revision='2026-12-30'
export const wording='Ich willige ausdrücklich ein, dass MITTE meine eigenen politischen Meinungen, die ich in Beiträgen und Abstimmungen angebe, für die interne Diskussion und Abstimmung speichert und im jeweiligen Teilnehmerkreis zeigt. Das umfasst keine Weitergabe an externe KI-Anbieter.'

export function effective(decision) {
  return decision?.aktiv===true && decision.fassung===revision
}

// The consent applies to the signed-in account, never to a single write
// command. Older clients must not replace it either.
export async function checkAccess(db,profile) {
  const {rows:[account]}=await db.query("SELECT teilnahme->'meinungen'->-1 AS letzte FROM mitte.konto WHERE id=$1 FOR SHARE",[profile.id])
  assertThat(effective(account?.letzte),412)
}
