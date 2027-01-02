// The previous status values 0 to 3 stay unchanged for existing projects.
export const planned=4

export function projectStatusValid(p,old,data) {
  if (!Number.isInteger(p.phase) || p.phase<0 || p.phase>planned) return false
  if (p.phase===planned) return true
  // Older projects without an owner may also keep and change their description.
  if (old && p.phase===old.phase && p.team===old.team && p.person===old.person) return true
  return Boolean(p.team && p.person && data.teams.some(t=>t.id===p.team) &&
    data.konten.some(k=>k.name===p.person && k.status==='aktiv'))
}
