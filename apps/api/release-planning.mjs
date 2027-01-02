import { z } from 'zod'
import { isDeepStrictEqual as equal } from 'node:util'

// The ID is preserved on rename. The version only applies within the project.
export const releases=z.array(z.strictObject({
  id:z.uuid(),
  version:z.string().regex(/^v\d{1,4}(?:\.\d{1,4}){1,3}$/),
  titel:z.string().trim().min(1).max(80),
  ziel:z.string().trim().max(500),
  status:z.enum(['geplant','entwicklung','pausiert','veroeffentlicht']),
  datum:z.union([z.literal(''),z.iso.date()])
})).max(100)

export function checkReleasePlanning(p,old,profile) {
  // Older clients must not lose existing assignments when editing.
  if (!p.releases && old?.releases) p.releases=old.releases
  if (equal(p.releases,old?.releases)) return 200
  if (profile.freigabe && (!profile.rechte?.includes('mitte.releases') || !profile.rechte.includes('mitte.schreiben'))) return 403
  if (!profile.verwaltung && old?.person!==profile.name) return 403
  const list=releases.safeParse(p.releases)
  if (!list.success) return 400
  const ids=new Set(list.data.map(r=>r.id))
  if (ids.size!==list.data.length || old?.releases?.some(r=>!ids.has(r.id))) return 400
  if (new Set(list.data.map(r=>r.version)).size!==ids.size) return 409
  p.releases=list.data
  return 200
}
