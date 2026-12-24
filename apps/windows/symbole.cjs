const {mkdirSync, readFileSync, writeFileSync} = require('node:fs')
const {join} = require('node:path')
const sharp = require('sharp')

// Titelleiste, Infobereich, Taskleiste und Startmenü von 100 bis 400 Prozent.
const groessen = [16, 20, 24, 30, 32, 36, 40, 48, 60, 64, 72, 80, 96, 128, 256]

function motiv(nummer, klein) {
  const svg = readFileSync(join(__dirname, 'motive', nummer + '.svg'), 'utf8')
  if (!klein) return svg
  // Die Wortmarke ist bei 16 Pixeln nur drei Pixel hoch. Dafür das M der Marke
  // mit kräftigen Stegen auf die jeweilige Horizontlinie setzen.
  if (nummer === 6) return svg.replace('r="54"', 'r="68"')
  if (nummer === 5) return svg.replace('r="27"', 'r="43"')
  const [x, y, faktor] = {2:[168, 92, 19.65], 3:[187, 91, 18.6], 4:[224, 335, 16.46]}[nummer]
  return svg.replaceAll('translate(108.8 412.8) scale(6.400000)', 'translate(' + x + ' ' + y + ') scale(' + faktor + ')')
    .replace(/(M0 0 H10\.85[^"]+?H0 Z)[^"]+"/g, '$1"')
    .replace('cx="582.4" cy="553" r="47"', 'cx="652" cy="565" r="49"')
}

// Unkomprimierte 32-Bit-Bitmaps für kleine Symbole und ältere Windows-Dialoge.
// Das Höhenfeld umfasst Farbbild und Transparenzmaske.
function bitmap(rgba, n) {
  const zeile = Math.ceil(n / 32) * 4
  const daten = Buffer.alloc(40 + rgba.length + zeile * n)
  daten.writeUInt32LE(40)
  daten.writeUInt32LE(n, 4)
  daten.writeUInt32LE(n * 2, 8)
  daten.writeUInt16LE(1, 12)
  daten.writeUInt16LE(32, 14)
  daten.writeUInt32LE(rgba.length, 20)
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = ((n - 1 - y) * n + x) * 4
      const ziel = 40 + (y * n + x) * 4
      daten[ziel] = rgba[i + 2]
      daten[ziel + 1] = rgba[i + 1]
      daten[ziel + 2] = rgba[i]
      daten[ziel + 3] = rgba[i + 3]
      if (!rgba[i + 3]) daten[40 + rgba.length + y * zeile + (x >> 3)] |= 128 >> (x % 8)
    }
  }
  return daten
}

async function symbol(nummer) {
  const varianten = await Promise.all([false, true].map(klein =>
    sharp(Buffer.from(motiv(nummer, klein))).resize(768).png().toBuffer()))
  const kopf = Buffer.alloc(6 + 16 * groessen.length)
  kopf.writeUInt16LE(1, 2)
  kopf.writeUInt16LE(groessen.length, 4)
  let position = kopf.length
  const teile = [kopf]
  for (const [index, n] of groessen.entries()) {
    const bild = sharp(varianten[n < 48 ? 1 : 0]).resize(n).ensureAlpha()
    const daten = n <= 48 ? bitmap(await bild.raw().toBuffer(), n) : await bild.png().toBuffer()
    const start = 6 + index * 16
    kopf[start] = kopf[start + 1] = n % 256
    kopf.writeUInt16LE(1, start + 4)
    kopf.writeUInt16LE(32, start + 6)
    kopf.writeUInt32LE(daten.length, start + 8)
    kopf.writeUInt32LE(position, start + 12)
    teile.push(daten)
    position += daten.length
  }
  return Buffer.concat(teile)
}

// Die Ziffern sind als Pfade hinterlegt, damit sie auch ohne Systemschrift identisch aussehen.
const ziffern = ['', 'M2 3L4.5 1V9', 'M1 3C1-1 8 0 6 4L1 9H7', 'M1 1H6L3.5 4Q7 4 6 7Q5 10 1 8',
  'M5.5 9V1L.5 6.5H7', 'M6 1H2L1.5 4.5Q6 3 6 6.5Q6 10 1 8',
  'M6 1Q1 1 1 6Q1 9 4 9C8 9 7 3 3.5 4Q2 4 1 6', 'M1 1H7L3 9',
  'M4 5C0 5 1 1 4 1S8 5 4 5C0 5 0 9 4 9S8 5 4 5',
  'M1.5 9Q6.5 9 6.5 4Q6.5 1 4 1C0 1 0 6 4 6Q6 6 6.5 4']
async function zaehler(zahl) {
  const plus = zahl > 9
  const inhalt = plus ? '<path d="M8 5h5m-2.5-2.5v5"/>' : ''
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 16 16">' +
    '<circle cx="8" cy="8" r="7.5" stroke="white" fill="#115fcb"/><g stroke="white" fill="none" stroke-width="1.7" ' +
    'stroke-linecap="round" stroke-linejoin="round" transform="' + (plus ? 'translate(1 3.5) scale(.93)' : 'translate(4 3)') +
    '"><path d="' + ziffern[Math.min(zahl, 9)] + '"/>' + inhalt + '</g></svg>'
  return sharp(Buffer.from(svg)).resize(32).png().toBuffer()
}

async function erstellen(ordner) {
  mkdirSync(ordner, {recursive: true})
  for (let i = 2; i <= 6; i++) writeFileSync(join(ordner, i + '.ico'), await symbol(i))
  for (let i = 1; i <= 10; i++) writeFileSync(join(ordner, 'neu-' + i + '.png'), await zaehler(i))
}
module.exports = {erstellen, groessen}
if (require.main === module) erstellen(join(__dirname, '../desktop/ausgabe/windows/symbole'))
