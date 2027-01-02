import { readFile } from 'node:fs/promises'
import sharp from 'sharp'

// The app and the mail header use the same template. Render once as a transparent
// PNG so that mail programs without SVG support also show the gradient.
const template=await readFile(new URL('../desktop/media/Wordmark.svg',import.meta.url))
export const wordmark=await sharp(template).png({compressionLevel:9,adaptiveFiltering:true}).toBuffer()
export const previewSource='data:image/png;base64,'+wordmark.toString('base64')
