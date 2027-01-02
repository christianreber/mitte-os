const {mkdirSync, readFileSync, writeFileSync} = require('node:fs')
const {join} = require('node:path')
const sharp = require('sharp')

// Title bar, notification area, taskbar and Start menu from 100 to 400
// percent.
const sizes = [16, 20, 24, 30, 32, 36, 40, 48, 60, 64, 72, 80, 96, 128, 256]

function motif(number, small) {
  const svg = readFileSync(join(__dirname, 'motifs', number + '.svg'), 'utf8')
  if (!small) return svg
  // At 16 pixels the wordmark is only three pixels high. Instead, place the
  // brand's M with bold stems on the respective horizon line.
  if (number === 6) return svg.replace('r="54"', 'r="68"')
  if (number === 5) return svg.replace('r="27"', 'r="43"')
  const [x, y, factor] = {2:[168, 92, 19.65], 3:[187, 91, 18.6], 4:[224, 335, 16.46]}[number]
  return svg.replaceAll('translate(108.8 412.8) scale(6.400000)', 'translate(' + x + ' ' + y + ') scale(' + factor + ')')
    .replace(/(M0 0 H10\.85[^"]+?H0 Z)[^"]+"/g, '$1"')
    .replace('cx="582.4" cy="553" r="47"', 'cx="652" cy="565" r="49"')
}

// Uncompressed 32-bit bitmaps for small icons and older Windows dialogs. The
// height field covers the color image and the transparency mask.
function bitmap(rgba, n) {
  const line = Math.ceil(n / 32) * 4
  const data = Buffer.alloc(40 + rgba.length + line * n)
  data.writeUInt32LE(40)
  data.writeUInt32LE(n, 4)
  data.writeUInt32LE(n * 2, 8)
  data.writeUInt16LE(1, 12)
  data.writeUInt16LE(32, 14)
  data.writeUInt32LE(rgba.length, 20)
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = ((n - 1 - y) * n + x) * 4
      const target = 40 + (y * n + x) * 4
      data[target] = rgba[i + 2]
      data[target + 1] = rgba[i + 1]
      data[target + 2] = rgba[i]
      data[target + 3] = rgba[i + 3]
      if (!rgba[i + 3]) data[40 + rgba.length + y * line + (x >> 3)] |= 128 >> (x % 8)
    }
  }
  return data
}

async function icon(number) {
  const variants = await Promise.all([false, true].map(small =>
    sharp(Buffer.from(motif(number, small))).resize(768).png().toBuffer()))
  const header = Buffer.alloc(6 + 16 * sizes.length)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(sizes.length, 4)
  let position = header.length
  const parts = [header]
  for (const [index, n] of sizes.entries()) {
    const image = sharp(variants[n < 48 ? 1 : 0]).resize(n).ensureAlpha()
    const data = n <= 48 ? bitmap(await image.raw().toBuffer(), n) : await image.png().toBuffer()
    const start = 6 + index * 16
    header[start] = header[start + 1] = n % 256
    header.writeUInt16LE(1, start + 4)
    header.writeUInt16LE(32, start + 6)
    header.writeUInt32LE(data.length, start + 8)
    header.writeUInt32LE(position, start + 12)
    parts.push(data)
    position += data.length
  }
  return Buffer.concat(parts)
}

// The digits are stored as paths so that they look identical even without a system font.
const digits = ['', 'M2 3L4.5 1V9', 'M1 3C1-1 8 0 6 4L1 9H7', 'M1 1H6L3.5 4Q7 4 6 7Q5 10 1 8',
  'M5.5 9V1L.5 6.5H7', 'M6 1H2L1.5 4.5Q6 3 6 6.5Q6 10 1 8',
  'M6 1Q1 1 1 6Q1 9 4 9C8 9 7 3 3.5 4Q2 4 1 6', 'M1 1H7L3 9',
  'M4 5C0 5 1 1 4 1S8 5 4 5C0 5 0 9 4 9S8 5 4 5',
  'M1.5 9Q6.5 9 6.5 4Q6.5 1 4 1C0 1 0 6 4 6Q6 6 6.5 4']
async function counter(number) {
  const plus = number > 9
  const content = plus ? '<path d="M8 5h5m-2.5-2.5v5"/>' : ''
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 16 16">' +
    '<circle cx="8" cy="8" r="7.5" stroke="white" fill="#115fcb"/><g stroke="white" fill="none" stroke-width="1.7" ' +
    'stroke-linecap="round" stroke-linejoin="round" transform="' + (plus ? 'translate(1 3.5) scale(.93)' : 'translate(4 3)') +
    '"><path d="' + digits[Math.min(number, 9)] + '"/>' + content + '</g></svg>'
  return sharp(Buffer.from(svg)).resize(32).png().toBuffer()
}

async function create(folder) {
  mkdirSync(folder, {recursive: true})
  for (let i = 2; i <= 6; i++) writeFileSync(join(folder, i + '.ico'), await icon(i))
  for (let i = 1; i <= 10; i++) writeFileSync(join(folder, 'neu-' + i + '.png'), await counter(i))
}
module.exports = {erstellen: create, groessen: sizes}
if (require.main === module) create(join(__dirname, '../desktop/ausgabe/windows/symbole'))
