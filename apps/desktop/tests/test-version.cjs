const {existsSync} = require('node:fs')
const {join, resolve} = require('node:path')

const path = resolve(process.env.MITTE_TEST_APP || join(__dirname, '..'))
// Versions released before the rename still carry the German file names.
const contains = (...names) => names.some(name => existsSync(join(path, name)))
// The shipped Windows betas 1 and 2 and older Macs open the login directly.
const iconChoice = contains('profile.cjs', 'profil.cjs') ||
  (process.platform === 'darwin' && contains('profile-mac.cjs', 'profil-mac.cjs'))

module.exports = {pfad: path, symbolwahl: iconChoice, contains,
  windowPage: contains('window.html') ? '/window.html' : '/fenster.html',
  searchPage: contains('search.html') ? '/search.html' : '/suche.html'}
