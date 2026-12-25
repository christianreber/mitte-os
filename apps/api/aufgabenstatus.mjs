export function aufgabenstatusGueltig(a,alt,daten) {
  if (a.status!=='arbeit') return true
  if (typeof a.person!=='string' || !a.person.trim()) return false
  // Ein später gesperrtes Konto soll Kommentare zur bisherigen Aufgabe nicht blockieren.
  if (alt?.status==='arbeit' && alt.person===a.person) return true
  return daten.konten.some(k=>k.status==='aktiv' && k.name===a.person)
}
