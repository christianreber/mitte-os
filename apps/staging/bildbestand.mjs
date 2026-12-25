import {createHash,randomUUID} from 'node:crypto'
import {bereinigen} from './bildschutz.mjs'

async function pruefen(speicher,b,stand) {
  const puffer=await speicher.lesen(b.pfad)
  if (createHash('sha256').update(puffer).digest('base64')!==stand.pruefsummen?.[b.id]) {
    throw new Error('Das Bild stimmt nicht mit der Sicherung überein.')
  }
  const sauber=await bereinigen(puffer,b.format)
  return sauber.equals(puffer)?null:sauber
}

// Nur in einem gesondert freigegebenen Wartungslauf mit geprüfter Sicherung.
// Der normale Dienst darf die Pfade in der Datenbank nicht ändern.
export async function bildbestand(pool,speicher,stand,{freigabe}={}) {
  const aktiv=freigabe!==undefined
  if (stand.format!==1 || !Array.isArray(stand.bild) || stand.fehlend ||
      (aktiv && (!stand.tag || freigabe!==stand.tag))) throw new Error('Sicherung oder Freigabe prüfen.')
  const {rowCount}=await pool.query(`SELECT 1 FROM mitte.sicherung
    WHERE tag=$1 AND abgeschlossen>now()-interval '36 hours' AND dateien=$2`,[stand.tag,stand.bild.length])
  if (!rowCount) throw new Error('Aktuelle Sicherung fehlt.')
  // Vom aktuellen Bestand ausgehen. Eine vollständige Tagessicherung kann
  // seitdem hinzugekommene Bilder noch nicht enthalten.
  const {rows:bilder}=await pool.query(`SELECT id,bereich,eintrag,format,pfad FROM mitte.bild
    WHERE bereich<>'profil' AND format LIKE 'image/%' ORDER BY id`)
  const gesichert=new Map(stand.bild.filter(b=>b.bereich!=='profil' && b.format.startsWith('image/')).map(b=>[b.id,b]))
  const ergebnis={geprueft:0,abweichend:0,ersetzt:0,uebersprungen:gesichert.size-bilder.length}
  const geplant=[]
  for (const b of bilder) {
    const alt=gesichert.get(b.id)
    if (!alt || alt.pfad!==b.pfad || alt.format!==b.format || alt.bereich!==b.bereich || alt.eintrag!==b.eintrag) {
      throw new Error('Mindestens ein aktuelles Bild ist in diesem Stand nicht gesichert.')
    }
    if (await pruefen(speicher,b,stand)) geplant.push(b)
    ergebnis.geprueft++
  }
  ergebnis.abweichend=geplant.length
  if (!aktiv) return ergebnis
  // Erst nach der vollständigen Vorprüfung schreiben. Dateien einzeln erneut
  // prüfen, damit nicht alle Bilddaten gleichzeitig im Speicher bleiben.
  for (const b of geplant) {
    const sauber=await pruefen(speicher,b,stand)
    if (!sauber) continue
    const pfad=randomUUID()
    await speicher.schreiben({...b,pfad,puffer:sauber})
    if (!(await speicher.lesen(pfad)).equals(sauber)) throw new Error('Bildkopie prüfen.')
    const wechsel=await pool.query(`UPDATE mitte.bild SET pfad=$3
      WHERE id=$1 AND pfad=$2 AND format=$4 AND bereich=$5 AND eintrag=$6`,[b.id,b.pfad,pfad,b.format,b.bereich,b.eintrag])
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
