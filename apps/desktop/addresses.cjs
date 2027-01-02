const {webTarget} = require('./web-targets.mjs')
const productive = 'https://mitte.de'

function origin(packed, testAddress) {
  if (packed || !testAddress) return productive
  // For the local passkey test, WebAuthn requires a hostname.
  if (!/^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/.test(testAddress)) throw new Error('Nur lokale Testdienste sind erlaubt.')
  return new URL(testAddress).origin
}

function internal(url, place) {
  const target = URL.parse(url)
  return target?.origin === place && !target.username && !target.password && ['https:', 'http:'].includes(target.protocol)
}

function workspace(url, place) {
  return internal(url, place) && new URL(url).pathname.startsWith('/os/')
}

// Only this page may use camera, microphone, and screen in the app.
function videoRoom(url, place) {
  if (!internal(url, place)) return false
  const {pathname, search} = new URL(url)
  return !search && /^\/os\/konferenz\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(pathname)
}

// Protocol launches only take over the path. The target is always our own domain.
function directLink(url, place) {
  if (typeof url !== 'string' || url.length > 4096) return
  // The small Windows package forwards web links through the registered app.
  if (url.startsWith('mitte://web/os/')) return webTarget(productive + url.slice('mitte://web'.length), place)
  if (url.startsWith('https:')) return webTarget(url, place)
  const target = URL.parse(url)
  if (!target || target.protocol !== 'mitte:' || target.host !== 'os' || target.username || target.password ||
      /[\\\x00-\x1f]|%(?:2f|5c|00|0a|0d)/i.test(target.pathname) || target.pathname.startsWith('//')) return
  const page = place + '/os' + (target.pathname || '/') + target.search + target.hash
  if (workspace(page, place)) return page
}

function extern(url) {
  const target = URL.parse(url)
  return !!target && !target.username && !target.password && ['https:', 'mailto:'].includes(target.protocol)
}

module.exports = {ursprung: origin, intern: internal, videoRoom, arbeitsbereich: workspace, directLink, extern}
