import sharp from 'sharp'
import {pruefe} from './regeln.mjs'

// Die Quelle bleibt beim Austausch erhalten, bis das neue Bild geprüft ist.
export async function bereinigen(puffer,format) {
  const typ=format.split('/')[1]
  pruefe(['png','jpeg','webp','gif','avif'].includes(typ),415)
  let ausgabe
  try {
    const bild=sharp(puffer,{animated:true,limitInputPixels:50000000})
    const meta=await bild.metadata()
    pruefe(meta.width*meta.height<=50000000,413)
    // Aus Pixeln neu erzeugen. Auch unbekannte Textfelder und angehängte Daten entfallen.
    const optionen=typ==='jpeg'?{quality:96,chromaSubsampling:'4:4:4'}:
      ['webp','avif'].includes(typ)?{lossless:true}:{}
    ausgabe=await bild.autoOrient().toFormat(typ,optionen).toBuffer()
    const neu=await sharp(ausgabe,{animated:true}).metadata()
    pruefe((neu.pages||1)===(meta.pages||1) && !neu.exif && !neu.xmp && !neu.iptc,415)
  } catch (e) { pruefe(false,e.status===413?413:415) }
  pruefe(ausgabe.length<=10*1024*1024,413)
  return ausgabe
}
