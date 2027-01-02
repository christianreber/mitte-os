import sharp from 'sharp'
import { publicUpdates, mitwirkende as contributors } from '../web/release-notes.js'

// At most one preview per public GitHub account. The association and the
// current photo remain verifiable even on a cache hit.
export function postImages(pool,storage) {
  const approved=new Set(Object.keys(publicUpdates().namen).map(name=>name.toLowerCase()))
  const images=new Map()
  return async identifier=>{
    if (!approved.has(identifier)) return
    // Without photo approval, use only the public initial.
    if (contributors[identifier]?.nurInitiale) {
      const sign=contributors[identifier].name[0].toUpperCase()
      if (!/^[A-Z]$/.test(sign)) return
      if (!images.has(identifier)) {
        const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96">
          <rect width="96" height="96" fill="#16754c"/>
          <text x="48" y="67" text-anchor="middle" fill="white" font-family="sans-serif" font-size="54">${sign}</text></svg>`
        const preview=await sharp(Buffer.from(svg)).webp().toBuffer()
        images.set(identifier,{vorschau: preview})
      }
      return images.get(identifier).vorschau
    }
    if (!storage) return
    const {rows:[photo]}=await pool.query(`SELECT b.pfad FROM mitte.konto k
      JOIN mitte.eintrag p ON p.bereich='profil' AND p.autor=k.id
      JOIN mitte.bild b ON b.bereich=p.bereich AND b.eintrag=p.id AND b.id=p.inhalt->>'foto'
      WHERE k.aktiv AND k.uid IS NOT NULL AND k.beitragskonto=$1`,[identifier])
    if (!photo) {
      images.delete(identifier)
      return
    }
    const old=images.get(identifier)
    if (old?.pfad===photo.pfad) return old.vorschau
    const preview=storage.lesen(photo.pfad).then(data=>
      sharp(data,{limitInputPixels:1024*1024}).resize(96,96).webp({quality:85}).toBuffer())
    images.set(identifier,{pfad:photo.pfad,vorschau: preview})
    try { return await preview }
    catch (error) {
      if (images.get(identifier)?.vorschau===preview) images.delete(identifier)
      throw error
    }
  }
}
