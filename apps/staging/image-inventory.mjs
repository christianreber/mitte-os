import {createHash,randomUUID} from 'node:crypto'
import {purge} from './image-protection.mjs'

async function check(storage,b,state) {
  const buffer=await storage.lesen(b.pfad)
  if (createHash('sha256').update(buffer).digest('base64')!==state.pruefsummen?.[b.id]) {
    throw new Error('Das Bild stimmt nicht mit der Sicherung überein.')
  }
  const clean=await purge(buffer,b.format)
  return clean.equals(buffer)?null:clean
}

// Only in a separately approved maintenance run with a verified backup. The
// normal service must not change the paths in the database.
export async function imageInventory(pool,storage,state,{freigabe: approval}={}) {
  const active=approval!==undefined
  if (state.format!==1 || !Array.isArray(state.bild) || state.fehlend ||
      (active && (!state.tag || approval!==state.tag))) throw new Error('Sicherung oder Freigabe prüfen.')
  const {rowCount}=await pool.query(`SELECT 1 FROM mitte.sicherung
    WHERE tag=$1 AND abgeschlossen>now()-interval '36 hours' AND dateien=$2`,[state.tag,state.bild.length])
  if (!rowCount) throw new Error('Aktuelle Sicherung fehlt.')
  // Start from the current inventory. A full daily backup cannot yet
  // contain images added since then.
  const {rows:images}=await pool.query(`SELECT id,bereich,eintrag,format,pfad FROM mitte.bild
    WHERE bereich<>'profil' AND format LIKE 'image/%' ORDER BY id`)
  const secured=new Map(state.bild.filter(b=>b.bereich!=='profil' && b.format.startsWith('image/')).map(b=>[b.id,b]))
  const result={geprueft:0,abweichend:0,ersetzt:0,uebersprungen:secured.size-images.length}
  const planned=[]
  for (const b of images) {
    const old=secured.get(b.id)
    if (!old || old.pfad!==b.pfad || old.format!==b.format || old.bereich!==b.bereich || old.eintrag!==b.eintrag) {
      throw new Error('Mindestens ein aktuelles Bild ist in diesem Stand nicht gesichert.')
    }
    if (await check(storage,b,state)) planned.push(b)
    result.geprueft++
  }
  result.abweichend=planned.length
  if (!active) return result
  // Only write after the complete pre-check. Check files again one by one so
  // that not all image data stays in memory at once.
  for (const b of planned) {
    const clean=await check(storage,b,state)
    if (!clean) continue
    const path=randomUUID()
    await storage.schreiben({...b,pfad: path,puffer:clean})
    if (!(await storage.lesen(path)).equals(clean)) throw new Error('Bildkopie prüfen.')
    const change=await pool.query(`UPDATE mitte.bild SET pfad=$3
      WHERE id=$1 AND pfad=$2 AND format=$4 AND bereich=$5 AND eintrag=$6`,[b.id,b.pfad,path,b.format,b.bereich,b.eintrag])
    if (!change.rowCount) {
      await storage.entfernen(path)
      result.uebersprungen++
      continue
    }
    result.ersetzt++
    await storage.entfernen(b.pfad)
  }
  return result
}
