import sharp from 'sharp'
import {assertThat} from './rules.mjs'

// During the replacement, the source is kept until the new image has been
// checked.
export async function purge(buffer,format) {
  const type=format.split('/')[1]
  assertThat(['png','jpeg','webp','gif','avif'].includes(type),415)
  let output
  try {
    const image=sharp(buffer,{animated:true,limitInputPixels:50000000})
    const meta=await image.metadata()
    assertThat(meta.width*meta.height<=50000000,413)
    // Regenerate from pixels. Unknown text fields and appended data are also dropped. For
    // PNG, choose the cheapest filter per row. The pixels stay unchanged.
    const options=type==='png'?{adaptiveFiltering:true}:
      type==='jpeg'?{quality:96,chromaSubsampling:'4:4:4'}:
      ['webp','avif'].includes(type)?{lossless:true}:{}
    output=await image.autoOrient().toFormat(type,options).toBuffer()
    const fresh=await sharp(output,{animated:true}).metadata()
    assertThat((fresh.pages||1)===(meta.pages||1) && !fresh.exif && !fresh.xmp && !fresh.iptc,415)
  } catch (e) { assertThat(false,e.status===413?413:415) }
  assertThat(output.length<=10*1024*1024,413)
  return output
}
