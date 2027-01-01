// Runs in a second, networkless namespace. Nothing is served on a listening port.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { extname, join, relative } from 'node:path'
import { text } from 'node:stream/consumers'
import { chromium } from 'playwright-core'

const { baseCommit, candidateCommit, label, patch } = JSON.parse(await text(process.stdin))
const origin = 'https://candidate.invalid'
const id = '00000000-0000-4000-8000-000000000001'
const route = '/os/entwicklung/' + id
const name = 'Kim Beispiel'
const stand = {
  version: 1, fassungen: {},
  profil: { id: 1, name, mail: 'kim@example.invalid', verwaltung: false, testbetrieb: true, development: true },
  daten: {
    konten: [{ konto: 1, name, status: 'aktiv' }],
    teams: [], projekte: [], aufgaben: [], fragen: [], dokumente: [], nachrichten: [], feedback: []
  }
}
const session = {
  id, baseCommit, candidateCommit, status: 'completed', title: 'Basis der Session anzeigen', owned: true,
  updatedAt: '2026-01-01T10:00:00Z', patch, sharedWith: [], comments: [], modelRequests: 3,
  prompt: 'Zeige die Basis dieser Session an. Beim Kopieren möchte ich die vollständige Commit-ID erhalten.',
  plan: 'Die Kurzform bekommt eine Beschriftung. Die Kopierfunktion behält die vollständige ID.',
  events: [{ id: 1, message: 'Beschriftung in development-commit.ts geändert.' }, { id: 2, message: 'Webversion erstellt.' }]
}
const fixtures = new Map([
  ['/api/stand', stand],
  ['/api/anwesenheit', [1]],
  ['/api/entwicklung', {
    baseCommit, viewer: { id: 'preview', name }, reviewers: [], sessions: [session],
    provider: 'OpenCode · Testmodell', timeoutSeconds: 90,
    connection: { status: 'disconnected', revision: 1, maxRequests: 3 }
  }],
  ['/api/entwicklung/' + id, session]
])

const formats = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.json': 'application/json'
}
const files = new Map()
const digest = createHash('sha256')
const entries = await readdir('/output', { recursive: true, withFileTypes: true })
assert.ok(entries.every(file => file.isFile() || file.isDirectory()))
const paths = entries.filter(entry => entry.isFile()).map(entry => join(entry.parentPath, entry.name)).sort()
for (const path of paths) {
  const body = await readFile(path)
  const filename = relative('/output', path)
  digest.update(filename + '\0' + body.length + '\0').update(body)
  files.set(filename === 'index.html' ? route : '/os/' + filename, body)
}
for (const path of ['media/geist.woff2', 'media/favicon.png', 'icons/hugeicons.svg']) {
  files.set('/os/' + path, await readFile('/static/' + path))
}

async function capture(browser, mobile) {
  const viewport = mobile ? { width: 390, height: 844 } : { width: 1440, height: 940 }
  const context = await browser.newContext({
    viewport, locale: 'de-DE', timezoneId: 'Europe/Berlin', isMobile: mobile, hasTouch: mobile,
    serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'], reducedMotion: 'reduce'
  })
  await context.route('**/*', handler => {
    const url = new URL(handler.request().url())
    if (url.origin !== origin) return handler.abort()
    const path = decodeURIComponent(url.pathname)
    if (files.has(path)) return handler.fulfill({
      body: files.get(path), contentType: formats[path === route ? '.html' : extname(path)]
    })
    if (fixtures.has(path)) return handler.fulfill({ json: fixtures.get(path) })
    if (path === '/api/sitzung') return handler.fulfill({ status: 204 })
    return handler.fulfill({ status: 404 })
  })
  const page = await context.newPage()
  let failed = false
  page.on('pageerror', () => { failed = true })
  page.setDefaultTimeout(30000)
  await page.goto(origin + route)
  const button = page.getByRole('button', { name: 'Commit-ID kopieren', exact: true })
  await button.getByText(label, { exact: true }).waitFor()
  await page.evaluate(() => document.fonts.ready)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.fonts.check('14px Geist')))
  assert.equal((await context.cookies()).length, 0)
  const png = await page.screenshot({ type: 'png', animations: 'disabled' })
  assert.ok(png.length < 500 * 1024 && png.readUInt32BE(16) === viewport.width)
  assert.equal(png.readUInt32BE(20), viewport.height)
  if (mobile) await button.tap()
  else await button.press('Enter')
  await button.getByText('Kopiert', { exact: true }).waitFor()
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), baseCommit)
  assert.equal(failed, false)
  await context.close()
  return png.toString('base64')
}

const browser = await chromium.launch({ executablePath: '/usr/lib/chromium/chromium' })
try {
  const mobile = await capture(browser, true)
  const desktop = await capture(browser, false)
  process.stdout.write(JSON.stringify({ mobile, desktop, checksum: digest.digest('hex') }))
} finally {
  await browser.close()
}
