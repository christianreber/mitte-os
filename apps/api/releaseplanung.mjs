import { z } from 'zod'
import { isDeepStrictEqual as gleich } from 'node:util'

// Die Kennung bleibt bei einer Umbenennung erhalten. Die Version gilt nur im Projekt.
export const releases=z.array(z.strictObject({
  id:z.uuid(),
  version:z.string().regex(/^v\d{1,4}(?:\.\d{1,4}){1,3}$/),
  titel:z.string().trim().min(1).max(80),
  ziel:z.string().trim().max(500),
  status:z.enum(['geplant','entwicklung','pausiert','veroeffentlicht']),
  datum:z.union([z.literal(''),z.iso.date()])
})).max(100)

export function releaseplanungPruefen(p,alt,profil) {
  // Ältere Clients dürfen bestehende Zuordnungen beim Bearbeiten nicht verlieren.
  if (!p.releases && alt?.releases) p.releases=alt.releases
  if (gleich(p.releases,alt?.releases)) return 200
  if (profil.freigabe && (!profil.rechte?.includes('mitte.releases') || !profil.rechte.includes('mitte.schreiben'))) return 403
  if (!profil.verwaltung && alt?.person!==profil.name) return 403
  const liste=releases.safeParse(p.releases)
  if (!liste.success) return 400
  const ids=new Set(liste.data.map(r=>r.id))
  if (ids.size!==liste.data.length || alt?.releases?.some(r=>!ids.has(r.id))) return 400
  if (new Set(liste.data.map(r=>r.version)).size!==ids.size) return 409
  p.releases=liste.data
  return 200
}
