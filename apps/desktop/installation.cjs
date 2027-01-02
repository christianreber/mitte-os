const {readFileSync, mkdirSync} = require('node:fs')
const {join, resolve} = require('node:path')
const {pathToFileURL} = require('node:url')
const {execFileSync} = require('node:child_process')
const {productName} = require('./package.json')
const {chromium} = require('playwright-core')

// Positions in Finder points. The center of the arrow lies between the two icons.
const size = {width: 660, height: 424}
async function styling(output) {
  const folder = join(output, 'Installation')
  const sentence = join(folder, 'Laufwerk.iconset')
  const background = join(folder, 'Installation.png')
  const icon = join(folder, 'Laufwerk.icns')
  mkdirSync(sentence, {recursive: true})
  const browser = await chromium.launch({channel: 'chrome', headless: true})
  try {
    for (const factor of [1, 2]) {
      const page = await browser.newPage({viewport: size, deviceScaleFactor: factor})
      await page.goto(pathToFileURL(resolve('../macos/Installation.html')).href)
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({path: factor === 1 ? background : join(folder, 'Installation@2x.png')})
      await page.close()
    }
    const marker = readFileSync('../../design/app-icon/selected/6-outlook/MITTE OS.icon/Assets/monogram.svg', 'utf8')
    const disk = readFileSync('../macos/disk.svg', 'utf8').replace('<!-- monogram -->', () => marker)
    const page = await browser.newPage()
    await page.setContent('<style>body{margin:0}body>svg{width:100%;height:100%;display:block}</style>' + disk)
    for (const width of [16, 32, 128, 256, 512]) {
      for (const factor of [1, 2]) {
        const measure = width * factor
        const name = 'icon_' + width + 'x' + width + (factor === 2 ? '@2x' : '') + '.png'
        await page.setViewportSize({width: measure, height: measure})
        await page.screenshot({path: join(sentence, name), omitBackground: true})
      }
    }
  } finally { await browser.close() }
  execFileSync('iconutil', ['-c', 'icns', '-o', icon, sentence])
  return {
    title: productName + ' installieren',
    background: background,
    icon: icon,
    iconSize: 106, iconTextSize: 13,
    contents: [
      {x: 177, y: 198, type: 'file', name: productName + '.app'},
      {x: 483, y: 198, type: 'link', path: '/Applications'}
    ],
    format: 'ULFO',
    writeUpdateInfo: false
  }
}

module.exports = {gestaltung: styling}
