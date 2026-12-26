export function aufgabenstatusGueltig(a,alt,daten) {
  if (a.release===undefined && alt?.release && a.projekt===alt.projekt) a.release=alt.release
  if (a.release && !daten.projekte.find(p=>p.id===a.projekt)?.releases?.some(r=>r.id===a.release)) return false
  if (!['offen','arbeit','fertig','abgelehnt'].includes(a.status) || a.fertig!==(a.status==='fertig')) return false
  if (a.status!=='arbeit') return true
  if (typeof a.person!=='string' || !a.person.trim()) return false
  // Ein später gesperrtes Konto soll Kommentare zur bisherigen Aufgabe nicht blockieren.
  if (alt?.status==='arbeit' && alt.person===a.person) return true
  return daten.konten.some(k=>k.status==='aktiv' && k.name===a.person)
}
