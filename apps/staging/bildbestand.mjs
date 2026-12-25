import {createHash,randomUUID} from 'node:crypto'
import {bereinigen} from './bildschutz.mjs'

// Nur in einem gesondert freigegebenen Wartungslauf mit geprüfter Sicherung.
// Der normale Dienst darf die Pfade in der Datenbank nicht ändern.
export async function bildbestand(pool,speicher,stand,{freigabe}={}) {
  const aktiv=freigabe!==undefined
  if (stand.format!==1 || !Array.isArray(stand.bild) || stand.fehlend ||
      (aktiv && (!stand.tag || freigabe!==stand.tag))) throw new Error('Sicherung oder Freigabe prüfen.')
  const {rowCount}=await pool.query(`SELECT 1 FROM mitte.sicherung
    WHERE tag=$1 AND abgeschlossen>now()-interval '36 hours' AND dateien=$2`,[stand.tag,stand.bild.length])
  if (!rowCount) throw new Error('Aktuelle Sicherung fehlt.')
  const ergebnis={geprueft:0,ersetzt:0,uebersprungen:0}
  for (const b of stand.bild) {
    if (!b.format.startsWith('image/') || b.bereich==='profil') continue
    const vorhanden=await pool.query('SELECT 1 FROM mitte.bild WHERE id=$1 AND pfad=$2 AND format=$3',[b.id,b.pfad,b.format])
    if (!vorhanden.rowCount) { ergebnis.uebersprungen++; continue }
    const puffer=await speicher.lesen(b.pfad)
    if (createHash('sha256').update(puffer).digest('base64')!==stand.pruefsummen[b.id]) {
      throw new Error('Das Bild stimmt nicht mit der Sicherung überein.')
    }
    const sauber=await bereinigen(puffer,b.format)
    ergebnis.geprueft++
    if (!aktiv || sauber.equals(puffer)) continue
    const pfad=randomUUID()
    await speicher.schreiben({...b,pfad,puffer:sauber})
    if (!(await speicher.lesen(pfad)).equals(sauber)) throw new Error('Bildkopie prüfen.')
    const wechsel=await pool.query('UPDATE mitte.bild SET pfad=$3 WHERE id=$1 AND pfad=$2',[b.id,b.pfad,pfad])
    if (!wechsel.rowCount) {
      await speicher.entfernen(pfad)
      ergebnis.uebersprungen++
      continue
    }
    ergebnis.ersetzt++
    await speicher.entfernen(b.pfad)
  }
  return ergebnis
}
