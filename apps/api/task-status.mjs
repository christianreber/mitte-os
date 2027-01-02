export function taskStatusValid(a,old,data) {
  if (a.release===undefined && old?.release && a.projekt===old.projekt) a.release=old.release
  if (a.release && !data.projekte.find(p=>p.id===a.projekt)?.releases?.some(r=>r.id===a.release)) return false
  if (!['offen','arbeit','fertig','abgelehnt'].includes(a.status) || a.fertig!==(a.status==='fertig')) return false
  if (a.status!=='arbeit') return true
  if (typeof a.person!=='string' || !a.person.trim()) return false
  // An account that is blocked later should not block comments on the existing task.
  if (old?.status==='arbeit' && old.person===a.person) return true
  return data.konten.some(k=>k.status==='aktiv' && k.name===a.person)
}
