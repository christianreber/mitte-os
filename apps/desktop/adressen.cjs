const {webziel} = require('./webziele.mjs')
const produktiv = 'https://mitte.de'

function ursprung(gepackt, testadresse) {
  if (gepackt || !testadresse) return produktiv
  // Für den lokalen Passkey-Test verlangt WebAuthn einen Hostnamen.
  if (!/^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/.test(testadresse)) throw new Error('Nur lokale Testdienste sind erlaubt.')
  return new URL(testadresse).origin
}

function intern(url, ort) {
  const ziel = URL.parse(url)
  return ziel?.origin === ort && !ziel.username && !ziel.password && ['https:', 'http:'].includes(ziel.protocol)
}

function arbeitsbereich(url, ort) {
  return intern(url, ort) && new URL(url).pathname.startsWith('/os/')
}

// Nur diese Seite darf in der App Kamera, Mikrofon und Bildschirm verwenden.
function videoraum(url, ort) {
  if (!intern(url, ort)) return false
  const {pathname, search} = new URL(url)
  return !search && /^\/os\/konferenz\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(pathname)
}

// Protokollaufrufe übernehmen nur den Pfad. Das Ziel bleibt immer die eigene Domain.
function direktlink(url, ort) {
  if (typeof url !== 'string' || url.length > 4096) return
  // Das kleine Windows-Paket reicht Weblinks über die registrierte App weiter.
  if (url.startsWith('mitte://web/os/')) return webziel(produktiv + url.slice('mitte://web'.length), ort)
  if (url.startsWith('https:')) return webziel(url, ort)
  const ziel = URL.parse(url)
  if (!ziel || ziel.protocol !== 'mitte:' || ziel.host !== 'os' || ziel.username || ziel.password ||
      /[\\\x00-\x1f]|%(?:2f|5c|00|0a|0d)/i.test(ziel.pathname) || ziel.pathname.startsWith('//')) return
  const seite = ort + '/os' + (ziel.pathname || '/') + ziel.search + ziel.hash
  if (arbeitsbereich(seite, ort)) return seite
}

function extern(url) {
  const ziel = URL.parse(url)
  return !!ziel && !ziel.username && !ziel.password && ['https:', 'mailto:'].includes(ziel.protocol)
}

module.exports = {ursprung, intern, videoraum, arbeitsbereich, direktlink, extern}
