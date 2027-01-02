// Use the same publication filter as the website. Only public text enters the client bundle.
const { publicUpdates } = require('../web/release-notes.js')

module.exports = ({ config }) => {
  const { versionen: versions, namen: names } = publicUpdates()
  return {
    ...config,
    extra: {
      ...config.extra,
      updates: versions.map(version => ({
        number: version.nummer,
        date: version.tag,
        film: version.film && { id: version.film.id, title: version.film.titel },
        items: version.eintraege.map(({ text, konto, quellen }) => ({ text, account: konto, name: names[konto], sources: quellen }))
      }))
    }
  }
}
